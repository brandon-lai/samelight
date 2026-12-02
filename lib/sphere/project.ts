// Projection shared by the no-WebGL still, the OG images and the cluster picker, so all three agree
// with the live scene about where a cluster is. The sphere turns by yaw (about Y) and then pitch
// (about X), which is three.js Euler order "XYZ" with z = 0. The camera sits on +Z looking at the origin.
import type { Vec3 } from "@/lib/sphere/layout"

export function rotate(p: Vec3, yaw: number, pitch: number): Vec3 {
  const cy = Math.cos(yaw)
  const sy = Math.sin(yaw)
  const x1 = p[0] * cy + p[2] * sy
  const z1 = -p[0] * sy + p[2] * cy
  const cp = Math.cos(pitch)
  const sp = Math.sin(pitch)
  return [x1, p[1] * cp - z1 * sp, p[1] * sp + z1 * cp]
}

/** The yaw and pitch that turn a unit direction to face the camera. */
export function facing(dir: Vec3): { yaw: number; pitch: number } {
  const r = Math.hypot(dir[0], dir[2])
  return { yaw: Math.atan2(-dir[0], dir[2]), pitch: Math.atan2(dir[1], r) }
}

export type Camera2D = { dist: number; fovDeg: number; width: number; height: number; cx?: number; cy?: number }

export function project(p: Vec3, cam: Camera2D): { x: number; y: number; scale: number; depth: number } {
  const depth = cam.dist - p[2]
  const f = cam.height / 2 / Math.tan(((cam.fovDeg / 2) * Math.PI) / 180)
  const s = f / depth
  return { x: (cam.cx ?? cam.width / 2) + p[0] * s, y: (cam.cy ?? cam.height / 2) - p[1] * s, scale: s, depth }
}
