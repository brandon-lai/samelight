// Your own light: the orb and its short trail, drawn on a 2D canvas above the sphere and blended
// additively (CSS plus-lighter), so one implementation serves the live scene and the still alike.
import { lights } from "@/lib/design"
import type { SphereController } from "@/components/sphere/controller"

function rgba(hex: string, a: number): string {
  const v = parseInt(hex.slice(1), 16)
  return `rgba(${(v >> 16) & 255}, ${(v >> 8) & 255}, ${v & 255}, ${Math.min(1, Math.max(0, a)).toFixed(4)})`
}

function dot(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, color: string, a: number) {
  const g = ctx.createRadialGradient(x, y, 0, x, y, r)
  g.addColorStop(0, rgba(color, a))
  g.addColorStop(1, rgba(color, 0))
  ctx.fillStyle = g
  ctx.fillRect(x - r, y - r, 2 * r, 2 * r)
}

/** Four thin diffraction spikes, the way a lens draws the brightest star in a frame. */
function spikes(ctx: CanvasRenderingContext2D, x: number, y: number, len: number, color: string, a: number) {
  for (const [dx, dy] of [[1, 0], [0, 1]] as const) {
    const g = ctx.createLinearGradient(x - dx * len, y - dy * len, x + dx * len, y + dy * len)
    g.addColorStop(0, rgba(color, 0))
    g.addColorStop(0.5, rgba(color, a))
    g.addColorStop(1, rgba(color, 0))
    ctx.fillStyle = g
    if (dx) ctx.fillRect(x - len, y - 0.6, 2 * len, 1.2)
    else ctx.fillRect(x - 0.6, y - len, 1.2, 2 * len)
  }
}

const drawn = new WeakMap<HTMLCanvasElement, boolean>()

export function drawOrb(canvas: HTMLCanvasElement, c: SphereController, now: number): void {
  const v = c.orbView(now)
  const had = drawn.get(canvas) ?? false
  if (!v && !had) return
  const dpr = Math.min(window.devicePixelRatio || 1, 2)
  const bw = Math.max(1, Math.round(c.width * dpr))
  const bh = Math.max(1, Math.round(c.height * dpr))
  if (canvas.width !== bw || canvas.height !== bh) {
    canvas.width = bw
    canvas.height = bh
  }
  const ctx = canvas.getContext("2d")
  if (!ctx) return
  ctx.setTransform(1, 0, 0, 1, 0, 0)
  ctx.clearRect(0, 0, bw, bh)
  drawn.set(canvas, !!v)
  if (!v || v.alpha <= 0.002) return
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
  ctx.globalCompositeOperation = "lighter"

  for (const t of c.trail) {
    const age = (now - t.t) / 320
    if (age >= 1) continue
    dot(ctx, t.x, t.y, v.core * (2.2 - 1.2 * age), v.color, 0.22 * (1 - age) * v.alpha)
  }
  // A wide, faint halo (scatter in the lens), then the white-hot core shading into the orb's colour.
  dot(ctx, v.x, v.y, v.core * 8, v.color, 0.16 * v.alpha)
  if (v.mark) spikes(ctx, v.x, v.y, v.core * 9 * (0.6 + 0.4 * v.mark), v.color, 0.55 * v.mark * v.alpha)
  const g = ctx.createRadialGradient(v.x, v.y, 0, v.x, v.y, v.core * 2)
  g.addColorStop(0, rgba(lights.daylight, v.alpha))
  g.addColorStop(0.3, rgba(v.color, 0.9 * v.alpha))
  g.addColorStop(1, rgba(v.color, 0))
  ctx.fillStyle = g
  ctx.fillRect(v.x - v.core * 2, v.y - v.core * 2, v.core * 4, v.core * 4)
  ctx.globalCompositeOperation = "source-over"
}
