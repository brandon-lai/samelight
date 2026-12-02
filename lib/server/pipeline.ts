import type { HeldCategory, RejectReason } from "@/lib/copy"
import { config, hasDatabase, type Config } from "@/lib/env"
import { tierFor, type TierId } from "@/lib/score"
import { acceptSubmission, type LabelState } from "@/lib/server/clusters"
import { encryptRaw, hmac, newDeviceToken, nextUtcMidnight, rawTextKey, utcDay } from "@/lib/server/crypto"
import { db, toVector, type Sql } from "@/lib/server/db"
import { refreshLabel } from "@/lib/server/labels"
import { getModels } from "@/lib/server/models"
import type { Gate, Models, Moderation, Usage } from "@/lib/server/models/types"
import { decide } from "@/lib/server/outcome"
import { preScrub, scrubCanonical } from "@/lib/server/pii"
import { release, reserve, used } from "@/lib/server/rate-limit"
import { verifyTurnstile } from "@/lib/server/turnstile"
import type { Vec3 } from "@/lib/sphere/layout"
import { THEME_ANCHORS, themeByKeywords, themeIndex } from "@/lib/sphere/themes"
import { clientCheck, normalizeEntry } from "@/lib/text"

export type AcceptedBody = {
  outcome: "accepted"
  shareId: string
  heardAs: string
  cluster: { id: number; dir: Vec3; n: number; theme: number; label: string | null; labelState: LabelState }
  n: number
  N: number
  score: number | null
  tier: TierId | null
  earlyLight: boolean
  unlockN: number
  remaining: number
  resetAt: string
}

export type HeldBody = {
  outcome: "held"
  category: HeldCategory
  dir: Vec3
  remaining: number
  resetAt: string
}

export type RejectedBody = { outcome: "rejected"; reason: RejectReason; remaining: number; resetAt: string }

export type ErrorBody = {
  error:
    | "no_database"
    | "misconfigured"
    | "models_unavailable"
    | "invalid"
    | "bot_check"
    | "rate_limited"
    | "unavailable"
  reason?: string
  remaining?: number
  resetAt?: string
}

export type SubmitBody = AcceptedBody | HeldBody | RejectedBody | ErrorBody

export type SubmitResult = {
  status: number
  body: SubmitBody
  /** A fresh device token to set as the sl_device cookie. */
  setDevice?: string
  timings: Record<string, number>
  usage?: { moderation: Usage; gate: Usage; embed: Usage }
  /** Work to run after the response is sent (label writing). */
  followUp?: () => Promise<void>
}

export type SubmitRequest = {
  text: unknown
  turnstileToken?: unknown
  deviceToken: string | null
  ip: string
  now?: Date
}

const DEVICE_TOKEN = /^[A-Za-z0-9_-]{43}$/

export const NO_DATABASE_REASON =
  "This deployment has no database, so entries can't be checked, saved, matched or scored. Nothing was stored."

export const NO_MODELS_REASON =
  "Entries aren't open yet: no moderation, canonicalization or embedding models are connected to this deployment. Nothing was stored."

export const MODELS_PAUSED_REASON =
  "Entries are paused: the AI model provider refused the request (its credit may have run out). Nothing was stored."

const SECRETS_REASON = "RAW_TEXT_KEY, DEVICE_HASH_SECRET and IP_HASH_SECRET must all be set."

type Secrets = { rawTextKey: string; deviceHashSecret: string; ipHashSecret: string }
const hasSecrets = (cfg: Config): cfg is Config & Secrets =>
  Boolean(cfg.rawTextKey && cfg.deviceHashSecret && cfg.ipHashSecret)

/**
 * True when this deployment can take a real entry: a database, the three secrets and usable models. The
 * snapshot carries it as `accepting`, and the client never sends anyone's words unless it's true.
 */
export function entriesOpen(cfg: Config = config()): boolean {
  return hasDatabase() && hasSecrets(cfg) && getModels(cfg) !== null
}

/**
 * A refusal from the model provider's account side (no credit left, no card on file, a revoked token), as
 * opposed to a slow or broken call. Entries then pause loudly instead of failing like a passing glitch. The
 * AI SDK wraps errors it retried in a RetryError, so look at the last attempt.
 */
export function isProviderRefusal(err: unknown): boolean {
  const e = err && typeof err === "object" && "lastError" in err ? (err as { lastError: unknown }).lastError : err
  if (!e || typeof e !== "object") return false
  const { statusCode, message } = e as { statusCode?: unknown; message?: unknown }
  if (statusCode === 401 || statusCode === 402 || statusCode === 403) return true
  return typeof message === "string" && /credit|customer_verification|insufficient.funds|billing|payment required/i.test(message)
}

export async function submitExperience(
  req: SubmitRequest,
  deps: { cfg?: Config; models?: Models | null; sql?: Sql } = {},
): Promise<SubmitResult> {
  const t0 = performance.now()
  const timings: Record<string, number> = {}
  const mark = (name: string, since: number) => (timings[name] = Math.round(performance.now() - since))
  const cfg = deps.cfg ?? config()

  if (!deps.sql && !hasDatabase()) {
    return { status: 503, body: { error: "no_database", reason: NO_DATABASE_REASON }, timings }
  }

  // Layer 1, repeated on the server.
  if (typeof req.text !== "string" || req.text.length > 4000) {
    return { status: 400, body: { error: "invalid", reason: "too_long" }, timings }
  }
  const text = normalizeEntry(req.text)
  const check = clientCheck(text)
  if (!check.ok) return { status: 400, body: { error: "invalid", reason: check.reason }, timings }

  if (!hasSecrets(cfg)) {
    return { status: 503, body: { error: "misconfigured", reason: SECRETS_REASON }, timings }
  }
  const models = deps.models === undefined ? getModels(cfg) : deps.models
  if (!models) {
    return { status: 503, body: { error: "models_unavailable", reason: NO_MODELS_REASON }, timings }
  }

  if (cfg.turnstileSecret) {
    const tt = performance.now()
    const ok = await verifyTurnstile(typeof req.turnstileToken === "string" ? req.turnstileToken : undefined, cfg.turnstileSecret)
    mark("turnstile", tt)
    if (!ok) return { status: 403, body: { error: "bot_check" }, timings }
  }

  const sql = deps.sql ?? db()
  const now = req.now ?? new Date()
  const day = utcDay(now)
  const resetAt = nextUtcMidnight(now)
  const fresh = !req.deviceToken || !DEVICE_TOKEN.test(req.deviceToken)
  const deviceToken = fresh ? newDeviceToken() : req.deviceToken!
  const setDevice = fresh ? deviceToken : undefined
  const deviceHash = hmac(cfg.deviceHashSecret, "device", deviceToken)
  // Salted with the UTC day, so the same address can't be linked across days, and never stored in the clear.
  const ipHash = hmac(cfg.ipHashSecret, "ip", day, req.ip || "unknown")
  const { limits } = cfg

  // Rate limits, before any model is called. Attempts cap retries of rejected text; entries are the
  // PRD's 3 per device per day, with a looser per-network cap as the backstop for cleared cookies.
  const tl = performance.now()
  const limited = (remaining: number): SubmitResult => ({
    status: 429,
    body: { error: "rate_limited", remaining, resetAt },
    setDevice,
    timings,
  })
  if ((await reserve(sql, deviceHash, day, "attempts", limits.attemptsPerDevice)) === null) return limited(0)
  if ((await reserve(sql, ipHash, day, "attempts", limits.attemptsPerIp)) === null) return limited(0)
  const deviceCount = await reserve(sql, deviceHash, day, "entries", limits.entriesPerDevice)
  if (deviceCount === null) return limited(0)
  if ((await reserve(sql, ipHash, day, "entries", limits.entriesPerIp)) === null) {
    await release(sql, deviceHash, day, "entries")
    return limited(Math.max(0, limits.entriesPerDevice - deviceCount + 1))
  }
  mark("limit", tl)
  const releaseEntry = async () => {
    await release(sql, deviceHash, day, "entries")
    await release(sql, ipHash, day, "entries")
  }
  const remainingNow = async () =>
    Math.max(0, limits.entriesPerDevice - (await used(sql, deviceHash, day, "entries")))
  const modelFailure = async (stage: string, err: unknown): Promise<SubmitResult> => {
    const refused = isProviderRefusal(err)
    console.error(`[experience] ${stage} failed${refused ? ", provider refused: entries paused" : ""}`, err instanceof Error ? err.message : err)
    await releaseEntry()
    // A refusal spends nothing and isn't the person's doing, so it doesn't use up a try either; otherwise an
    // outage could leave a shared network over its attempt cap for the rest of the day. A slow or broken call
    // may have cost a model call, so that try still counts.
    if (refused) {
      await release(sql, deviceHash, day, "attempts")
      await release(sql, ipHash, day, "attempts")
    }
    return refused
      ? { status: 503, body: { error: "models_unavailable", reason: MODELS_PAUSED_REASON }, setDevice, timings }
      : { status: 503, body: { error: "unavailable" }, setDevice, timings }
  }

  // Layer 4, first pass: models never see contact details.
  const scrubbed = preScrub(text)

  // Layers 2 and 3 run together to save time; decide() applies them in order.
  const signal = AbortSignal.timeout(cfg.pipelineTimeoutMs)
  let mod: Moderation
  let gate: Gate
  let usage: SubmitResult["usage"]
  try {
    const tm = performance.now()
    const [m, g] = await Promise.all([
      models.moderate(scrubbed.text, signal).then((r) => (mark("mod", tm), r)),
      models.gate(scrubbed.text, signal).then((r) => (mark("gate", tm), r)),
    ])
    mod = m.value
    gate = g.value
    usage = { moderation: m.usage, gate: g.usage, embed: { input: 0, output: 0 } }
  } catch (err) {
    return modelFailure("moderation or gate", err)
  }

  const decision = decide(mod, gate)
  const key = rawTextKey(cfg.rawTextKey)
  const flags = {
    mod,
    gate: gate.flags,
    heavy: gate.heavy,
    lived: gate.is_lived_experience,
    implausible: gate.implausible,
    pii_found: scrubbed.found,
  }

  if (decision.outcome === "rejected") {
    // A rejected entry doesn't use one of the day's three, but its text is kept, encrypted, for 30 days so
    // false rejects can be reviewed.
    await releaseEntry()
    await sql`
      insert into submissions (device_hash, ip_hash, raw_text, outcome, reason, flags, language)
      values (${deviceHash}, ${ipHash}, ${encryptRaw(text, key)}, 'rejected', ${decision.reason},
        ${sql.json(flags as never)}, ${gate.language})`
    timings.total = Math.round(performance.now() - t0)
    return {
      status: 200,
      body: { outcome: "rejected", reason: decision.reason, remaining: await remainingNow(), resetAt },
      setDevice,
      timings,
      usage,
    }
  }

  if (decision.outcome === "held") {
    // Held: no cluster, no canonical, no embedding, no score, and the words are not kept at all.
    await sql`
      insert into submissions (device_hash, ip_hash, raw_text, outcome, reason, flags, language)
      values (${deviceHash}, ${ipHash}, ${null}, 'held', ${decision.category},
        ${sql.json(flags as never)}, ${gate.language})`
    const anchor = THEME_ANCHORS[themeIndex(gate.tags?.theme)]
    timings.total = Math.round(performance.now() - t0)
    return {
      status: 200,
      body: {
        outcome: "held",
        category: decision.category,
        dir: anchor.map((v) => Math.round(v * 1e4) / 1e4) as Vec3,
        remaining: await remainingNow(),
        resetAt,
      },
      setDevice,
      timings,
      usage,
    }
  }

  // An entry the gate judged fine but couldn't rewrite is a model failure, not a rejection.
  if (!gate.canonical) {
    console.error("[experience] gate returned no rewrite for an acceptable entry")
    await releaseEntry()
    return { status: 503, body: { error: "unavailable" }, setDevice, timings }
  }

  // Layer 4, second pass: nothing personal survives into the canonical statements.
  const specific = scrubCanonical(gate.canonical.specific, text, gate.pii_spans)
  const broad = scrubCanonical(gate.canonical.broad, text, gate.pii_spans)
  // A leaked name or place means the specific rewrite went wrong; the broad one is the safer statement.
  const canonical = specific.lifted && broad.text && !broad.lifted ? broad.text : specific.text || broad.text
  if (canonical.split(" ").length < 2) {
    await releaseEntry()
    return { status: 503, body: { error: "unavailable" }, setDevice, timings }
  }
  // A tag the model got wrong is filled in rather than costing the entry; the theme comes from the statements.
  const tags = {
    life_stage: gate.tags?.life_stage ?? "any",
    emotion: gate.tags?.emotion ?? "other",
    theme: gate.tags?.theme ?? themeByKeywords(`${canonical} ${broad.text}`),
  }

  let embedding: number[]
  try {
    const te = performance.now()
    const e = await models.embed([canonical], signal)
    mark("embed", te)
    embedding = e.value[0]
    if (usage) usage.embed = e.usage
  } catch (err) {
    return modelFailure("embedding", err)
  }

  const tx = performance.now()
  const result = await acceptSubmission(sql, {
    embedding,
    themeSlug: tags.theme,
    canonicalSpecific: canonical,
    canonicalBroad: broad.text,
    rawCipher: encryptRaw(text, key),
    deviceHash,
    ipHash,
    flags: { ...flags, lifted: specific.lifted || broad.lifted },
    tags,
    language: gate.language,
    threshold: cfg.matchThreshold,
    unlockN: cfg.scoreUnlockN,
  })
  mark("match", tx)
  timings.total = Math.round(performance.now() - t0)

  const followUp = result.needsLabel
    ? async () => {
        await refreshLabel(sql, models, result.clusterId)
      }
    : undefined

  return {
    status: 200,
    body: {
      outcome: "accepted",
      shareId: result.shareId,
      heardAs: canonical,
      cluster: {
        id: result.clusterId,
        dir: result.dir,
        n: result.memberCount,
        theme: result.themeId,
        label: result.label,
        labelState: result.needsLabel && result.labelState !== "too_small" ? "pending" : result.labelState,
      },
      n: result.n,
      N: result.N,
      score: result.earlyLight ? null : result.score,
      tier: result.earlyLight ? null : tierFor(result.score).id,
      earlyLight: result.earlyLight,
      unlockN: cfg.scoreUnlockN,
      remaining: await remainingNow(),
      resetAt,
    },
    setDevice,
    timings,
    usage,
    followUp,
  }
}

export { toVector }
