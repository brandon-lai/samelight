// The PRD's uniqueness score: 100 × (1 − ln n / ln N), where n is the size of your cluster
// (including you) and N is the total number of accepted entries.
export const TIERS = [
  { id: "daylight", name: "Daylight", min: 0, max: 19, feels: "Nearly everyone has lived this" },
  { id: "lamplight", name: "Lamplight", min: 20, max: 39, feels: "Very common" },
  { id: "candlelight", name: "Candlelight", min: 40, max: 59, feels: "Shared by many" },
  { id: "firefly", name: "Firefly", min: 60, max: 79, feels: "Uncommon" },
  { id: "aurora", name: "Aurora", min: 80, max: 94, feels: "Rare" },
  { id: "supernova", name: "Supernova", min: 95, max: 100, feels: "Only a few, or only you" },
] as const

export type Tier = (typeof TIERS)[number]
export type TierId = Tier["id"]

export function uniquenessScore(n: number, N: number): number {
  if (!Number.isFinite(n) || !Number.isFinite(N) || n < 1 || N < 1) {
    throw new RangeError(`uniquenessScore needs n >= 1 and N >= 1, got n=${n}, N=${N}`)
  }
  // With one entry in total, ln N is 0. That lone entry is a singleton, and the PRD says a singleton scores 100.
  if (N <= 1 || n <= 1) return 100
  const raw = 100 * (1 - Math.log(Math.min(n, N)) / Math.log(N))
  return Math.round(Math.min(100, Math.max(0, raw)))
}

export function tierFor(score: number): Tier {
  const s = Math.round(score)
  const tier = TIERS.find((t) => s >= t.min && s <= t.max)
  if (!tier) throw new RangeError(`score out of range: ${score}`)
  return tier
}

export function tierIndex(id: TierId): number {
  return TIERS.findIndex((t) => t.id === id)
}

/** The score stays hidden until N passes the cold-start threshold (the PRD's recommended option). */
export function isScoreVisible(N: number, unlockN: number): boolean {
  return N >= unlockN
}

/** The unrounded score, for placing a light at a depth. Never shown as a number. */
export function rawScore(n: number, N: number): number {
  if (N <= 1 || n <= 1) return 100
  return Math.min(100, Math.max(0, 100 * (1 - Math.log(Math.min(n, N)) / Math.log(N))))
}
