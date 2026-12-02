// Hex mirror of the tokens in app/globals.css, for the two places that can't read CSS variables:
// Satori (next/og images) and the WebGL shaders. Regenerate with `node scripts/tokens.mjs` when the
// palette changes. Every value here was computed from a real light source (see DESIGN.md).
export const tokens = {
  night950: "#03050c",
  night900: "#080b14",
  night850: "#0e121d",
  night800: "#171b27",
  night700: "#292d39",
  night600: "#494d57",
  night400: "#83868f",
  night300: "#babdc6",
  night200: "#d5d7de",
  day50: "#f7eee9",
  day100: "#ede2dd",
  lamp200: "#ffd4a6",
  lamp300: "#ffbe7b",
  lamp400: "#f9aa58",
  lamp500: "#e09036",
  sodium900: "#231103",
} as const

/** Emissive colours of the six tiers, plus the aurora's red line and your own orb. */
export const lights = {
  daylight: "#fef0e9",
  lamplight: "#ffb86a",
  candlelight: "#f18f40",
  firefly: "#cfef46",
  aurora: "#8ee327",
  auroraRed: "#f2706e",
  supernova: "#d4e4ff",
  /** The twilight limb on the sphere's rim: blue-hour skylight (the night hue, 269.8) at chroma 0.10. */
  limb: "#5b6eac",
} as const

export const tierLight = [
  lights.daylight,
  lights.lamplight,
  lights.candlelight,
  lights.firefly,
  lights.aurora,
  lights.supernova,
] as const
