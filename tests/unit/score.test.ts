import { describe, expect, it } from "vitest"

import { isScoreVisible, rawScore, TIERS, tierFor, uniquenessScore } from "@/lib/score"

describe("uniquenessScore, the PRD's worked numbers", () => {
  it("scores a singleton 100", () => {
    expect(uniquenessScore(1, 1_000_000)).toBe(100)
    expect(uniquenessScore(1, 2)).toBe(100)
  })

  it("scores n = 10 of N = 1,000,000 about 83", () => {
    expect(uniquenessScore(10, 1_000_000)).toBe(83)
    expect(rawScore(10, 1_000_000)).toBeCloseTo(83.33, 2)
  })

  it("scores n = 1,000 of N = 1,000,000 exactly 50", () => {
    expect(uniquenessScore(1_000, 1_000_000)).toBe(50)
  })

  it("scores an entry everyone shares 0", () => {
    expect(uniquenessScore(1_000_000, 1_000_000)).toBe(0)
  })

  it("treats the very first entry, where ln N is 0, as a singleton", () => {
    expect(uniquenessScore(1, 1)).toBe(100)
  })

  it("rejects counts that can't happen", () => {
    expect(() => uniquenessScore(0, 10)).toThrow(RangeError)
    expect(() => uniquenessScore(3, 0)).toThrow(RangeError)
    expect(() => uniquenessScore(Number.NaN, 10)).toThrow(RangeError)
  })
})

describe("tiers", () => {
  const boundaries: [number, string][] = [
    [0, "daylight"],
    [19, "daylight"],
    [20, "lamplight"],
    [39, "lamplight"],
    [40, "candlelight"],
    [59, "candlelight"],
    [60, "firefly"],
    [79, "firefly"],
    [80, "aurora"],
    [94, "aurora"],
    [95, "supernova"],
    [100, "supernova"],
  ]

  it.each(boundaries)("puts %i in %s", (score, tier) => {
    expect(tierFor(score).id).toBe(tier)
  })

  it("rounds before choosing, so 19.5 is Lamplight and 94.4 is Aurora", () => {
    expect(tierFor(19.5).id).toBe("lamplight")
    expect(tierFor(94.4).id).toBe("aurora")
  })

  it("covers 0 to 100 with no gaps or overlaps", () => {
    for (let s = 0; s <= 100; s++) expect(TIERS.filter((t) => s >= t.min && s <= t.max)).toHaveLength(1)
  })

  it("refuses scores outside 0 to 100", () => {
    expect(() => tierFor(101)).toThrow(RangeError)
    expect(() => tierFor(-1)).toThrow(RangeError)
  })
})

describe("cold start", () => {
  it("keeps the score hidden until N reaches the unlock", () => {
    expect(isScoreVisible(9_999, 10_000)).toBe(false)
    expect(isScoreVisible(10_000, 10_000)).toBe(true)
  })
})
