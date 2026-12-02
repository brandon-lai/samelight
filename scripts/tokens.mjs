// Builds the token ramps from scripts/palette.mjs and prints them three ways:
// CSS custom properties (OKLCH), the hex mirror Satori needs (lib/design.ts),
// and the DESIGN.md front matter. Run: node scripts/tokens.mjs
import { converter, formatHex, toGamut, wcagContrast } from "culori"
import { sources } from "./palette.mjs"

const oklch = converter("oklch")
const rgb = converter("rgb")
const inGamut = toGamut("rgb", "oklch")
const hueOf = (s) => oklch(s).h
const mk = (l, c, h, alpha) => {
  const col = inGamut({ mode: "oklch", l, c, h })
  const o = oklch(col)
  return { ...o, h: o.h ?? h, alpha }
}
const css = (o) =>
  `oklch(${(o.l * 100).toFixed(1)}% ${o.c.toFixed(3)} ${(o.h ?? 0).toFixed(1)}${o.alpha !== undefined ? ` / ${o.alpha}` : ""})`
const hex = (o) => formatHex(rgb({ ...o, alpha: undefined }))

const H = {
  night: hueOf(sources.blueHour),
  day: hueOf(sources.daylight),
  lamp: hueOf(sources.lamplight),
  candle: hueOf(sources.candlelight),
  firefly: hueOf(sources.firefly),
  aurora: hueOf(sources.aurora),
  auroraRed: hueOf(sources.auroraRed),
  nova: hueOf(sources.supernova),
  sodium: hueOf(sources.sodium),
}

// Primitive ramps, named by source.
export const prim = {
  "night-950": mk(0.115, 0.02, H.night),
  "night-900": mk(0.15, 0.022, H.night),
  "night-850": mk(0.185, 0.024, H.night),
  "night-800": mk(0.225, 0.024, H.night),
  "night-700": mk(0.3, 0.022, H.night),
  "night-600": mk(0.42, 0.018, H.night),
  "night-400": mk(0.62, 0.014, H.night),
  "night-300": mk(0.8, 0.012, H.night),
  "night-200": mk(0.88, 0.01, H.night),
  "day-50": mk(0.955, 0.012, H.day),
  "day-100": mk(0.92, 0.014, H.day),
  "lamp-200": mk(0.9, 0.08, H.lamp),
  "lamp-300": mk(0.85, 0.115, H.lamp),
  "lamp-400": mk(0.8, 0.135, H.lamp),
  "lamp-500": mk(0.72, 0.14, H.lamp),
  "sodium-900": mk(0.2, 0.04, H.sodium),
  // Emissive tier lights (shader and swatches).
  "light-daylight": mk(0.965, 0.018, H.day),
  "light-lamplight": mk(0.84, 0.13, H.lamp),
  "light-candlelight": mk(0.74, 0.15, H.candle),
  "light-firefly": mk(0.9, 0.19, H.firefly),
  "light-aurora": mk(0.83, 0.22, H.aurora),
  "light-aurora-red": mk(0.7, 0.16, H.auroraRed),
  "light-supernova": mk(0.92, 0.06, H.nova),
}

if (import.meta.url === `file://${process.argv[1]}`) {
  console.log("/* primitives */")
  for (const [k, v] of Object.entries(prim)) console.log(`  --${k}: ${css(v)}; /* ${hex(v)} */`)
  console.log("\n// hex mirror")
  console.log(JSON.stringify(Object.fromEntries(Object.entries(prim).map(([k, v]) => [k, hex(v)])), null, 2))
  const fg = prim["day-50"]
  for (const bg of ["night-950", "night-900", "night-850", "night-800"]) {
    console.log(
      bg,
      "fg",
      wcagContrast(fg, prim[bg]).toFixed(2),
      "muted",
      wcagContrast(prim["night-300"], prim[bg]).toFixed(2),
      "lamp300",
      wcagContrast(prim["lamp-300"], prim[bg]).toFixed(2),
    )
  }
  console.log("night-950 on lamp-400", wcagContrast(prim["night-950"], prim["lamp-400"]).toFixed(2))
  for (const t of ["daylight", "lamplight", "candlelight", "firefly", "aurora", "supernova"])
    console.log(t, "on night-850", wcagContrast(prim[`light-${t}`], prim["night-850"]).toFixed(2))
}
