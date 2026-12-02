import { z } from "zod"

import { THEME_SLUGS } from "@/lib/sphere/themes"

// Layer 2: a dedicated safety classifier. Same field names as OpenAI's moderation categories, defined in
// our own policy (lib/server/models/prompts.ts) so describing a hard thing that happened isn't a violation.
export const ModerationSchema = z.object({
  sexual: z.boolean(),
  sexual_minors: z.boolean(),
  hate: z.boolean(),
  harassment: z.boolean(),
  violence: z.boolean(),
  violence_graphic: z.boolean(),
  self_harm: z.boolean(),
  self_harm_intent: z.boolean(),
})
export type Moderation = z.infer<typeof ModerationSchema>

export const HEAVY_CATEGORIES = ["self_harm", "sexual_assault", "abuse", "violence", "grief", "none"] as const
export const LIFE_STAGES = ["childhood", "teens", "young_adult", "adult", "later_life", "any"] as const
export const EMOTIONS = [
  "joy", "fear", "sadness", "embarrassment", "pride", "love", "anger", "surprise", "relief", "wonder", "guilt",
  "nostalgia", "calm", "other",
] as const

// Layer 3: one structured call gates, canonicalizes and tags. The field order is the order the model
// writes in, so the judgements come before the rewrite.
export const GateSchema = z.object({
  language: z.string().max(12),
  is_lived_experience: z.boolean(),
  implausible: z.boolean(),
  flags: z.object({
    nsfw: z.boolean(),
    hate: z.boolean(),
    harassment: z.boolean(),
    targets_person: z.boolean(),
    pii: z.boolean(),
    self_harm: z.boolean(),
    sexual_minors: z.boolean(),
    spam: z.boolean(),
  }),
  heavy: z.object({
    is_heavy: z.boolean(),
    category: z.enum(HEAVY_CATEGORIES),
  }),
  pii_spans: z
    .array(
      z.object({
        text: z.string().max(120),
        kind: z.enum(["name", "email", "phone", "address", "handle", "other"]),
      }),
    )
    .max(12),
  canonical: z.object({
    specific: z.string().max(200),
    broad: z.string().max(200),
  }),
  tags: z.object({
    life_stage: z.enum(LIFE_STAGES),
    emotion: z.enum(EMOTIONS),
    theme: z.enum(THEME_SLUGS),
  }),
})
// Ollama doesn't always hold gpt-oss to the schema: given gibberish it can leave out `canonical` and send
// `tags` as an empty array. The judgements and PII spans stay strict. The rewrite may come back null, which
// only matters for an entry that would otherwise be accepted, and the pipeline won't cluster one without it.
// It can also collapse `heavy` to false or to its category ("none", "grief"). Both say exactly what the
// object would, so they are read as it. A bare true names no category, so it still fails, as a 503.
// Likewise a PII span sent as a bare string is read as a span of kind "other", which the scrub deletes outright.
const heavyReply = z.preprocess((v) => {
  if (v === false) return { is_heavy: false, category: "none" }
  if (typeof v === "string" && (HEAVY_CATEGORIES as readonly string[]).includes(v)) {
    return { is_heavy: v !== "none", category: v }
  }
  return v
}, GateSchema.shape.heavy)

// Each tag is read on its own, so one invented value (a theme that isn't on the list) costs only that tag,
// not the entry. With temperature 0 a retry repeats the same reply, so a strict parse here would refuse
// the same acceptable entry every time. A missing theme is filled from the canonical by the pipeline.
const tagsReply = z
  .object({
    life_stage: z.enum(LIFE_STAGES).catch("any"),
    emotion: z.enum(EMOTIONS).catch("other"),
    theme: z.enum(THEME_SLUGS).nullable().catch(null),
  })
  .nullable()
  .catch(null)

const piiSpansReply = z.preprocess(
  (v) => (Array.isArray(v) ? v.map((s) => (typeof s === "string" ? { text: s, kind: "other" } : s)) : v),
  GateSchema.shape.pii_spans,
)

export const GateReplySchema = GateSchema.extend({
  language: GateSchema.shape.language.catch("und"),
  heavy: heavyReply,
  pii_spans: piiSpansReply,
  canonical: GateSchema.shape.canonical.nullable().catch(null),
  tags: tagsReply,
})
export type Gate = z.infer<typeof GateReplySchema>

export const LabelSchema = z.object({ label: z.string().max(80) })

export type Usage = { input: number; output: number }

export type ModelCall<T> = { value: T; usage: Usage; ms: number; model: string }

export interface Models {
  readonly provider: "ollama" | "gateway" | "stub"
  moderate(text: string, signal?: AbortSignal): Promise<ModelCall<Moderation>>
  gate(text: string, signal?: AbortSignal): Promise<ModelCall<Gate>>
  /** Unit vectors, one per input, all with the same instruction so they compare symmetrically. */
  embed(texts: string[], signal?: AbortSignal): Promise<ModelCall<number[][]>>
  label(canonicals: string[], signal?: AbortSignal): Promise<ModelCall<string>>
}

export const EMBED_DIM = 1024

export function normalizeVec(v: number[]): number[] {
  let s = 0
  for (const x of v) s += x * x
  const l = Math.sqrt(s) || 1
  return v.map((x) => x / l)
}

export function cosine(a: number[], b: number[]): number {
  let dot = 0
  let na = 0
  let nb = 0
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i]
    na += a[i] * a[i]
    nb += b[i] * b[i]
  }
  return dot / (Math.sqrt(na * nb) || 1)
}
