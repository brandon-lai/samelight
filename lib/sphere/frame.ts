// Camera framing shared by the WebGL scene, the 2D still, the picker and the OG images, so all of them
// agree about where the sphere sits on screen.
export const FOV_DEG = 40

export type Framing = {
  /** Camera distance from the sphere's centre. */
  dist: number
  fovDeg: number
  /** Screen position of the sphere's centre, in CSS pixels from the top left. */
  cx: number
  cy: number
  /** The sphere's on-screen radius at the shell, in CSS pixels (approximately). */
  radiusPx: number
}

/**
 * The sphere is the page: it fills about 62% of the shorter side on wide screens and 88% of the width on
 * phones, and sits a little above the middle so the lower third stays clear for the glass box.
 */
export function frameSphere(width: number, height: number): Framing {
  const aspect = width / Math.max(1, height)
  const narrow = width < 640
  const t = Math.tan(((FOV_DEG / 2) * Math.PI) / 180)
  const fillH = narrow ? 0.4 : aspect < 1.1 ? 0.5 : 0.62
  const fillW = narrow ? 0.88 : 0.8
  const distH = 1 / (t * fillH)
  const distW = 1 / (t * aspect * fillW)
  const dist = Math.max(distH, distW, 2.2)
  const cy = height * (narrow ? 0.36 : aspect < 1.1 ? 0.38 : 0.42)
  const focal = height / 2 / t
  return { dist, fovDeg: FOV_DEG, cx: width / 2, cy, radiusPx: focal / dist }
}

/** Pixel offset that moves the projection centre from the middle of the screen to (cx, cy). */
export function viewOffsetY(height: number, f: Framing): number {
  return height / 2 - f.cy
}
