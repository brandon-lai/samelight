// The sphere as one still picture on a 2D canvas: what shows while the live scene loads, and all that
// shows when the browser can't run WebGL2. It uses the same buffers, framing, projection and point
// profile as the shader (lib/sphere/*, shaders.ts), so the live scene fades in over it without a jump.
//
// Light has to add in linear space, as it does in the shader. A 2D canvas adds in sRGB, where a few
// overlapping dim lights already clip to white, so the points are splatted into a float buffer in
// linear light, bloomed there (threshold 0.5, like the live Bloom pass), and encoded to sRGB once.
// There is no flicker, flash or wander: a still is frozen by definition.
import { lights, tierLight } from "@/lib/design"
import { FOV_DEG } from "@/lib/sphere/frame"
import { pointScale } from "@/lib/sphere/points"
import { project, rotate } from "@/lib/sphere/project"
import type { SphereController } from "@/components/sphere/controller"

const HALF = 4.5
/** The shader's quad ends at d2 = HALF^2 ~ 20 (in sigma units), with the halo faded out from 14. */
const D2_MAX = 20
const LUT_N = 1024
const LUT_SCALE = LUT_N / D2_MAX
/** Members keep this share of their tier's chroma (MEMBER_CHROMA in the shader). */
const MEMBER_CHROMA = 0.35
/** A lead's colour comes in between these cluster sizes, in ln n (CHROMA_LN_FROM and _TO in the shader). */
const CHROMA_LN_FROM = 5.0
const CHROMA_LN_TO = 6.9
/** Shared with the live scene so both draw the rim at the same strength. */
export const LIMB_AMT = 0.16

const clamp01 = (x: number) => Math.min(1, Math.max(0, x))
const smoothstep = (a: number, b: number, x: number) => {
  const t = clamp01((x - a) / (b - a))
  return t * t * (3 - 2 * t)
}

function rgb(hex: string): [number, number, number] {
  const v = parseInt(hex.slice(1), 16)
  return [(v >> 16) & 255, (v >> 8) & 255, v & 255]
}

function rgba(hex: string, a: number): string {
  const [r, g, b] = rgb(hex)
  return `rgba(${r}, ${g}, ${b}, ${clamp01(a).toFixed(4)})`
}

const toLin = (c: number) => (c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4))

/** A hex colour in linear light, the way THREE.Color reads it for the shader's uniforms. */
function linear(hex: string): [number, number, number] {
  const [r, g, b] = rgb(hex)
  return [toLin(r / 255), toLin(g / 255), toLin(b / 255)]
}

/** The shader's mesopic rule: mix toward the colour's own luminance, in linear light. */
function desaturate(c: [number, number, number], keep: number): [number, number, number] {
  const y = 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]
  return [y + (c[0] - y) * keep, y + (c[1] - y) * keep, y + (c[2] - y) * keep]
}

/** sRGB encoding of a linear value in 0..1, as a byte, via a table (the inner loop runs per pixel). */
const ENCODE_N = 4096
let encodeLut: Uint8ClampedArray | null = null
function encoder(): Uint8ClampedArray {
  if (encodeLut) return encodeLut
  const t = new Uint8ClampedArray(ENCODE_N + 1)
  for (let i = 0; i <= ENCODE_N; i++) {
    const c = i / ENCODE_N
    t[i] = Math.round((c <= 0.0031308 ? c * 12.92 : 1.055 * Math.pow(c, 1 / 2.4) - 0.055) * 255)
  }
  encodeLut = t
  return t
}

/** The fragment shader's radial profile, core plus halo with its edge fade, tabulated over d2. */
const profiles = new Map<number, Float32Array>()
function profile(sharp: number): Float32Array {
  const hit = profiles.get(sharp)
  if (hit) return hit
  const lut = new Float32Array(LUT_N + 1)
  for (let i = 0; i <= LUT_N; i++) {
    const d2 = i / LUT_SCALE
    const core = Math.exp(-0.5 * d2 * sharp)
    const halo = 0.055 * Math.pow(1 + d2 / 2.5, -1.6)
    const I = (core * 1.4 + halo) * (1 - smoothstep(14, 20, d2))
    lut[i] = I < 0.002 ? 0 : I
  }
  profiles.set(sharp, lut)
  return lut
}

function tierOfScore(score: number): number {
  return score < 20 ? 0 : score < 40 ? 1 : score < 60 ? 2 : score < 80 ? 3 : score < 95 ? 4 : 5
}

/** The twilight limb and the warm core haze, as radial gradients sampled from the shader's profiles. */
function drawAtmosphere(ctx: CanvasRenderingContext2D, c: SphereController) {
  const cam = c.cam
  const f = cam.height / 2 / Math.tan(((FOV_DEG / 2) * Math.PI) / 180)
  const d = cam.dist
  const px = f / d
  const limbR = 1 / Math.sqrt(1 - 1 / (d * d))
  const { cx, cy } = c.framing
  const lift = (v: number) => Math.pow(clamp01(v), 1 / 2.2)

  const outer = limbR + 0.45
  const limb = ctx.createRadialGradient(cx, cy, 0, cx, cy, outer * px)
  for (let i = 0; i <= 32; i++) {
    const rho = (outer * i) / 32
    const band = Math.exp(-Math.pow((rho - limbR) / 0.035, 2)) + 0.35 * Math.exp(-Math.pow((rho - limbR) / 0.12, 2))
    const inner = (1 - smoothstep(limbR - 0.5, limbR + 0.02, rho)) * 0.025
    limb.addColorStop(i / 32, rgba(lights.limb, lift((band + inner) * LIMB_AMT)))
  }
  ctx.fillStyle = limb
  ctx.fillRect(cx - outer * px, cy - outer * px, 2 * outer * px, 2 * outer * px)

  // The haze fades to exactly zero at its edge: a radial gradient repeats its last stop out to the
  // corners of the rectangle it fills, and any tail left there drew a visible box around the sphere.
  const hazeR = 1.2
  const haze = ctx.createRadialGradient(cx, cy, 0, cx, cy, hazeR * px)
  for (let i = 0; i <= 24; i++) {
    const rho = (hazeR * i) / 24
    const v = (Math.exp(-(rho * rho) / (2 * 0.16 * 0.16)) + 0.25 * Math.exp(-(rho * rho) / (2 * 0.4 * 0.4))) * c.coreAmt
    haze.addColorStop(i / 24, rgba(lights.lamplight, lift(v) * 0.55 * (1 - smoothstep(0.6, hazeR, rho))))
  }
  ctx.fillStyle = haze
  ctx.fillRect(cx - hazeR * px, cy - hazeR * px, 2 * hazeR * px, 2 * hazeR * px)
  return { cx, cy, rPx: limbR * px }
}

/**
 * The live Bloom pass, approximated on the float buffer: keep what is brighter than the threshold,
 * blur it at quarter resolution (three box passes come close to a Gaussian), and add it back.
 */
function bloom(acc: Float32Array, w: number, h: number) {
  const F = 4
  const lw = Math.ceil(w / F)
  const lh = Math.ceil(h / F)
  const low = new Float32Array(lw * lh * 3)
  let any = false
  for (let y = 0; y < h; y++) {
    const ly = ((y / F) | 0) * lw
    for (let x = 0; x < w; x++) {
      const k = (y * w + x) * 3
      const l = 0.2126 * acc[k] + 0.7152 * acc[k + 1] + 0.0722 * acc[k + 2]
      if (l <= 0.5) continue
      const m = smoothstep(0.5, 0.8, l) / (F * F)
      const j = (ly + ((x / F) | 0)) * 3
      low[j] += acc[k] * m
      low[j + 1] += acc[k + 1] * m
      low[j + 2] += acc[k + 2] * m
      any = true
    }
  }
  if (!any) return
  const tmp = new Float32Array(low.length)
  const R = 3
  const norm = 1 / (2 * R + 1)
  for (let pass = 0; pass < 3; pass++) {
    for (let y = 0; y < lh; y++) {
      for (let x = 0; x < lw; x++) {
        let r = 0
        let g = 0
        let b = 0
        for (let i = -R; i <= R; i++) {
          const xx = Math.min(lw - 1, Math.max(0, x + i))
          const j = (y * lw + xx) * 3
          r += low[j]
          g += low[j + 1]
          b += low[j + 2]
        }
        const o = (y * lw + x) * 3
        tmp[o] = r * norm
        tmp[o + 1] = g * norm
        tmp[o + 2] = b * norm
      }
    }
    for (let y = 0; y < lh; y++) {
      for (let x = 0; x < lw; x++) {
        let r = 0
        let g = 0
        let b = 0
        for (let i = -R; i <= R; i++) {
          const yy = Math.min(lh - 1, Math.max(0, y + i))
          const j = (yy * lw + x) * 3
          r += tmp[j]
          g += tmp[j + 1]
          b += tmp[j + 2]
        }
        const o = (y * lw + x) * 3
        low[o] = r * norm
        low[o + 1] = g * norm
        low[o + 2] = b * norm
      }
    }
  }
  // Bilinear upsample, added at the live pass's intensity (0.9).
  const INTENSITY = 0.9
  for (let y = 0; y < h; y++) {
    const fy = Math.min(lh - 1, Math.max(0, (y + 0.5) / F - 0.5))
    const y0 = fy | 0
    const y1 = Math.min(lh - 1, y0 + 1)
    const ty = fy - y0
    for (let x = 0; x < w; x++) {
      const fx = Math.min(lw - 1, Math.max(0, (x + 0.5) / F - 0.5))
      const x0 = fx | 0
      const x1 = Math.min(lw - 1, x0 + 1)
      const tx = fx - x0
      const a = (y0 * lw + x0) * 3
      const b = (y0 * lw + x1) * 3
      const c = (y1 * lw + x0) * 3
      const d = (y1 * lw + x1) * 3
      const k = (y * w + x) * 3
      for (let ch = 0; ch < 3; ch++) {
        const top = low[a + ch] + (low[b + ch] - low[a + ch]) * tx
        const bot = low[c + ch] + (low[d + ch] - low[c + ch]) * tx
        acc[k + ch] += (top + (bot - top) * ty) * INTENSITY
      }
    }
  }
}

export function drawStill(canvas: HTMLCanvasElement, c: SphereController): void {
  const W = c.width
  const H = c.height
  const dpr = Math.min(typeof window === "undefined" ? 1 : window.devicePixelRatio || 1, 2)
  const bw = Math.max(1, Math.round(W * dpr))
  const bh = Math.max(1, Math.round(H * dpr))
  if (canvas.width !== bw || canvas.height !== bh) {
    canvas.width = bw
    canvas.height = bh
  }
  const ctx = canvas.getContext("2d")
  if (!ctx) return
  ctx.setTransform(1, 0, 0, 1, 0, 0)
  ctx.globalCompositeOperation = "source-over"
  ctx.globalAlpha = 1
  ctx.clearRect(0, 0, bw, bh)
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
  ctx.globalCompositeOperation = "lighter"
  const disc = drawAtmosphere(ctx, c)

  const s = c.snapshot
  const pts = c.points
  if (!s || !pts || pts.count === 0) {
    ctx.globalCompositeOperation = "source-over"
    return
  }

  // The light buffer covers the sphere's disc plus the widest halo, in CSS pixels.
  const pad = 32
  const ox = Math.max(0, Math.floor(disc.cx - disc.rPx - pad))
  const oy = Math.max(0, Math.floor(disc.cy - disc.rPx - pad))
  const w = Math.max(1, Math.min(Math.ceil(W) - ox, Math.ceil(2 * (disc.rPx + pad))))
  const h = Math.max(1, Math.min(Math.ceil(H) - oy, Math.ceil(2 * (disc.rPx + pad))))
  const acc = new Float32Array(w * h * 3)

  const cam = c.cam
  const yaw = c.yawEff
  const pitch = c.pitchEff
  const scale = pointScale(c.quality, c.framing.radiusPx)
  const logN = c.logN
  const exposure = c.exposure
  const tierLin = tierLight.map(linear)
  const redLin = linear(lights.auroraRed)
  const soft = profile(1)
  const sharp = profile(1.7)

  for (let p = 0; p < pts.count; p++) {
    const n = pts.data[p * 4]
    const idx = pts.data[p * 4 + 1]
    const member = pts.data[p * 4 + 3]
    const dx = pts.dir[p * 3]
    const dy = pts.dir[p * 3 + 1]
    const dz = pts.dir[p * 3 + 2]
    const offx = pts.offset[p * 3]
    const offy = pts.offset[p * 3 + 1]
    const offz = pts.offset[p * 3 + 2]
    const sc = n <= 1 || logN <= 0 ? 1 : clamp01(1 - Math.log(n) / logN)
    const r = c.radii[idx]
    const tier = tierOfScore(Math.round(sc * 100))

    // The tangent basis of the shader, so members spread identically.
    const hx = Math.abs(dy) < 0.9 ? 0 : 1
    const hy = Math.abs(dy) < 0.9 ? 1 : 0
    let ux = hy * dz
    let uy = -hx * dz
    let uz = hx * dy - hy * dx
    const ul = Math.hypot(ux, uy, uz) || 1
    ux /= ul
    uy /= ul
    uz /= ul
    const vx = dy * uz - dz * uy
    const vy = dz * ux - dx * uz
    const vz = dx * uy - dy * ux
    const spread = 0.008 + 0.0105 * Math.log(Math.max(n, 1))
    const wx = dx * r + (ux * offx + vx * offy + dx * offz) * spread
    const wy = dy * r + (uy * offx + vy * offy + dy * offz) * spread
    const wz = dz * r + (uz * offx + vz * offy + dz * offz) * spread

    const q = rotate([wx, wy, wz], yaw, pitch)
    const pr = project(q, cam)
    const facing = rotate([dx, dy, dz], yaw, pitch)[2]
    const lead = member < 0.5
    const hi = idx === c.highlight
    let bright = tier === 3 ? 0.7 : 1
    const mass = lead ? Math.log(Math.max(1, n / Math.max(1, pts.memberCap))) : 0
    bright *= 1 + 0.5 * mass
    bright *= hi ? 2.2 : exposure
    // The far side shows through the glassy sphere, a little dimmer, as depth would make it.
    if (facing < 0) bright *= 0.6
    const sigma = 0.85 * scale * Math.pow(3.6 / Math.max(0.2, pr.depth), 0.6) * (lead ? 1.25 + 0.15 * mass : 1)

    // Mesopic colour, as in the shader: members and small clusters' leads keep MEMBER_CHROMA; a lead
    // gains the rest as its cluster grows (except one standing in for a far-side cluster); a highlight
    // keeps all of it.
    const far = pts.lod ? 1 - smoothstep(-0.45, -0.05, facing) : 0
    const big = smoothstep(CHROMA_LN_FROM, CHROMA_LN_TO, Math.log(Math.max(n, 1)))
    const keep = hi ? 1 : Math.max(lead ? big * (1 - far) : 0, MEMBER_CHROMA)
    const col = desaturate(tier === 4 && Math.hypot(offx, offy) > 0.8 ? redLin : tierLin[tier], keep)
    const cr = col[0] * bright
    const cg = col[1] * bright
    const cb = col[2] * bright
    const lut = tier === 5 ? sharp : soft

    const px = pr.x - ox
    const py = pr.y - oy
    const R = HALF * sigma
    const x0 = Math.max(0, Math.floor(px - R))
    const x1 = Math.min(w - 1, Math.ceil(px + R))
    const y0 = Math.max(0, Math.floor(py - R))
    const y1 = Math.min(h - 1, Math.ceil(py + R))
    if (x0 > x1 || y0 > y1) continue
    const inv = 1 / (sigma * sigma)
    for (let y = y0; y <= y1; y++) {
      const ddy = y + 0.5 - py
      const dy2 = ddy * ddy * inv
      if (dy2 >= D2_MAX) continue
      let k = (y * w + x0) * 3
      for (let x = x0; x <= x1; x++, k += 3) {
        const ddx = x + 0.5 - px
        const d2 = ddx * ddx * inv + dy2
        if (d2 >= D2_MAX) continue
        const I = lut[(d2 * LUT_SCALE) | 0]
        acc[k] += cr * I
        acc[k + 1] += cg * I
        acc[k + 2] += cb * I
      }
    }
  }

  bloom(acc, w, h)

  // One sRGB encode of the clipped linear light, the way the live pass outputs it (no tone mapping).
  // The canvas is transparent over the page's sky, and "lighter" adds alpha as well as colour, so an
  // opaque layer would paint its dark pixels as a black box. Light carries its own alpha instead: the
  // brightest channel, with the colour un-premultiplied, so the canvas holds exactly the added light.
  const enc = encoder()
  const img = new ImageData(w, h)
  const out = img.data
  for (let i = 0, k = 0; i < w * h; i++, k += 3) {
    const r = enc[(Math.min(1, acc[k]) * ENCODE_N) | 0]
    const g = enc[(Math.min(1, acc[k + 1]) * ENCODE_N) | 0]
    const b = enc[(Math.min(1, acc[k + 2]) * ENCODE_N) | 0]
    const a = Math.max(r, g, b)
    if (a === 0) continue
    const o = i * 4
    const un = 255 / a
    out[o] = Math.round(r * un)
    out[o + 1] = Math.round(g * un)
    out[o + 2] = Math.round(b * un)
    out[o + 3] = a
  }
  const layer = document.createElement("canvas")
  layer.width = w
  layer.height = h
  layer.getContext("2d")?.putImageData(img, 0, 0)
  ctx.imageSmoothingEnabled = true
  ctx.drawImage(layer, ox, oy, w, h)
  ctx.globalCompositeOperation = "source-over"
}
