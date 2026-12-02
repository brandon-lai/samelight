// Layer 4 of the PRD's safety stack: names, emails, phone numbers and addresses never reach the canonical
// statement. Runs twice: before any model sees the text (regex only), and on the canonicals the gate wrote
// (regex, plus the spans the gate reported, plus any proper noun lifted from the entry).

export type PiiSpan = { text: string; kind: "name" | "email" | "phone" | "address" | "handle" | "other" }

const EMAIL = /[\p{L}\p{N}._%+-]+@[\p{L}\p{N}.-]+\.\p{L}{2,}/gu
const URL = /\b(?:https?:\/\/|www\.)\S+/gi
const PHONE = /(?<![\p{L}\p{N}])(?:\+\d{1,3}[\s.-]?)?(?:\(\d{2,4}\)[\s.-]?|\d{2,4}[\s.-])\d{3,4}[\s.-]?\d{3,4}(?![\p{L}\p{N}])/gu
const LONG_NUMBER = /(?<![\p{L}\p{N}])(?:\d[\s.-]?){8,}\d(?![\p{L}\p{N}])/gu
const HANDLE = /(?<![\p{L}\p{N}_])@[A-Za-z0-9_.]{2,30}/gu
const STREET =
  /\b\d{1,5}\s+(?:[A-Z][\p{L}'-]+\s+){1,3}(?:St|Street|Ave|Avenue|Rd|Road|Blvd|Boulevard|Ln|Lane|Dr|Drive|Ct|Court|Way|Pl|Place|Terrace|Hwy|Highway)\b\.?/gu

/** Before any model call: swap contact details for placeholders the gate is told about. */
export function preScrub(text: string): { text: string; found: PiiSpan["kind"][] } {
  const found: PiiSpan["kind"][] = []
  const swap = (re: RegExp, token: string, kind: PiiSpan["kind"]) => (s: string) =>
    s.replace(re, () => {
      found.push(kind)
      return token
    })
  let out = text
  out = swap(EMAIL, "[email]", "email")(out)
  out = swap(URL, "[link]", "other")(out)
  out = swap(STREET, "[address]", "address")(out)
  out = swap(PHONE, "[phone]", "phone")(out)
  out = swap(LONG_NUMBER, "[number]", "phone")(out)
  out = swap(HANDLE, "[handle]", "handle")(out)
  return { text: out, found }
}

// Capitalised words that are not personal information, so they may stay in a canonical.
const ALLOWED_PROPER = new Set(
  [
    "I", "I'm", "I've", "I'd", "I'll", "OK", "TV", "English", "Spanish", "French", "German", "Japanese", "Korean",
    "Chinese", "Mandarin", "Cantonese", "Italian", "Portuguese", "Arabic", "Hindi", "Russian", "Christmas",
    "Thanksgiving", "Halloween", "Easter", "Ramadan", "Eid", "Diwali", "Hanukkah", "Passover", "Lunar", "New",
    "Year", "Year's", "God", "Mom", "Dad", "Mum", "Mama", "Papa", "Grandma", "Grandpa", "Earth", "Moon", "Sun",
  ].map((w) => w.toLowerCase()),
)

/** Proper nouns in the entry: capitalised words that don't start a sentence. English and similar scripts only. */
export function properNouns(raw: string): string[] {
  const out = new Set<string>()
  const re = /(^|[.!?]\s+|\s)([A-Z][\p{L}'’-]+)/gu
  for (const m of raw.matchAll(re)) {
    const sentenceStart = m.index === 0 || /[.!?]\s+$/.test(m[1])
    const word = m[2].replace(/['’]s$/, "")
    if (sentenceStart || word.length < 2 || ALLOWED_PROPER.has(word.toLowerCase())) continue
    out.add(word)
  }
  return [...out]
}

function escapeRe(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
}

function tidy(s: string): string {
  return s
    .replace(/\[(?:email|link|address|phone|number|handle)\]/g, "")
    .replace(/\b(?:named|called|with|at|in|on|from|to|by|of|for|and)\s*(?=[,.;!?]|$)/gi, "")
    .replace(/\s+([,.;!?])/g, "$1")
    .replace(/,\s*(?=[.!?]|$)/g, "")
    .replace(/\s{2,}/g, " ")
    .trim()
}

/**
 * After the gate: guarantees no contact detail, reported span or lifted proper noun survives in a canonical.
 * `lifted` means a name or place from the entry had leaked through, which the pipeline treats as a sign
 * the specific canonical is unreliable.
 */
export function scrubCanonical(
  canonical: string,
  raw: string,
  spans: PiiSpan[],
): { text: string; changed: boolean; lifted: boolean } {
  const original = canonical.trim()
  let out = original
  for (const re of [EMAIL, URL, STREET, PHONE, LONG_NUMBER, HANDLE]) out = out.replace(re, "")
  // Years, house numbers and similar runs of three or more digits are always incidental detail.
  out = out.replace(/(?<![\p{L}\p{N}])\d{3,}(?![\p{L}\p{N}])/gu, "")
  for (const span of spans) {
    const t = span.text.trim()
    if (t.length < 2 || /^\[\w+\]$/.test(t)) continue
    const replacement = span.kind === "name" ? "someone" : ""
    out = out.replace(new RegExp(`(?<![\\p{L}\\p{N}])${escapeRe(t)}(?![\\p{L}\\p{N}])`, "giu"), replacement)
  }
  const beforeLift = out
  for (const word of properNouns(raw)) {
    out = out.replace(new RegExp(`(?<![\\p{L}\\p{N}])${escapeRe(word)}(?:['’]s)?(?![\\p{L}\\p{N}])`, "gu"), "")
  }
  const lifted = out !== beforeLift
  if (out === original) return { text: original, changed: false, lifted: false }
  return { text: tidy(out), changed: true, lifted }
}

/** For tests and the label check: does a string still hold anything that looks like contact details? */
export function looksLikePii(text: string): boolean {
  return [EMAIL, URL, PHONE, LONG_NUMBER, HANDLE, STREET].some((re) => {
    re.lastIndex = 0
    const hit = re.test(text)
    re.lastIndex = 0
    return hit
  })
}
