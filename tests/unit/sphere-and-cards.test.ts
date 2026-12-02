import { readdirSync, readFileSync } from "node:fs"
import { join } from "node:path"

import { describe, expect, it } from "vitest"

import { countLine, haveLine, othersLine } from "@/lib/copy"
import { cardModel, defaultStyle } from "@/lib/share-card"
import { clusterDirection, R_CORE, R_SHELL, radiusFor, THEME_CAP } from "@/lib/sphere/layout"
import { buildPoints, exposureFor, memberCap, QUALITY } from "@/lib/sphere/points"
import { simulatedSnapshot } from "@/lib/sphere/simulated"
import { THEME_ANCHORS, THEMES } from "@/lib/sphere/themes"

describe("depth means rarity", () => {
  it("puts a singleton on the shell and an entry everyone shares at the core", () => {
    expect(radiusFor(1, 1_000_000)).toBeCloseTo(R_SHELL)
    expect(radiusFor(1_000_000, 1_000_000)).toBeCloseTo(R_CORE)
  })

  it("sinks steadily as a cluster grows", () => {
    let last = Infinity
    for (const n of [1, 2, 10, 100, 1_000, 10_000]) {
      const r = radiusFor(n, 100_000)
      expect(r).toBeLessThan(last)
      last = r
    }
  })
})

describe("direction means topic", () => {
  const embedding = Array.from({ length: 1024 }, (_, i) => Math.sin(i * 1.7))

  it("returns a stable unit direction", () => {
    const a = clusterDirection(3, embedding, "seed")
    expect(Math.hypot(...a)).toBeCloseTo(1)
    expect(clusterDirection(3, embedding, "seed")).toEqual(a)
  })

  it("keeps every cluster near its theme's anchor", () => {
    for (let theme = 0; theme < THEME_ANCHORS.length; theme++) {
      for (const seed of ["a", "b", "c"]) {
        const d = clusterDirection(theme, embedding.map((v, i) => v * Math.cos(i + seed.charCodeAt(0))), seed)
        const anchor = THEME_ANCHORS[theme]
        const angle = Math.acos(Math.min(1, d[0] * anchor[0] + d[1] * anchor[1] + d[2] * anchor[2]))
        expect(angle).toBeLessThanOrEqual(THEME_CAP * Math.SQRT2 + 1e-6)
      }
    }
  })
})

describe("the point budget", () => {
  it("shrinks the per-cluster cap until the total fits", () => {
    expect(memberCap([100, 100, 100], 1_000, 48)).toBe(48)
    expect(memberCap([100, 100, 100], 60, 48)).toBe(20)
    expect(memberCap([5, 5, 5, 500], 30, 48)).toBe(15)
  })

  it.each(["desktop", "mobile"] as const)("never draws more than the %s budget", (name) => {
    const q = QUALITY[name]
    const pts = buildPoints(simulatedSnapshot(10_000), q)
    expect(pts.count).toBeLessThanOrEqual(q.budget)
    expect(pts.lod).toBe(pts.count > q.lodAbove)
  })

  it("draws fewer points on mobile", () => {
    const s = simulatedSnapshot(10_000)
    expect(buildPoints(s, QUALITY.mobile).count).toBeLessThan(buildPoints(s, QUALITY.desktop).count)
  })

  it("dims each light as the sphere fills, so the sum never clips", () => {
    expect(exposureFor(10, 300, 1)).toBe(1)
    expect(exposureFor(40_000, 300, 1)).toBeLessThan(exposureFor(4_000, 300, 1))
    expect(exposureFor(10_000_000, 300, 1)).toBe(0.04)
  })
})

describe("the simulated sphere", () => {
  it("is the same every time, and says it is simulated", () => {
    const a = simulatedSnapshot(10_000)
    expect(a.mode).toBe("simulated")
    expect(simulatedSnapshot(10_000).clusters.n).toEqual(a.clusters.n)
  })

  it("follows a power law: a few huge clusters and a long tail of singletons", () => {
    const n = [...simulatedSnapshot(10_000).clusters.n].sort((x, y) => y - x)
    expect(n[0]).toBeGreaterThan(100 * n[Math.floor(n.length / 2)])
    expect(n.filter((x) => x === 1).length).toBeGreaterThan(n.length / 3)
  })
})

describe("card copy", () => {
  it("completes the PRD's sentence with a public label", () => {
    expect(haveLine(1_234, "Seen snow for the first time as an adult")).toBe(
      "You and 1,233 others have seen snow for the first time as an adult.",
    )
    expect(haveLine(2, null)).toBe("You and 1 other have lived this.")
    expect(othersLine(1)).toBe("Only you, so far")
    expect(countLine(0, "open")).toBe("No lights yet. Yours can be the first.")
    // No invitation while entries aren't open.
    expect(countLine(0, "preview")).toBe("No lights yet")
    expect(countLine(1, "preview")).toBe("1 experience shared")
    expect(countLine(90_000, "simulated")).toBe("90,000 simulated experiences")
  })

  it("never puts a label on a card for a cluster under 5", () => {
    const m = cardModel({ label: "Seen a whale", n: 4, N: 20_000, score: 86, tier: "aurora", earlyLight: false }, "common")
    expect(m.label).toBeNull()
    expect(`${m.sentence} ${m.alt}`).not.toMatch(/whale/i)
  })

  it("shows no number during early light", () => {
    const m = cardModel({ label: null, n: 3, N: 40, score: 70, tier: "firefly", earlyLight: true }, "rare")
    expect(m.score).toBeNull()
    expect(m.tierName).toBe("Early light")
    expect(m.alt).not.toMatch(/70/)
  })

  it("defaults rare results to the rare card and everything else to company", () => {
    expect(defaultStyle({ tier: "firefly" })).toBe("rare")
    expect(defaultStyle({ tier: "candlelight" })).toBe("common")
    expect(defaultStyle({ tier: null })).toBe("common")
  })
})

describe("the themes migration", () => {
  it("holds exactly the themes and anchors the code places clusters by", () => {
    const dir = join(process.cwd(), "supabase", "migrations")
    const file = readdirSync(dir).find((f) => f.endsWith("_themes.sql"))!
    const text = readFileSync(join(dir, file), "utf8")
    const str = "'((?:[^']|'')*)'"
    const num = "(-?\\d+\\.\\d+)"
    const row = new RegExp(`\\((\\d+), ${str}, ${str}, ${str}, ${num}, ${num}, ${num}\\)`, "g")
    const rows = [...text.matchAll(row)]
    const unq = (v: string) => v.replace(/''/g, "'")
    expect(rows.map((r) => [Number(r[1]), unq(r[2]), unq(r[3]), unq(r[4])])).toEqual(
      THEMES.map((t, i) => [i, t.slug, t.name, t.family]),
    )
    rows.forEach((r, i) => THEME_ANCHORS[i].forEach((v, k) => expect(Number(r[5 + k])).toBeCloseTo(v, 5)))
  })
})
