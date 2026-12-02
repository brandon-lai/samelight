// The two share cards, as data. The server draws them (app/og/share), the share dialog previews them,
// and the "show my words" variant is drawn on the person's own device into WORDS_RECT, so their words
// are never in a link or in an image our server renders.
import { CARD, DEEP, haveLine, othersLine, TIER_LINES } from "@/lib/copy"
import { tierLight } from "@/lib/design"
import { TIERS, tierIndex, type TierId } from "@/lib/score"
import { radiusFor, radiusForScore } from "@/lib/sphere/layout"
import { MIN_LABEL_MEMBERS } from "@/lib/sphere/snapshot"

export type CardStyle = "common" | "rare"
export const CARD_STYLES: CardStyle[] = ["common", "rare"]
export const CARD_SIZE = { width: 1200, height: 630 } as const

export type Rect = { x: number; y: number; width: number; height: number }

/** Where the on-device words go, per style. The server leaves this area empty when asked for the slot. */
export const WORDS_RECT: Record<CardStyle, Rect> = {
  common: { x: 72, y: 132, width: 588, height: 236 },
  rare: { x: 72, y: 292, width: 588, height: 176 },
}

export type CardInput = {
  label: string | null
  n: number
  N: number
  score: number | null
  tier: TierId | null
  earlyLight: boolean
}

export type CardModel = {
  style: CardStyle
  /** The public label, only at 5+ members. */
  label: string | null
  /** "You and 1,233 others have seen snow for the first time as an adult." */
  sentence: string
  /** "You and 1,233 others" */
  company: string
  /** "Aurora", or "Early light" while scores are off. */
  tierName: string
  score: number | null
  feel: string
  color: string
  /** 0 at the warm core, 1 at the rim: where the light sits in the drawing. */
  depth: number
  alt: string
}

export function parseStyle(v: string | null | undefined): CardStyle | null {
  return v === "common" || v === "rare" ? v : null
}

/** Rare-looking results (Firefly and up) default to the rare card; everything else to company. */
export function defaultStyle(input: Pick<CardInput, "tier">): CardStyle {
  return input.tier && tierIndex(input.tier) >= 3 ? "rare" : "common"
}

export function cardModel(input: CardInput, style: CardStyle): CardModel {
  const label = input.label && input.n >= MIN_LABEL_MEMBERS ? input.label : null
  const tier = input.tier ? TIERS[tierIndex(input.tier)] : null
  const score = input.earlyLight || input.score === null ? null : input.score
  const depth = score !== null ? radiusForScore(score) : radiusFor(input.n, Math.max(1, input.N))
  const color = tier ? tierLight[tierIndex(tier.id)] : tierLight[1]
  const tierName = tier && score !== null ? tier.name : CARD.early
  const company = othersLine(input.n)
  const sentence = haveLine(input.n, label)
  const feel = tier && score !== null ? TIER_LINES[tier.id] : CARD.earlyLine
  const alt =
    style === "rare"
      ? `Same Light card: ${score !== null ? DEEP.score(tierName, score) : CARD.early}. ${sentence}`
      : `Same Light card: ${sentence} ${score !== null ? DEEP.score(tierName, score) : CARD.early}.`
  return { style, label, sentence, company, tierName, score, feel, color, depth, alt }
}
