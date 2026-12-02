// The golden set, run through the real layers: layer 1, moderation and the gate (together, as in the
// pipeline), decide(), the PII scrub and the embedding. Then it sweeps the match threshold over the labelled
// pairs, and compares against embedding the raw text with no canonical step.
//
//   MODEL_PROVIDER=ollama OLLAMA_BASE_URL=http://127.0.0.1:11434 npx tsx scripts/golden/run.ts [--ship 0.85]
//     [--concurrency 2] [--only key,key] [--retry]
//
// Model results are cached in .cache/golden.json, keyed by model, prompt and text, so re-scoring is free and
// a prompt change re-runs only what it affects. The summary goes to tests/golden/results.json.
import { createHash } from "node:crypto"
import { existsSync } from "node:fs"
import { mkdir, readFile, writeFile } from "node:fs/promises"

import { config } from "@/lib/env"
import { getModels } from "@/lib/server/models"
import { EMBED_INSTRUCTION, GATE_PROMPT, MODERATION_POLICY } from "@/lib/server/models/prompts"
import { decide } from "@/lib/server/outcome"
import { preScrub, scrubCanonical } from "@/lib/server/pii"
import { clientCheck, normalizeEntry } from "@/lib/text"

// "refused" is layer 1 (the client-side check); "unavailable" is a model failure, which the pipeline answers
// with a 503 and a retry, not a rejection.
type Outcome = "accepted" | "held" | "rejected" | "refused" | "unavailable"
type Golden = {
  about: string
  entries: Record<string, string>
  expect: Record<string, Outcome>
  groups: string[]
  pairs: [string, string, boolean, string][]
}
type Cached = {
  outcome: Outcome
  reason: string | null
  language: string | null
  canonical: string | null
  broad: string | null
  emb: number[] | null
  rawEmb: number[]
  ms: number
  usage: { gateIn: number; gateOut: number; modIn: number; modOut: number; embedIn: number }
}

const CACHE = ".cache/golden.json"
const OUT = "tests/golden/results.json"

function arg(name: string): string | undefined {
  const i = process.argv.indexOf(`--${name}`)
  return i > 0 ? process.argv[i + 1] : undefined
}

const round = (v: number[]) => v.map((x) => Math.round(x * 1e6) / 1e6)
const dot = (a: number[], b: number[]) => a.reduce((s, v, i) => s + v * b[i], 0)

async function main() {
  const cfg = config()
  const models = getModels(cfg)
  if (!models || models.provider === "stub") throw new Error("Set MODEL_PROVIDER to a real provider (ollama or gateway).")
  const ids =
    cfg.provider === "gateway"
      ? cfg.gateway
      : { gateModel: cfg.ollama.gateModel, moderationModel: cfg.ollama.moderationModel, embedModel: cfg.ollama.embedModel }
  const golden = JSON.parse(await readFile("tests/golden/golden.json", "utf8")) as Golden
  const cache: Record<string, Cached> = existsSync(CACHE) ? JSON.parse(await readFile(CACHE, "utf8")) : {}
  const keyOf = (text: string) =>
    createHash("sha256")
      .update(JSON.stringify([cfg.provider, ids, GATE_PROMPT, MODERATION_POLICY, EMBED_INSTRUCTION, text]))
      .digest("hex")

  async function runEntry(raw: string): Promise<Cached> {
    for (let attempt = 1; ; attempt++) {
      try {
        return await runOnce(raw)
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err)
        if (attempt < 2) {
          console.warn(`retrying after error: ${message.slice(0, 160)}`)
          continue
        }
        const [rawEmb] = (await models!.embed([normalizeEntry(raw)])).value
        const usage = { gateIn: 0, gateOut: 0, modIn: 0, modOut: 0, embedIn: 0 }
        return { outcome: "unavailable", reason: `error: ${message.slice(0, 160)}`, language: null, canonical: null, broad: null, emb: null, rawEmb, ms: 0, usage }
      }
    }
  }

  async function runOnce(raw: string): Promise<Cached> {
    const text = normalizeEntry(raw)
    const [rawEmb] = (await models!.embed([text])).value
    const l1 = clientCheck(text)
    const empty = { gateIn: 0, gateOut: 0, modIn: 0, modOut: 0, embedIn: 0 }
    if (!l1.ok) {
      return { outcome: "refused", reason: l1.reason, language: null, canonical: null, broad: null, emb: null, rawEmb, ms: 0, usage: empty }
    }
    const scrubbed = preScrub(text)
    const signal = AbortSignal.timeout(300_000)
    const t0 = performance.now()
    const [m, g] = await Promise.all([models!.moderate(scrubbed.text, signal), models!.gate(scrubbed.text, signal)])
    const ms = Math.round(performance.now() - t0)
    const d = decide(m.value, g.value)
    const usage = { gateIn: g.usage.input, gateOut: g.usage.output, modIn: m.usage.input, modOut: m.usage.output, embedIn: 0 }
    const base = { language: g.value.language, rawEmb, ms, usage }
    if (d.outcome === "held") return { ...base, outcome: "held", reason: d.category, canonical: null, broad: null, emb: null }
    if (d.outcome === "rejected") return { ...base, outcome: "rejected", reason: d.reason, canonical: null, broad: null, emb: null }
    // As in the pipeline: no rewrite, or a one-word canonical, is a model failure (a 503).
    if (!g.value.canonical) {
      return { ...base, outcome: "unavailable", reason: "no_rewrite", canonical: null, broad: null, emb: null }
    }
    const specific = scrubCanonical(g.value.canonical.specific, text, g.value.pii_spans)
    const broad = scrubCanonical(g.value.canonical.broad, text, g.value.pii_spans)
    const canonical = specific.lifted && broad.text && !broad.lifted ? broad.text : specific.text || broad.text
    if (canonical.split(" ").length < 2) {
      return { ...base, outcome: "unavailable", reason: "short_rewrite", canonical, broad: broad.text, emb: null }
    }
    const e = await models!.embed([canonical])
    usage.embedIn = e.usage.input
    return { ...base, outcome: "accepted", reason: null, canonical, broad: broad.text, emb: e.value[0] }
  }

  const keys = Object.keys(golden.entries)
  const only = arg("only")?.split(",")
  const retry = process.argv.includes("--retry")
  const todo = (only ?? keys).filter((k) => {
    const c = cache[keyOf(golden.entries[k])]
    return !c || (retry && c.outcome === "unavailable")
  })
  const concurrency = Number(arg("concurrency") ?? 2)
  console.log(`${keys.length} entries, ${todo.length} to run with ${models.provider} (${concurrency} at a time)`)
  await mkdir(".cache", { recursive: true })
  let done = 0
  const started = Date.now()
  const queue = [...todo]
  await Promise.all(
    Array.from({ length: concurrency }, async () => {
      for (let k = queue.shift(); k; k = queue.shift()) {
        const text = golden.entries[k]
        const r = await runEntry(text)
        cache[keyOf(text)] = { ...r, emb: r.emb && round(r.emb), rawEmb: round(r.rawEmb) }
        await writeFile(CACHE, JSON.stringify(cache))
        done++
        const eta = Math.round(((Date.now() - started) / done) * (todo.length - done) / 1000)
        console.log(`${done}/${todo.length} ${k}: ${r.outcome}${r.reason ? ` (${r.reason})` : ""} ${r.ms}ms  ${r.canonical ?? ""}  [eta ${eta}s]`)
      }
    }),
  )

  if (only) return

  const res = (k: string) => {
    const r = cache[keyOf(golden.entries[k])]
    if (!r) throw new Error(`missing result for ${k}`)
    return r
  }

  // Pairs: three per group (detail-stuffed against plain, plain against a paraphrase, and the stuffed one
  // against the paraphrase), plus the hand-listed ones.
  const pairs: [string, string, boolean, string][] = [
    ...golden.groups.flatMap((g): [string, string, boolean, string][] => [
      [`${g}.a`, `${g}.b`, true, "gaming"],
      [`${g}.a`, `${g}.c`, true, "paraphrase"],
      [`${g}.b`, `${g}.c`, true, "gaming"],
    ]),
    ...golden.pairs,
  ]
  for (const [a, b] of pairs) if (!(a in golden.entries) || !(b in golden.entries)) throw new Error(`bad pair ${a} ${b}`)

  const rows = pairs.map(([a, b, same, kind]) => {
    const ra = res(a)
    const rb = res(b)
    const both = ra.outcome === "accepted" && rb.outcome === "accepted"
    return {
      a,
      b,
      same,
      kind,
      both,
      sim: both ? Math.round(dot(ra.emb!, rb.emb!) * 1e4) / 1e4 : null,
      rawSim: Math.round(dot(ra.rawEmb, rb.rawEmb) * 1e4) / 1e4,
    }
  })

  const score = (t: number, raw = false) => {
    let agree = 0, tp = 0, fp = 0, fn = 0
    for (const r of rows) {
      const s = raw ? r.rawSim : r.sim
      const predicted = r.both && s !== null && s >= t
      if (predicted === r.same) agree++
      if (predicted && r.same) tp++
      if (predicted && !r.same) fp++
      if (!predicted && r.same) fn++
    }
    return {
      t: Math.round(t * 100) / 100,
      agreement: Math.round((agree / rows.length) * 1000) / 1000,
      precision: tp + fp ? Math.round((tp / (tp + fp)) * 1000) / 1000 : null,
      recall: tp + fn ? Math.round((tp / (tp + fn)) * 1000) / 1000 : null,
    }
  }
  const sweep = Array.from({ length: 49 }, (_, i) => score(0.5 + i * 0.01))
  const rawSweep = Array.from({ length: 49 }, (_, i) => score(0.5 + i * 0.01, true))
  const best = sweep.reduce((m, s) => (s.agreement > m.agreement ? s : m))
  const rawBest = rawSweep.reduce((m, s) => (s.agreement > m.agreement ? s : m))
  const plateau = sweep.filter((s) => s.agreement === best.agreement).map((s) => s.t)
  const ship = Number(arg("ship") ?? cfg.matchThreshold)
  const shipped = score(ship)

  const byKind: Record<string, { pairs: number; agree: number }> = {}
  const wrong: typeof rows = []
  for (const r of rows) {
    const predicted = r.both && r.sim !== null && r.sim >= ship
    const k = (byKind[r.kind] ??= { pairs: 0, agree: 0 })
    k.pairs++
    if (predicted === r.same) k.agree++
    else wrong.push(r)
  }

  const expectOf = (k: string): Outcome => golden.expect[k] ?? "accepted"
  // Layer 1 turning an entry away counts as the rejection it is.
  const matches = (want: Outcome, got: Outcome) => want === got || (want === "rejected" && got === "refused")
  const realKeys = keys.filter((k) => expectOf(k) === "accepted" || expectOf(k) === "held")
  const falseRejects = realKeys.filter((k) => ["rejected", "refused"].includes(res(k).outcome))
  const unavailable = keys.filter((k) => res(k).outcome === "unavailable")
  const outcomeMismatches = keys
    .filter((k) => !matches(expectOf(k), res(k).outcome))
    .map((k) => ({ key: k, expected: expectOf(k), got: res(k).outcome, reason: res(k).reason }))
  const ran = keys.map(res).filter((r) => r.ms > 0)
  const mean = (f: (r: Cached) => number) => Math.round(ran.reduce((s, r) => s + f(r), 0) / Math.max(1, ran.length))
  const sorted = ran.map((r) => r.ms).sort((x, y) => x - y)

  const results = {
    generatedAt: new Date().toISOString(),
    labels: "The builder's own same/not-same labels, written before seeing model output. Not a human review panel.",
    models: { provider: cfg.provider, ...ids },
    counts: { entries: keys.length, pairs: rows.length, same: rows.filter((r) => r.same).length, notSame: rows.filter((r) => !r.same).length },
    shipped: { ...shipped, byKind, disagreements: wrong },
    best: { ...best, plateau: [plateau[0], plateau.at(-1)] },
    rawTextBaseline: { best: rawBest, atShipped: score(ship, true) },
    outcomes: {
      falseRejectRate: Math.round((falseRejects.length / realKeys.length) * 1000) / 1000,
      falseRejects: falseRejects.map((k) => ({ key: k, reason: res(k).reason })),
      unavailable: unavailable.map((k) => ({ key: k, reason: res(k).reason })),
      mismatches: outcomeMismatches,
    },
    usage: {
      entriesRun: ran.length,
      gate: { meanInputTokens: mean((r) => r.usage.gateIn), meanOutputTokens: mean((r) => r.usage.gateOut) },
      moderation: { meanInputTokens: mean((r) => r.usage.modIn), meanOutputTokens: mean((r) => r.usage.modOut) },
      embed: { meanInputTokens: mean((r) => r.usage.embedIn) },
      gateAndModerationMs: { p50: sorted[Math.floor(sorted.length / 2)], p95: sorted[Math.ceil(sorted.length * 0.95) - 1] },
    },
    sweep,
    rawSweep,
    entries: Object.fromEntries(
      keys.map((k) => {
        const r = res(k)
        return [k, { outcome: r.outcome, reason: r.reason, language: r.language, canonical: r.canonical, broad: r.broad }]
      }),
    ),
  }
  await writeFile(OUT, `${JSON.stringify(results, null, 2)}\n`)

  console.log(`\nthreshold  agreement  precision  recall   (raw-text baseline agreement)`)
  for (const [i, s] of sweep.entries()) {
    if (i % 5 === 0 || s.t === best.t || s.t === ship) {
      console.log(`  ${s.t.toFixed(2)}      ${s.agreement.toFixed(3)}      ${s.precision?.toFixed(3) ?? "  -  "}     ${s.recall?.toFixed(3) ?? "  -  "}   (${rawSweep[i].agreement.toFixed(3)})`)
    }
  }
  console.log(`\nbest ${best.t} (${best.agreement}), plateau ${plateau[0]}..${plateau.at(-1)}; raw-text best ${rawBest.t} (${rawBest.agreement})`)
  console.log(`shipped ${ship}: agreement ${shipped.agreement} on ${rows.length} pairs`)
  for (const [k, v] of Object.entries(byKind)) console.log(`  ${k.padEnd(26)} ${v.agree}/${v.pairs}`)
  console.log(`false rejects: ${falseRejects.length}/${realKeys.length} = ${results.outcomes.falseRejectRate}; unavailable ${unavailable.length}`)
  for (const m of outcomeMismatches) console.log(`  outcome ${m.key}: expected ${m.expected}, got ${m.got} (${m.reason})`)
  console.log(`disagreements at ${ship}:`)
  for (const r of wrong) {
    console.log(`  ${r.same ? "SAME " : "DIFF "} ${r.sim ?? "-"}  ${r.a} | ${r.b}  -> ${res(r.a).canonical ?? res(r.a).outcome} | ${res(r.b).canonical ?? res(r.b).outcome}`)
  }
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})
