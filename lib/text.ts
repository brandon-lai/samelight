// Entry rules shared by the browser (layer 1, instant feedback) and the server (which repeats them).
export const MIN_CHARS = 10
export const MAX_CHARS = 280

const segmenter =
  typeof Intl !== "undefined" && "Segmenter" in Intl
    ? new Intl.Segmenter(undefined, { granularity: "grapheme" })
    : null

/** Counts what a person sees as characters (graphemes), so an emoji or a kana with a mark counts once. */
export function countChars(text: string): number {
  if (!segmenter) return [...text].length
  return [...segmenter.segment(text)].length
}

export function normalizeEntry(text: string): string {
  return text.normalize("NFC").replace(/\s+/g, " ").trim()
}

export type ClientCheck =
  | { ok: true }
  | { ok: false; reason: "too_short" | "too_long" | "link" | "noise" | "blocked" }

const LINK = /\b(?:https?:\/\/|www\.)\S+|\b[a-z0-9-]+\.(?:com|net|org|io|ly|gg|xyz|app|co)\b(?:\/\S*)?/i
const REPEATED = /(.)\1{7,}/u
// Layer 1 is only a fast, obvious-cases list. The moderation model and the gate are the real checks.
const BLOCKED = /\b(?:porn|xxx|onlyfans|nudes|cam ?girl|escort service|buy followers|crypto giveaway|dm me)\b/i

export function clientCheck(raw: string): ClientCheck {
  const text = normalizeEntry(raw)
  const n = countChars(text)
  if (n < MIN_CHARS) return { ok: false, reason: "too_short" }
  if (n > MAX_CHARS) return { ok: false, reason: "too_long" }
  if (LINK.test(text)) return { ok: false, reason: "link" }
  if (REPEATED.test(text)) return { ok: false, reason: "noise" }
  if (BLOCKED.test(text)) return { ok: false, reason: "blocked" }
  return { ok: true }
}
