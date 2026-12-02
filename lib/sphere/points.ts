// Turns a snapshot into per-instance attributes for the instanced light quads. One entry is one point,
// up to a per-cluster cap; past the point budget the cap shrinks, and if even one point per cluster
// is too many, the smallest clusters are left out of the drawing (never out of the count).
import { gaussian, hash32, mulberry32 } from "@/lib/prng"
import type { Snapshot } from "@/lib/sphere/snapshot"

export type Quality = {
  name: "desktop" | "mobile"
  /** Most instances drawn at once. */
  budget: number
  /** Most points drawn for one cluster. */
  maxMembers: number
  dpr: [number, number]
  bloomLevels: number
  /** Bloom resolution as a share of the canvas (mobile renders the glow at a lower resolution). */
  bloomScale: number
  /** Above this many points, clusters on the far side collapse to one sprite each. */
  lodAbove: number
}

export const QUALITY: Record<Quality["name"], Quality> = {
  desktop: { name: "desktop", budget: 40_000, maxMembers: 48, dpr: [1, 1.5], bloomLevels: 7, bloomScale: 1, lodAbove: 12_000 },
  mobile: { name: "mobile", budget: 12_000, maxMembers: 10, dpr: [1, 1.25], bloomLevels: 5, bloomScale: 0.5, lodAbove: 3_000 },
}

/** Point size relative to the sphere on screen, so a phone's smaller sphere keeps readable lights. */
export function pointScale(q: Quality, radiusPx: number): number {
  return Math.min(1.6, Math.max(q.name === "mobile" ? 1 : 0.9, radiusPx / 215))
}

/** Mean light the sphere's disc should add, in linear units, however many points are drawn. */
const EXPOSURE_TARGET = 0.22

/**
 * Auto-exposure, like an eye adapting to a lit city: each point's energy (the shader's core plus halo,
 * 2 pi sigma^2 x 1.6) times the points drawn, spread over the disc, is brought to EXPOSURE_TARGET.
 * A sparse sphere keeps every light at full strength; a full one dims each light so the sum never clips.
 */
export function exposureFor(count: number, radiusPx: number, scale: number): number {
  if (count <= 0 || radiusPx <= 0) return 1
  const sigma = 0.85 * scale
  const energy = 2 * Math.PI * sigma * sigma * 1.6
  const mean = (count * energy) / (Math.PI * radiusPx * radiusPx)
  return Math.min(1, Math.max(0.04, EXPOSURE_TARGET / mean))
}

export type PointBuffers = {
  count: number
  /** Cluster direction (unit), per instance. */
  dir: Float32Array
  /** Member offset in the cluster's tangent plane plus a little depth, per instance (unit spread). */
  offset: Float32Array
  /** x: cluster size n, y: cluster index in the snapshot, z: phase seed 0..1, w: member index (0 = lead). */
  data: Float32Array
  /** Points drawn per cluster, indexed like the snapshot. */
  drawn: Uint16Array
  memberCap: number
  clustersDrawn: number
  lod: boolean
}

export function memberCap(sizes: number[], budget: number, maxMembers: number): number {
  let lo = 1
  let hi = maxMembers
  const total = (cap: number) => sizes.reduce((a, n) => a + Math.min(n, cap), 0)
  if (total(hi) <= budget) return hi
  while (lo < hi) {
    const mid = Math.ceil((lo + hi) / 2)
    if (total(mid) <= budget) lo = mid
    else hi = mid - 1
  }
  return lo
}

export function buildPoints(s: Snapshot, q: Quality): PointBuffers {
  const sizes = s.clusters.n
  const cap = memberCap(sizes, q.budget, q.maxMembers)
  const k = sizes.length
  // Biggest first, so if even one point each is over budget, the faintest singletons are the ones left out.
  const order = Array.from({ length: k }, (_, i) => i).sort((a, b) => sizes[b] - sizes[a])
  const drawn = new Uint16Array(k)
  let count = 0
  for (const i of order) {
    const m = Math.min(sizes[i], cap)
    if (count + m > q.budget) {
      if (count + 1 > q.budget) break
      drawn[i] = 1
      count += 1
      continue
    }
    drawn[i] = m
    count += m
  }

  const dir = new Float32Array(count * 3)
  const offset = new Float32Array(count * 3)
  const data = new Float32Array(count * 4)
  let p = 0
  let clustersDrawn = 0
  for (let i = 0; i < k; i++) {
    const m = drawn[i]
    if (!m) continue
    clustersDrawn++
    const rand = mulberry32(hash32(s.clusters.id[i]))
    const dx = s.clusters.dir[i * 3]
    const dy = s.clusters.dir[i * 3 + 1]
    const dz = s.clusters.dir[i * 3 + 2]
    for (let j = 0; j < m; j++) {
      dir[p * 3] = dx
      dir[p * 3 + 1] = dy
      dir[p * 3 + 2] = dz
      if (j > 0) {
        // A soft Gaussian cloud: most members near the centre, a few strays, like a town seen from the air.
        offset[p * 3] = gaussian(rand) * 0.5
        offset[p * 3 + 1] = gaussian(rand) * 0.5
        offset[p * 3 + 2] = gaussian(rand) * 0.25
      }
      data[p * 4] = sizes[i]
      data[p * 4 + 1] = i
      data[p * 4 + 2] = rand()
      data[p * 4 + 3] = j
      p++
    }
  }
  return { count, dir, offset, data, drawn, memberCap: cap, clustersDrawn, lod: count > q.lodAbove }
}
