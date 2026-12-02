// Derives Same Light's colours from the light sources the tier names point at.
// Run: node scripts/palette.mjs
//
// Each source is a spectrum (a Planck curve, an emission line, or a measured
// bioluminescence band). We integrate it against the CIE 1931 2° colour matching
// functions (Wyman, Sloan & Shirley 2013 multi-lobe fit), convert XYZ to OKLCH,
// and keep the hue and the relative chroma. Lightness is then chosen per use:
// emissive points in the shader run at full intensity, UI text runs at the
// lightness that measures 4.5:1 on the glass.
import { converter, formatHex, toGamut, wcagContrast } from "culori"

const g = (x, mu, s1, s2) => {
  const s = x < mu ? s1 : s2
  return Math.exp(-((x - mu) ** 2) / (2 * s * s))
}
const cmf = (l) => [
  1.056 * g(l, 599.8, 37.9, 31.0) + 0.362 * g(l, 442.0, 16.0, 26.7) - 0.065 * g(l, 501.1, 20.4, 26.2),
  0.821 * g(l, 568.8, 46.9, 40.5) + 0.286 * g(l, 530.9, 16.3, 31.1),
  1.217 * g(l, 437.0, 11.8, 36.0) + 0.681 * g(l, 459.0, 26.0, 13.8),
]

const h = 6.62607015e-34
const c = 2.99792458e8
const k = 1.380649e-23
const planck = (T) => (nm) => {
  const l = nm * 1e-9
  return 1 / (l ** 5 * (Math.exp((h * c) / (l * k * T)) - 1))
}
const gaussian = (mu, fwhm) => (nm) => g(nm, mu, fwhm / 2.355, fwhm / 2.355)

function integrate(spd) {
  let X = 0
  let Y = 0
  let Z = 0
  for (let nm = 360; nm <= 830; nm += 0.5) {
    const p = spd(nm)
    const [x, y, z] = cmf(nm)
    X += p * x
    Y += p * y
    Z += p * z
  }
  return { mode: "xyz65", x: X / Y, y: 1, z: Z / Y }
}
const line = (nm) => {
  const [x, y, z] = cmf(nm)
  return { mode: "xyz65", x: x / y, y: 1, z: z / y }
}

const oklch = converter("oklch")
const rgb = converter("rgb")
const inGamut = toGamut("rgb", "oklch")

// Physical sources. Values are the ones the tier names point at.
export const sources = {
  // The Sun's photosphere, IAU nominal effective temperature.
  daylight: integrate(planck(5772)),
  // A household incandescent bulb.
  lamplight: integrate(planck(2700)),
  // A paraffin candle flame.
  candlelight: integrate(planck(1900)),
  // Photinus pyralis bioluminescence: peak ~562 nm, ~70 nm wide.
  firefly: integrate(gaussian(562, 70)),
  // Atomic oxygen's green auroral line, and its high-altitude red line.
  aurora: line(557.7),
  auroraRed: line(630.0),
  // A young core-collapse supernova photosphere.
  supernova: integrate(planck(20000)),
  // Blue-hour skylight, used to tint the night neutrals.
  blueHour: integrate(planck(12000)),
  // High-pressure sodium streetlight skyglow on the horizon.
  sodium: integrate(planck(2100)),
}

// Emissive colour: the source's hue and chroma at a given OKLCH lightness,
// mapped into sRGB keeping hue and lightness.
export function at(src, L, chromaScale = 1) {
  const o = oklch(src)
  return inGamut({ mode: "oklch", l: L, c: o.c * chromaScale, h: o.h })
}

const fmt = (o) => `oklch(${o.l.toFixed(3)} ${o.c.toFixed(3)} ${(o.h ?? 0).toFixed(1)})`

if (import.meta.url === `file://${process.argv[1]}`) {
  console.log("source        hue    chroma@source   emissive(L=0.86)                 hex")
  for (const [name, src] of Object.entries(sources)) {
    const o = oklch(src)
    const e = oklch(at(src, 0.86))
    console.log(
      name.padEnd(13),
      (o.h ?? 0).toFixed(1).padStart(6),
      o.c.toFixed(3).padStart(9),
      "     ",
      fmt(e).padEnd(32),
      formatHex(rgb(e)),
    )
  }
  // Night neutrals: blue-hour hue at low chroma.
  const hue = oklch(sources.blueHour).h
  console.log("\nnight hue", hue.toFixed(1), "sodium hue", oklch(sources.sodium).h.toFixed(1))
  const night = (L, C) => ({ mode: "oklch", l: L, c: C, h: hue })
  for (const L of [0.1, 0.13, 0.16, 0.2, 0.26, 0.34, 0.5, 0.66, 0.78, 0.86, 0.94, 0.97]) {
    console.log("night", L, fmt(night(L, L < 0.5 ? 0.022 : 0.012)), formatHex(rgb(night(L, L < 0.5 ? 0.022 : 0.012))))
  }
  const fg = { mode: "oklch", l: 0.95, c: 0.008, h: oklch(sources.daylight).h }
  console.log("\ncontrast fg on night .16", wcagContrast(fg, night(0.16, 0.022)).toFixed(2))
}
