import { gaussian, hash32, mulberry32 } from "@/lib/prng"
import { rawScore } from "@/lib/score"
import { THEME_ANCHORS } from "@/lib/sphere/themes"

export type Vec3 = [number, number, number]

/** Angular radius of a theme's region, in radians. Neighbouring anchors are about 0.56 rad apart. */
export const THEME_CAP = 0.3
export const R_CORE = 0.14
export const R_SHELL = 1

/** Depth = commonness. A singleton (score 100) sits on the shell; a cluster everyone shares sinks to the core. */
export function radiusForScore(score: number): number {
  const s = Math.min(100, Math.max(0, score)) / 100
  return R_CORE + (R_SHELL - R_CORE) * Math.pow(s, 1.4)
}

export function radiusFor(n: number, N: number): number {
  return radiusForScore(rawScore(Math.max(1, n), Math.max(1, N)))
}

function normalize(v: Vec3): Vec3 {
  const l = Math.hypot(v[0], v[1], v[2]) || 1
  return [v[0] / l, v[1] / l, v[2] / l]
}

function tangentBasis(a: Vec3): [Vec3, Vec3] {
  const helper: Vec3 = Math.abs(a[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0]
  const u = normalize([
    helper[1] * a[2] - helper[2] * a[1],
    helper[2] * a[0] - helper[0] * a[2],
    helper[0] * a[1] - helper[1] * a[0],
  ])
  const v: Vec3 = [a[1] * u[2] - a[2] * u[1], a[2] * u[0] - a[0] * u[2], a[0] * u[1] - a[1] * u[0]]
  return [u, v]
}

/** Offsets a theme anchor by (du, dv) radians along its tangent plane, and returns a unit direction. */
export function offsetFromAnchor(anchor: Vec3, du: number, dv: number): Vec3 {
  const [u, v] = tangentBasis(anchor)
  return normalize([
    anchor[0] + u[0] * du + v[0] * dv,
    anchor[1] + u[1] * du + v[1] * dv,
    anchor[2] + u[2] * du + v[2] * dv,
  ])
}

// A fixed, seeded projection of the embedding onto two axes. Within a theme's region, clusters whose
// embeddings point the same way sit near each other, so direction carries topic at two scales: the
// theme (from the gate's tag) and the sub-topic (from the embedding).
let projection: [Float32Array, Float32Array] | null = null
function projectionAxes(dim: number): [Float32Array, Float32Array] {
  if (projection && projection[0].length === dim) return projection
  const rand = mulberry32(0x5a3e)
  const a = new Float32Array(dim)
  const b = new Float32Array(dim)
  for (let i = 0; i < dim; i++) {
    a[i] = gaussian(rand)
    b[i] = gaussian(rand)
  }
  const na = Math.hypot(...a)
  const nb = Math.hypot(...b)
  for (let i = 0; i < dim; i++) {
    a[i] /= na
    b[i] /= nb
  }
  projection = [a, b]
  return projection
}

export function clusterDirection(themeIdx: number, embedding: number[] | null, seed: number | string): Vec3 {
  const anchor = THEME_ANCHORS[themeIdx] ?? THEME_ANCHORS[0]
  const rand = mulberry32(hash32(seed))
  let du = gaussian(rand) * 0.25
  let dv = gaussian(rand) * 0.25
  if (embedding && embedding.length > 8) {
    const [a, b] = projectionAxes(embedding.length)
    let pa = 0
    let pb = 0
    for (let i = 0; i < embedding.length; i++) {
      pa += embedding[i] * a[i]
      pb += embedding[i] * b[i]
    }
    // A unit embedding projects onto a random unit axis with a spread of about 1/sqrt(dim).
    const k = Math.sqrt(embedding.length)
    du = du * 0.35 + Math.tanh((pa * k) / 1.6)
    dv = dv * 0.35 + Math.tanh((pb * k) / 1.6)
  }
  const mag = Math.hypot(du, dv)
  const scale = mag > 1 ? 1 / mag : 1
  return offsetFromAnchor(anchor, du * scale * THEME_CAP, dv * scale * THEME_CAP)
}
