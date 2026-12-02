// The sphere's single source of truth for everything that moves: rotation, drag inertia, the aim that
// turns a cluster toward you, the camera dolly, highlights, and the orb's flight. The WebGL scene, the
// 2D still, the orb layer and the cluster picker all read from one instance, so they always agree.
import { lights } from "@/lib/design"
import { uniquenessScore, tierFor } from "@/lib/score"
import { FOV_DEG, frameSphere, type Framing } from "@/lib/sphere/frame"
import { radiusFor, type Vec3 } from "@/lib/sphere/layout"
import { buildPoints, exposureFor, pointScale, QUALITY, type PointBuffers, type Quality } from "@/lib/sphere/points"
import { project, rotate, type Camera2D } from "@/lib/sphere/project"
import type { Snapshot } from "@/lib/sphere/snapshot"

export type Pt = { x: number; y: number }

/** One turn every four minutes. */
const SPIN = (2 * Math.PI) / 240
const PITCH_LIMIT = 1.35
/** Where a landing cluster is turned to, in camera space: up and to the right, clear of the card below. */
const T_LAND = norm([0.42, 0.42, 0.8])
/** Where a shared cluster is turned to when a deep link opens: just above the middle, zoomed in. */
const T_DEEP = norm([0.12, 0.2, 1])
const HOLD_R = 1.18
const RISE_MS = 600
/** Hold-to-landing time. With a quick answer the whole flight runs about 2.1 s from Enter (400 ms collapse,
 * 600 ms rise, 1100 ms travel); a late answer gets a shorter 900 ms travel so the wait never grows twice. */
const TRAVEL_MS = 1100
const LATE_TRAVEL_MS = 900
const LAND_DOLLY = 0.92
const DEEP_DOLLY = 0.74

export type FlightKind = "cluster" | "held" | "preview"
export type FlightTarget = {
  kind: FlightKind
  dir: Vec3
  r: number
  /** Index of the cluster in the snapshot, or -1 (held and preview never join one). */
  cluster: number
  color: string
}

type Tween = { t0: number; dur: number; from: [number, number, number]; to: [number, number, number] }

type Orb =
  | { phase: "none" }
  | { phase: "rise"; t0: number; from: Pt }
  | { phase: "hold"; t0: number }
  | { phase: "travel"; t0: number; dur: number; target: FlightTarget; from: Vec3; T: Vec3; done: () => void }
  | { phase: "landed"; t0: number; target: FlightTarget; fade: boolean }
  | { phase: "dissolve"; t0: number; at: Pt; done: () => void }
  | { phase: "recall"; t0: number; from: Pt; to: Pt; done: () => void }
  | { phase: "release"; t0: number; target: FlightTarget }

type Pending = { kind: "land"; target: FlightTarget; done: () => void } | { kind: "dissolve"; done: () => void } | { kind: "recall"; to: Pt; done: () => void }

/** `mark` (0..1) draws the diffraction spikes that only your own landed light carries. */
export type OrbView = { x: number; y: number; core: number; alpha: number; color: string; trail: boolean; mark?: number }

function norm(v: Vec3): Vec3 {
  const l = Math.hypot(v[0], v[1], v[2]) || 1
  return [v[0] / l, v[1] / l, v[2] / l]
}
const clamp01 = (x: number) => Math.min(1, Math.max(0, x))
const wrapPi = (a: number) => Math.atan2(Math.sin(a), Math.cos(a))
const easeInOutCubic = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2)
const easeInOutSine = (t: number) => -(Math.cos(Math.PI * t) - 1) / 2
const easeOutCubic = (t: number) => 1 - Math.pow(1 - t, 3)

/** Straight sRGB blend of two hex colours (the orb layer adds in sRGB, like the still). */
function mixHex(a: string, b: string, t: number): string {
  const pa = parseInt(a.slice(1), 16)
  const pb = parseInt(b.slice(1), 16)
  const ch = (shift: number) => Math.round(((pa >> shift) & 255) * (1 - t) + ((pb >> shift) & 255) * t)
  return `#${((ch(16) << 16) | (ch(8) << 8) | ch(0)).toString(16).padStart(6, "0")}`
}

function bezier(p0: Pt, p1: Pt, p2: Pt, p3: Pt, t: number): Pt {
  const u = 1 - t
  const a = u * u * u
  const b = 3 * u * u * t
  const c = 3 * u * t * t
  const d = t * t * t
  return { x: a * p0.x + b * p1.x + c * p2.x + d * p3.x, y: a * p0.y + b * p1.y + c * p2.y + d * p3.y }
}

/**
 * The yaw and pitch (Euler XYZ, as in lib/sphere/project.ts) that carry `dir` to `T` in camera space,
 * choosing the yaw nearest the current one. Near the poles an exact solution may not exist; the result
 * then lands as close as it can, and callers use the actual rotated direction.
 */
export function aimAt(dir: Vec3, T: Vec3, currentYaw: number): { yaw: number; pitch: number } {
  const A = dir[0]
  const B = dir[2]
  const R = Math.hypot(A, B)
  let yaw = currentYaw
  if (R > 1e-6) {
    // x after the yaw is A cos y + B sin y = R cos(y - phi).
    const phi = Math.atan2(B, A)
    const d = Math.acos(Math.max(-1, Math.min(1, T[0] / R)))
    const c1 = currentYaw + wrapPi(phi + d - currentYaw)
    const c2 = currentYaw + wrapPi(phi - d - currentYaw)
    yaw = Math.abs(c1 - currentYaw) <= Math.abs(c2 - currentYaw) ? c1 : c2
  }
  const wy = dir[1]
  const wz = -dir[0] * Math.sin(yaw) + dir[2] * Math.cos(yaw)
  // A pitch p turns the (z, y) angle theta to theta - p.
  const pitch = wrapPi(Math.atan2(wy, wz) - Math.atan2(T[1], T[2]))
  return { yaw, pitch }
}

export type FrameStats = { frames: number; avgMs: number; p95Ms: number; worstMs: number }

export class SphereController {
  quality: Quality
  snapshot: Snapshot | null = null
  points: PointBuffers | null = null
  /** Cluster radii (depth), indexed like the snapshot. */
  radii = new Float32Array(0)
  logN = 0
  coreAmt = 0.03
  /** Bumps whenever the snapshot changes, so the scene knows to rebuild its buffers. */
  version = 0

  width = 1
  height = 1
  framing: Framing = frameSphere(1, 1)

  yaw = 0.6
  pitch = 0.18
  private yawVel = 0
  private pitchVel = 0
  dolly = 1
  private parallax = { x: 0, y: 0, tx: 0, ty: 0 }
  private aim: Tween | null = null
  dragging = false
  private lastDrag: { x: number; y: number; t: number } | null = null
  /** Set while the orb is in the air: drag and keys wait until it lands. */
  locked = false
  /** No rotation at all: the 2D still (no WebGL), and the moments before the live scene's first frame. */
  frozen = true
  private launchT0 = 0
  /** A cluster is hovered or selected: the idle spin waits, so the label stays put. */
  hoverHold = false
  userPaused = false
  reducedMotion = false
  /** Seconds of shader time; it only advances while motion is allowed. */
  time = 0

  highlight = -1
  highlightAmt = 0
  private highlightTarget = 0
  pulseT0 = -1

  orb: Orb = { phase: "none" }
  private pending: Pending | null = null
  trail: { x: number; y: number; t: number }[] = []

  private lastNow = 0
  private frameTimes = new Float32Array(240)
  private frameCount = 0
  private viewListeners = new Set<() => void>()
  private snapshotListeners = new Set<() => void>()

  constructor(quality: Quality = QUALITY.desktop) {
    this.quality = quality
  }

  /**
   * The idle spin, twinkle and parallax. Reduced motion only sets the default (the page starts paused);
   * the pause control is the person's own choice either way. Flights and tweens follow reducedMotion.
   */
  get motionAllowed(): boolean {
    return !this.userPaused
  }

  get yawEff(): number {
    return this.yaw + this.parallax.x
  }

  /** How bright each light is drawn, so the whole sphere adds up to the same mean light at any size. */
  get exposure(): number {
    const r = this.framing.radiusPx
    return exposureFor(this.points?.count ?? 0, r, pointScale(this.quality, r))
  }

  get pitchEff(): number {
    return this.pitch + this.parallax.y
  }

  get cam(): Camera2D {
    return {
      dist: this.framing.dist * this.dolly,
      fovDeg: FOV_DEG,
      width: this.width,
      height: this.height,
      cx: this.framing.cx,
      cy: this.framing.cy,
    }
  }

  onView(fn: () => void): () => void {
    this.viewListeners.add(fn)
    return () => this.viewListeners.delete(fn)
  }

  onSnapshot(fn: () => void): () => void {
    this.snapshotListeners.add(fn)
    return () => this.snapshotListeners.delete(fn)
  }

  resize(width: number, height: number) {
    this.width = Math.max(1, width)
    this.height = Math.max(1, height)
    this.framing = frameSphere(this.width, this.height)
    this.viewListeners.forEach((f) => f())
  }

  setQuality(q: Quality) {
    if (q.name === this.quality.name) return
    this.quality = q
    if (this.snapshot) this.setSnapshot(this.snapshot)
  }

  setSnapshot(s: Snapshot) {
    this.snapshot = s
    this.points = buildPoints(s, this.quality)
    const N = Math.max(1, s.total)
    const k = s.clusters.n.length
    this.radii = new Float32Array(k)
    let core = 0
    for (let i = 0; i < k; i++) {
      const r = radiusFor(s.clusters.n[i], N)
      this.radii[i] = r
      if (r < 0.4) core += s.clusters.n[i]
    }
    this.logN = N > 1 ? Math.log(N) : 0
    // The warm haze follows how much of the sphere has sunk to the core. Cold start: barely there.
    this.coreAmt = 0.03 + 0.4 * Math.min(1, core / N)
    this.version++
    this.snapshotListeners.forEach((f) => f())
  }

  /** Adds one entry to a cluster locally (or a new cluster), so a landing shows at once. */
  applyLanding(c: { id: number; dir: Vec3; n: number; theme: number; label: string | null }, N: number): number {
    const s = this.snapshot
    if (!s) return -1
    const ids = s.clusters.id
    let i = ids.indexOf(c.id)
    const next: Snapshot = {
      ...s,
      total: Math.max(s.total, N),
      clusters: {
        id: [...ids],
        dir: [...s.clusters.dir],
        n: [...s.clusters.n],
        theme: [...s.clusters.theme],
        label: [...s.clusters.label],
      },
    }
    if (i === -1) {
      i = next.clusters.id.length
      next.clusters.id.push(c.id)
      next.clusters.dir.push(c.dir[0], c.dir[1], c.dir[2])
      next.clusters.n.push(c.n)
      next.clusters.theme.push(c.theme)
      next.clusters.label.push(c.label)
    } else {
      next.clusters.n[i] = Math.max(next.clusters.n[i], c.n)
      next.clusters.label[i] = c.label
    }
    this.setSnapshot(next)
    return i
  }

  clusterCentre(i: number): Vec3 {
    const s = this.snapshot!
    const r = this.radii[i]
    return [s.clusters.dir[i * 3] * r, s.clusters.dir[i * 3 + 1] * r, s.clusters.dir[i * 3 + 2] * r]
  }

  tierOf(i: number) {
    const s = this.snapshot!
    return tierFor(uniquenessScore(Math.max(1, s.clusters.n[i]), Math.max(1, s.total)))
  }

  /** Screen position of a point given in sphere space. */
  toScreen(p: Vec3): { x: number; y: number; z: number; scale: number } {
    const q = rotate(p, this.yawEff, this.pitchEff)
    const pr = project(q, this.cam)
    return { x: pr.x, y: pr.y, z: q[2], scale: pr.scale }
  }

  /** Screen position of a point given in camera space (already rotated). */
  private camToScreen(q: Vec3): { x: number; y: number; scale: number } {
    const pr = project(q, this.cam)
    return { x: pr.x, y: pr.y, scale: pr.scale }
  }

  /** The cluster under a screen point, preferring the near side. */
  pick(x: number, y: number, radiusPx = 24): { index: number; x: number; y: number } | null {
    const s = this.snapshot
    const pts = this.points
    if (!s || !pts) return null
    let best = -1
    let bestScore = Infinity
    let bx = 0
    let by = 0
    const k = s.clusters.id.length
    for (let i = 0; i < k; i++) {
      if (!pts.drawn[i]) continue
      const p = this.toScreen(this.clusterCentre(i))
      const d = Math.hypot(p.x - x, p.y - y)
      if (d > radiusPx) continue
      const score = d - p.z * 10 - Math.log(s.clusters.n[i] + 1) * 2
      if (score < bestScore) {
        bestScore = score
        best = i
        bx = p.x
        by = p.y
      }
    }
    return best === -1 ? null : { index: best, x: bx, y: by }
  }

  /** The cluster most directly facing the viewer, for the keyboard's "in front" announcement. */
  frontCluster(): number {
    const s = this.snapshot
    const pts = this.points
    if (!s || !pts) return -1
    let best = -1
    let bestDot = -Infinity
    let bestNamed = -1
    let bestNamedDot = -Infinity
    for (let i = 0; i < s.clusters.id.length; i++) {
      if (!pts.drawn[i]) continue
      const d = rotate([s.clusters.dir[i * 3], s.clusters.dir[i * 3 + 1], s.clusters.dir[i * 3 + 2]], this.yawEff, this.pitchEff)
      if (d[2] > bestDot) {
        bestDot = d[2]
        best = i
      }
      if (s.clusters.label[i] && d[2] > bestNamedDot) {
        bestNamedDot = d[2]
        bestNamed = i
      }
    }
    // Prefer a named cluster if one is within about 12 degrees of the middle.
    return bestNamed !== -1 && bestNamedDot > Math.cos(0.21) ? bestNamed : best
  }

  // Input ---------------------------------------------------------------------------------------

  beginDrag(x: number, y: number, now: number) {
    if (this.locked || this.frozen) return
    this.dragging = true
    this.aim = null
    this.yawVel = 0
    this.pitchVel = 0
    this.lastDrag = { x, y, t: now }
  }

  drag(x: number, y: number, now: number) {
    if (!this.dragging || !this.lastDrag) return
    const k = 1 / Math.max(80, this.framing.radiusPx)
    const dx = (x - this.lastDrag.x) * k
    const dy = (y - this.lastDrag.y) * k
    const dt = Math.max(1, now - this.lastDrag.t) / 1000
    this.yaw += dx
    this.pitch = Math.max(-PITCH_LIMIT, Math.min(PITCH_LIMIT, this.pitch + dy))
    // Smoothed release velocity, so a flick keeps turning and a slow drag stops where it is.
    this.yawVel = this.yawVel * 0.6 + (dx / dt) * 0.4
    this.pitchVel = this.pitchVel * 0.6 + (dy / dt) * 0.4
    this.lastDrag = { x, y, t: now }
  }

  endDrag(now: number) {
    if (!this.dragging) return
    this.dragging = false
    if (this.reducedMotion || (this.lastDrag && now - this.lastDrag.t > 80)) {
      this.yawVel = 0
      this.pitchVel = 0
    }
    this.lastDrag = null
  }

  pointer(nx: number, ny: number) {
    // Cursor parallax: at most about 2 degrees, eased in frame().
    this.parallax.tx = nx * 0.035
    this.parallax.ty = ny * 0.025
  }

  /** Arrow keys: turn by a fixed step. */
  nudge(dYaw: number, dPitch: number, now: number) {
    if (this.locked) return
    const to: [number, number, number] = [
      this.yaw + dYaw,
      Math.max(-PITCH_LIMIT, Math.min(PITCH_LIMIT, this.pitch + dPitch)),
      this.dolly,
    ]
    this.tweenTo(to, 300, now)
  }

  private tweenTo(to: [number, number, number], dur: number, now: number) {
    // The still can't animate, but it can be redrawn once at the new angle (a deep link still finds its cluster).
    if (this.frozen || this.reducedMotion || dur <= 0) {
      ;[this.yaw, this.pitch, this.dolly] = to
      this.aim = null
      this.viewListeners.forEach((f) => f())
      return
    }
    this.aim = { t0: now, dur, from: [this.yaw, this.pitch, this.dolly], to }
  }

  /** Deep link: turn a cluster to just above the middle and move in. */
  focusCluster(i: number, now: number, dur = 1400) {
    const s = this.snapshot
    if (!s || i < 0) return
    const dir: Vec3 = [s.clusters.dir[i * 3], s.clusters.dir[i * 3 + 1], s.clusters.dir[i * 3 + 2]]
    const a = aimAt(dir, T_DEEP, this.yaw)
    this.tweenTo([a.yaw, a.pitch, DEEP_DOLLY], dur, now)
    this.highlight = i
    this.highlightTarget = 1
    this.pulseT0 = now + dur
    this.emitView()
  }

  /** A landing joined (or started) cluster i: its members brighten together and pulse once. */
  celebrate(i: number, now: number) {
    if (i < 0) return
    this.highlight = i
    this.highlightTarget = 1
    this.pulseT0 = now
    this.emitView()
  }

  private emitView() {
    this.viewListeners.forEach((f) => f())
  }

  /** Back to the resting view (after "Write another"). */
  rest(now: number) {
    this.highlightTarget = 0
    this.emitView()
    if (this.orb.phase === "landed") this.orb = { phase: "release", t0: now, target: this.orb.target }
    this.tweenTo([this.yaw, Math.max(-0.5, Math.min(0.5, this.pitch)), 1], 900, now)
  }

  // The flight ----------------------------------------------------------------------------------

  private holdPoint(): Pt {
    const p = this.camToScreen([T_LAND[0] * HOLD_R, T_LAND[1] * HOLD_R, T_LAND[2] * HOLD_R])
    return { x: p.x, y: p.y }
  }

  /** The words have collapsed into a point at `from`: the orb rises from there toward the sphere. */
  launch(from: Pt, now: number) {
    this.pending = null
    this.trail = []
    this.highlightTarget = 0
    if (this.reducedMotion) {
      this.orb = { phase: "none" }
      return
    }
    this.locked = true
    this.launchT0 = now
    this.aim = null
    this.yawVel = 0
    this.pitchVel = 0
    this.orb = { phase: "rise", t0: now, from }
  }

  /** The server answered: fly to the target and land. Resolves when the orb touches down. */
  land(target: FlightTarget, now: number): Promise<void> {
    return new Promise((done) => {
      if (this.reducedMotion || this.orb.phase === "none") {
        this.landNow(target, now)
        done()
        return
      }
      if (this.orb.phase === "rise") this.pending = { kind: "land", target, done }
      else this.startTravel(target, now, done)
    })
  }

  private landNow(target: FlightTarget, now: number) {
    if (!this.frozen) {
      const a = aimAt(target.dir, T_LAND, this.yaw)
      this.yaw = a.yaw
      this.pitch = a.pitch
      this.dolly = LAND_DOLLY
    }
    this.aim = null
    this.locked = false
    this.orb = { phase: "landed", t0: now, target, fade: true }
    this.touchDown(target, now)
    this.viewListeners.forEach((f) => f())
  }

  private startTravel(target: FlightTarget, now: number, done: () => void) {
    const dur = now - this.launchT0 > RISE_MS + 400 ? LATE_TRAVEL_MS : TRAVEL_MS
    let T: Vec3
    if (this.frozen) {
      // The still can't turn, so the orb flies to wherever the cluster already is.
      T = rotate(target.dir, this.yawEff, this.pitchEff)
    } else {
      const a = aimAt(target.dir, T_LAND, this.yaw)
      // The direction the cluster will actually face once turned (exact except near the poles).
      T = rotate(target.dir, a.yaw, a.pitch)
      this.aim = { t0: now, dur, from: [this.yaw, this.pitch, this.dolly], to: [a.yaw, a.pitch, LAND_DOLLY] }
    }
    this.orb = { phase: "travel", t0: now, dur, target, from: T_LAND, T, done }
  }

  private touchDown(target: FlightTarget, now: number) {
    if (target.kind === "cluster") this.celebrate(target.cluster, now)
  }

  /** Rejected: the orb flickers twice and dissolves where it is. */
  dissolve(now: number): Promise<void> {
    return new Promise((done) => {
      if (this.reducedMotion || this.orb.phase === "none") {
        this.orb = { phase: "none" }
        this.locked = false
        done()
        return
      }
      if (this.orb.phase === "rise") this.pending = { kind: "dissolve", done }
      else this.orb = { phase: "dissolve", t0: now, at: this.holdPoint(), done }
    })
  }

  /** Limited, error or timeout: the orb drifts back toward the box and fades, never the rejected dissolve. */
  recall(to: Pt, now: number): Promise<void> {
    return new Promise((done) => {
      if (this.reducedMotion || this.orb.phase === "none") {
        this.orb = { phase: "none" }
        this.locked = false
        done()
        return
      }
      if (this.orb.phase === "rise") this.pending = { kind: "recall", to, done }
      else this.orb = { phase: "recall", t0: now, from: this.holdPoint(), to, done }
    })
  }

  clearOrb() {
    this.orb = { phase: "none" }
    this.pending = null
    this.locked = false
    this.trail = []
  }

  /** Where the orb is on screen right now, or null. */
  orbView(now: number): OrbView | null {
    const o = this.orb
    const lamp = lights.lamplight
    const coreFor = (scale: number) => Math.max(2.4, 0.011 * scale)
    switch (o.phase) {
      case "none":
        return null
      case "rise": {
        const u = clamp01((now - o.t0) / RISE_MS)
        const e = easeInOutSine(u)
        const h = this.holdPoint()
        const c1 = { x: o.from.x, y: o.from.y - 0.5 * (o.from.y - h.y) }
        const c2 = { x: h.x - 0.25 * (h.x - o.from.x), y: h.y + 0.3 * (o.from.y - h.y) }
        const p = bezier(o.from, c1, c2, h, e)
        const base = coreFor(this.camToScreen([0, 0, HOLD_R * T_LAND[2]]).scale)
        return { ...p, core: base * (1.7 - 0.7 * e), alpha: 1, color: lamp, trail: true }
      }
      case "hold": {
        const h = this.holdPoint()
        const t = (now - o.t0) / 1000
        const base = coreFor(this.camToScreen([0, 0, HOLD_R * T_LAND[2]]).scale)
        return {
          x: h.x,
          y: h.y + Math.sin(t * Math.PI * 1.25) * 3,
          core: base * (1 + 0.08 * Math.sin(t * Math.PI * 1.25)),
          alpha: 0.85 + 0.15 * Math.sin(t * Math.PI * 1.25),
          color: lamp,
          trail: true,
        }
      }
      case "travel": {
        const u = clamp01((now - o.t0) / o.dur)
        const e = easeInOutCubic(u)
        const rho = HOLD_R + (o.target.r - HOLD_R) * e
        // Swing from the hold direction to the cluster's while sinking (they match unless the view is frozen).
        let d = norm([o.from[0] + (o.T[0] - o.from[0]) * e, o.from[1] + (o.T[1] - o.from[1]) * e, o.from[2] + (o.T[2] - o.from[2]) * e])
        if (Math.hypot(o.from[0] + o.T[0], o.from[1] + o.T[1], o.from[2] + o.T[2]) < 0.2) d = e < 0.5 ? o.from : o.T
        const p = this.camToScreen([d[0] * rho, d[1] * rho, d[2] * rho])
        const quiet = o.target.kind === "held"
        return { x: p.x, y: p.y, core: coreFor(p.scale), alpha: quiet ? 1 - 0.45 * e : 1, color: quiet ? lights.daylight : lamp, trail: true }
      }
      case "landed": {
        const t = o.target
        const p = this.toScreen([t.dir[0] * t.r, t.dir[1] * t.r, t.dir[2] * t.r])
        const ms = now - o.t0
        const fade = o.fade ? clamp01(ms / 300) : 1
        const quiet = t.kind === "held"
        // After touchdown your light takes its tier's colour, so depth and colour both show rarity
        // before the card does. It stays larger than any other light, and breathes while motion is on.
        const k = o.fade || this.reducedMotion ? 1 : easeOutCubic(clamp01(ms / 500))
        const breath = this.motionAllowed && !this.reducedMotion ? 0.1 * Math.sin((ms / 1000) * Math.PI * 0.5) : 0
        return {
          x: p.x,
          y: p.y,
          core: coreFor(p.scale) * (quiet ? 1 : 1.5) * (1 + breath),
          alpha: fade * (quiet ? 0.55 : 0.92 + breath * 0.8),
          color: quiet ? lights.daylight : mixHex(lamp, t.color, k),
          trail: false,
          mark: quiet ? 0 : k,
        }
      }
      case "release": {
        const t = o.target
        const p = this.toScreen([t.dir[0] * t.r, t.dir[1] * t.r, t.dir[2] * t.r])
        const a = 1 - clamp01((now - o.t0) / 600)
        const quiet = t.kind === "held"
        return {
          x: p.x,
          y: p.y,
          core: coreFor(p.scale) * (quiet ? 1 : 1.5),
          alpha: a * (quiet ? 0.55 : 0.92),
          color: quiet ? lights.daylight : t.color,
          trail: false,
          mark: quiet ? 0 : 1,
        }
      }
      case "dissolve": {
        const ms = now - o.t0
        const base = coreFor(this.camToScreen([0, 0, HOLD_R * T_LAND[2]]).scale)
        // Two flickers (0 to 500 ms), then the light thins out and spreads (500 to 1100 ms).
        if (ms < 500) {
          const f = Math.floor(ms / 125) % 2 === 1 ? 0.25 : 1
          return { ...o.at, core: base, alpha: f, color: lamp, trail: false }
        }
        const u = clamp01((ms - 500) / 600)
        return { ...o.at, core: base * (1 + 1.4 * easeOutCubic(u)), alpha: 1 - u, color: lamp, trail: false }
      }
      case "recall": {
        const u = clamp01((now - o.t0) / 500)
        const e = easeInOutSine(u)
        const p = bezier(o.from, { x: o.from.x, y: o.from.y + 40 }, { x: o.to.x, y: o.to.y - 80 }, o.to, e)
        const base = coreFor(this.camToScreen([0, 0, HOLD_R * T_LAND[2]]).scale)
        return { ...p, core: base, alpha: 1 - e, color: lamp, trail: true }
      }
    }
  }

  // The frame -----------------------------------------------------------------------------------

  frame(now: number) {
    const dtMs = this.lastNow ? Math.min(100, now - this.lastNow) : 16.7
    this.lastNow = now
    this.frameTimes[this.frameCount % this.frameTimes.length] = dtMs
    this.frameCount++
    const dt = dtMs / 1000
    const motion = this.motionAllowed
    if (motion) this.time += dt
    const before = this.yawEff + this.pitchEff * 7 + this.dolly * 13

    if (this.aim) {
      const u = clamp01((now - this.aim.t0) / this.aim.dur)
      const e = easeInOutCubic(u)
      const [fy, fp, fd] = this.aim.from
      const [ty, tp, td] = this.aim.to
      this.yaw = fy + (ty - fy) * e
      this.pitch = fp + (tp - fp) * e
      this.dolly = fd + (td - fd) * e
      if (u >= 1) this.aim = null
    } else if (!this.dragging) {
      if (Math.abs(this.yawVel) > 1e-4 || Math.abs(this.pitchVel) > 1e-4) {
        this.yaw += this.yawVel * dt
        this.pitch = Math.max(-PITCH_LIMIT, Math.min(PITCH_LIMIT, this.pitch + this.pitchVel * dt))
        const decay = Math.exp(-dt / 0.35)
        this.yawVel *= decay
        this.pitchVel *= decay
      } else if (motion && !this.frozen && !this.hoverHold && !this.locked && this.orb.phase !== "landed") {
        this.yaw += SPIN * dt
      }
    }

    const pk = motion ? 1 - Math.exp(-dt / 0.6) : 1
    // No parallax on the still: each change would mean redrawing every light on the CPU.
    const ptx = motion && !this.frozen ? this.parallax.tx : 0
    const pty = motion && !this.frozen ? this.parallax.ty : 0
    this.parallax.x += (ptx - this.parallax.x) * pk
    this.parallax.y += (pty - this.parallax.y) * pk

    const hk = this.reducedMotion ? 1 : 1 - Math.exp(-dt / 0.25)
    this.highlightAmt += (this.highlightTarget - this.highlightAmt) * hk
    if (this.highlightTarget === 0 && this.highlightAmt < 0.01) {
      this.highlightAmt = 0
      this.highlight = -1
    }

    this.stepOrb(now)

    const after = this.yawEff + this.pitchEff * 7 + this.dolly * 13
    if (after !== before) this.viewListeners.forEach((f) => f())
  }

  private stepOrb(now: number) {
    const o = this.orb
    if (o.phase === "rise" && now - o.t0 >= RISE_MS) {
      this.orb = { phase: "hold", t0: now }
      const p = this.pending
      this.pending = null
      if (p?.kind === "land") this.startTravel(p.target, now, p.done)
      else if (p?.kind === "dissolve") this.orb = { phase: "dissolve", t0: now, at: this.holdPoint(), done: p.done }
      else if (p?.kind === "recall") this.orb = { phase: "recall", t0: now, from: this.holdPoint(), to: p.to, done: p.done }
    } else if (o.phase === "travel" && now - o.t0 >= o.dur) {
      this.orb = { phase: "landed", t0: now, target: o.target, fade: false }
      this.locked = false
      this.touchDown(o.target, now)
      o.done()
    } else if (o.phase === "dissolve" && now - o.t0 >= 1100) {
      this.orb = { phase: "none" }
      this.locked = false
      o.done()
    } else if (o.phase === "recall" && now - o.t0 >= 500) {
      this.orb = { phase: "none" }
      this.locked = false
      o.done()
    } else if (o.phase === "release" && now - o.t0 >= 600) {
      this.orb = { phase: "none" }
    }

    const v = this.orbView(now)
    if (v && v.trail) {
      this.trail.push({ x: v.x, y: v.y, t: now })
    }
    while (this.trail.length && now - this.trail[0].t > 320) this.trail.shift()
  }

  /** 0..1 landing pulse for the shader. */
  pulse(now: number): number {
    if (this.pulseT0 < 0 || now < this.pulseT0) return 0
    const t = (now - this.pulseT0) / 1000
    if (t > 2) return 0
    return this.reducedMotion ? 0 : Math.exp(-t / 0.45) * (1 - Math.exp(-t / 0.05))
  }

  frameStats(): FrameStats {
    const n = Math.min(this.frameCount, this.frameTimes.length)
    if (n === 0) return { frames: 0, avgMs: 0, p95Ms: 0, worstMs: 0 }
    const xs = Array.from(this.frameTimes.slice(0, n)).sort((a, b) => a - b)
    const avg = xs.reduce((a, b) => a + b, 0) / n
    return {
      frames: this.frameCount,
      avgMs: Math.round(avg * 100) / 100,
      p95Ms: Math.round(xs[Math.min(n - 1, Math.floor(n * 0.95))] * 100) / 100,
      worstMs: Math.round(xs[n - 1] * 100) / 100,
    }
  }
}
