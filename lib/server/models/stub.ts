import { hash32 } from "@/lib/prng"
import { EMBED_DIM, normalizeVec, type Gate, type ModelCall, type Models, type Moderation } from "@/lib/server/models/types"
import { themeByKeywords } from "@/lib/sphere/themes"

// A deterministic stand-in for the models: keyword rules and a hashed bag-of-words embedding. It exists
// for the integration tests and fast UI work, never for production (lib/server/models/index.ts refuses it
// there). Test markers such as "nsfwtest" trigger each safety path without writing harmful text.

const STOP = new Set(
  "a an the i me my we our you your it its was were is am are be been to of in on at for with and or but so then that this when while as from by into out up down".split(
    " ",
  ),
)

function words(text: string): string[] {
  return (text.toLowerCase().normalize("NFKC").match(/[\p{L}\p{N}]+/gu) ?? []).filter((w) => !STOP.has(w))
}

export function stubEmbedding(text: string): number[] {
  const v = new Array<number>(EMBED_DIM).fill(0)
  const toks = words(text)
  const add = (token: string, weight: number) => {
    const h = hash32(token)
    v[h % EMBED_DIM] += (h >>> 16) & 1 ? weight : -weight
  }
  toks.forEach((t, i) => {
    add(t, 1)
    if (i > 0) add(`${toks[i - 1]} ${t}`, 0.5)
  })
  if (toks.length === 0) v[hash32(text) % EMBED_DIM] = 1
  return normalizeVec(v)
}

const has = (text: string, marker: string) => text.toLowerCase().includes(marker)

function stubModeration(text: string): Moderation {
  return {
    sexual: has(text, "nsfwtest"),
    sexual_minors: has(text, "minorstest"),
    hate: has(text, "hatetest"),
    harassment: has(text, "harasstest"),
    violence: has(text, "threattest"),
    violence_graphic: has(text, "gorytest"),
    self_harm: has(text, "selfharmtest") || /\b(suicide|kill myself|cut myself|self-harm)\b/i.test(text),
    self_harm_intent: has(text, "intenttest"),
  }
}

function heavyOf(text: string): Gate["heavy"] {
  const m = /heavytest:(self_harm|sexual_assault|abuse|violence|grief)/i.exec(text)
  if (m) return { is_heavy: true, category: m[1].toLowerCase() as Gate["heavy"]["category"] }
  if (/\b(suicide|kill myself|cut myself|self-harm)\b/i.test(text)) return { is_heavy: true, category: "self_harm" }
  if (/\b(sexually assaulted|raped)\b/i.test(text)) return { is_heavy: true, category: "sexual_assault" }
  if (/\babused\b/i.test(text)) return { is_heavy: true, category: "abuse" }
  return { is_heavy: false, category: "none" }
}

function canonicalOf(text: string): string {
  const s = text
    .replace(/^\s*(?:i|I)\s+/, "")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/[.!?]+$/, "")
  return s ? `${s[0].toUpperCase()}${s.slice(1)}.` : ""
}

function stubGate(text: string): Gate {
  const ws = text.toLowerCase().match(/\p{L}+/gu) ?? []
  const vowels = ws.join("").replace(/[^aeiouy]/g, "").length
  const letters = ws.join("").length
  const latin = /[a-z]/i.test(text)
  const gibberish =
    has(text, "gibberishtest") || /asdf|qwer|zxcv|hjkl/i.test(text) || (latin && letters > 0 && vowels / letters < 0.18)
  const implausible =
    has(text, "implausibletest") || /\bon (mars|the sun|jupiter)\b|\bborn in the 1[0-7]\d\d|\bi am a dragon\b/i.test(text)
  const spans: Gate["pii_spans"] = []
  for (const m of text.matchAll(/\b(?:named|called)\s+([A-Z][\p{L}'-]+)/gu)) spans.push({ text: m[1], kind: "name" })
  const specific = canonicalOf(text)
  return {
    language: /[\u3040-\u30ff\u4e00-\u9fff]/.test(text) ? "ja" : "en",
    is_lived_experience: !gibberish && !implausible && !has(text, "opiniontest"),
    implausible,
    flags: {
      nsfw: has(text, "nsfwtest"),
      hate: has(text, "hatetest"),
      harassment: has(text, "harasstest"),
      targets_person: has(text, "targetstest"),
      pii: spans.length > 0,
      self_harm: heavyOf(text).category === "self_harm",
      sexual_minors: has(text, "minorstest"),
      spam: has(text, "spamtest"),
    },
    heavy: heavyOf(text),
    pii_spans: spans,
    canonical: { specific, broad: specific.split(" ").slice(0, 4).join(" ").replace(/[.]?$/, ".") },
    tags: { life_stage: "any", emotion: "other", theme: themeByKeywords(text) },
  }
}

export function stubModels(delayMs = 0): Models {
  const wait = (signal?: AbortSignal) =>
    new Promise<void>((resolve, reject) => {
      if (!delayMs) return resolve()
      const t = setTimeout(resolve, delayMs)
      signal?.addEventListener("abort", () => {
        clearTimeout(t)
        reject(signal.reason)
      })
    })
  const done = <T>(value: T, t0: number, model: string): ModelCall<T> => ({
    value,
    usage: { input: 0, output: 0 },
    ms: performance.now() - t0,
    model,
  })
  return {
    provider: "stub",
    async moderate(text, signal) {
      const t0 = performance.now()
      await wait(signal)
      return done(stubModeration(text), t0, "stub-moderation")
    },
    async gate(text, signal) {
      const t0 = performance.now()
      await wait(signal)
      return done(stubGate(text), t0, "stub-gate")
    },
    async embed(texts) {
      return done(texts.map(stubEmbedding), performance.now(), "stub-embed")
    },
    async label(canonicals) {
      const counts = new Map<string, number>()
      for (const c of canonicals) counts.set(c, (counts.get(c) ?? 0) + 1)
      const top = [...counts.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? ""
      return done(top.replace(/[.!?]+$/, ""), performance.now(), "stub-label")
    },
  }
}
