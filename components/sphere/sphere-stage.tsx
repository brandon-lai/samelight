"use client"

// The sphere on the page: the still (always drawn first), the live scene faded in over it when the
// browser can run WebGL2, the orb layer, drag and hover and tap, the cluster label, and a keyboard
// focus target the size of the sphere.
/* eslint-disable react-hooks/immutability --
   The SphereController is an imperative object the frame loop reads every frame (motion, pause, hover
   hold). Effects and handlers set its fields directly instead of re-rendering at 60 fps; the React
   Compiler, which these rules prepare for, is not enabled. */
import dynamic from "next/dynamic"
import { Component, useCallback, useEffect, useId, useLayoutEffect, useRef, useState, type ReactNode } from "react"
import { cn } from "cn"

import type { SphereController } from "@/components/sphere/controller"
import { drawOrb } from "@/components/sphere/orb-layer"
import { drawStill } from "@/components/sphere/still"
import { Badge } from "@/components/ui/badge"
import { Tooltip, TooltipContent } from "@/components/ui/tooltip"
import { ANNOUNCE, RESULT, SIMULATED, SPHERE } from "@/lib/copy"
import { QUALITY } from "@/lib/sphere/points"
import { findCluster, MIN_LABEL_MEMBERS } from "@/lib/sphere/snapshot"

const SphereGL = dynamic(() => import("@/components/sphere/sphere-gl"), { ssr: false })

export type GLState = "checking" | "loading" | "ready" | "off"

class GLBoundary extends Component<{ onError: () => void; children: ReactNode }, { failed: boolean }> {
  state = { failed: false }
  static getDerivedStateFromError() {
    return { failed: true }
  }
  componentDidCatch(err: unknown) {
    console.warn("[sphere] live scene failed, showing the still", err)
    this.props.onError()
  }
  render() {
    return this.state.failed ? null : this.props.children
  }
}

function hasWebGL2(): boolean {
  try {
    const gl = document.createElement("canvas").getContext("webgl2")
    if (!gl) return false
    gl.getExtension("WEBGL_lose_context")?.loseContext()
    return true
  } catch {
    return false
  }
}

type Tip = { id: number; index: number; x: number; y: number; source: "hover" | "tap" | "key" }

const STEP = Math.PI / 12

type Props = {
  controller: SphereController
  simulated: boolean
  paused: boolean
  onAnnounce: (message: string) => void
  onGlState?: (state: GLState) => void
}

export function SphereStage({ controller, simulated, paused, onAnnounce, onGlState }: Props) {
  const rootRef = useRef<HTMLDivElement>(null)
  const stillRef = useRef<HTMLCanvasElement>(null)
  const orbRef = useRef<HTMLCanvasElement>(null)
  const [glState, setGlState] = useState<GLState>("checking")
  const [visible, setVisible] = useState(true)
  const [onscreen, setOnscreen] = useState(true)
  const [dragging, setDragging] = useState(false)
  const [ring, setRing] = useState({ cx: 0, cy: 0, r: 0 })
  const [tip, setTip] = useState<Tip | null>(null)
  const tipRef = useRef<Tip | null>(null)
  const down = useRef<{ x: number; y: number; t: number; id: number; moved: boolean; type: string } | null>(null)
  const hoverPoint = useRef<{ x: number; y: number } | null>(null)
  const hoverRaf = useRef(0)
  const keyTimer = useRef(0)
  const instructionsId = useId()
  const active = visible && onscreen
  const glStateRef = useRef(glState)
  // Event handlers and controller callbacks read the latest label and GL state through these refs.
  useLayoutEffect(() => {
    tipRef.current = tip
    glStateRef.current = glState
  }, [tip, glState])

  useEffect(() => onGlState?.(glState), [glState, onGlState])

  // Quality and size before the first paint, so the first still is drawn at the right framing.
  useLayoutEffect(() => {
    const coarse = window.matchMedia("(pointer: coarse)").matches
    const small = Math.min(window.innerWidth, window.innerHeight) < 600
    controller.setQuality(coarse || small ? QUALITY.mobile : QUALITY.desktop)
    const el = rootRef.current!
    const measure = () => {
      const r = el.getBoundingClientRect()
      controller.resize(r.width, r.height)
      const f = controller.framing
      setRing({ cx: f.cx, cy: f.cy, r: f.radiusPx })
    }
    measure()
    const ro = new ResizeObserver(measure)
    ro.observe(el)
    return () => ro.disconnect()
  }, [controller])

  useEffect(() => {
    // WebGL2 can only be probed in the browser, after hydration; the server render shows the still.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setGlState(hasWebGL2() ? "loading" : "off")
  }, [])

  useEffect(() => {
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)")
    const apply = () => {
      controller.reducedMotion = mq.matches
    }
    apply()
    mq.addEventListener("change", apply)
    return () => mq.removeEventListener("change", apply)
  }, [controller])

  useEffect(() => {
    controller.userPaused = paused
  }, [controller, paused])

  // Pause everything when the tab is hidden or the sphere is off screen.
  useEffect(() => {
    const onVis = () => setVisible(document.visibilityState === "visible")
    onVis()
    document.addEventListener("visibilitychange", onVis)
    const io = new IntersectionObserver(([e]) => setOnscreen(e.isIntersecting))
    io.observe(rootRef.current!)
    return () => {
      document.removeEventListener("visibilitychange", onVis)
      io.disconnect()
    }
  }, [])

  const onFrame = useCallback(
    (now: number) => {
      controller.frame(now)
      if (orbRef.current) drawOrb(orbRef.current, controller, now)
    },
    [controller]
  )

  // Until the live scene is up (or for good, without WebGL2): redraw the still when the view changes,
  // and run the frame loop ourselves for the orb.
  useEffect(() => {
    if (glState === "ready") return
    let raf = 0
    const schedule = () => {
      if (raf) return
      raf = requestAnimationFrame(() => {
        raf = 0
        if (stillRef.current) drawStill(stillRef.current, controller)
      })
    }
    schedule()
    const offView = controller.onView(schedule)
    const offSnap = controller.onSnapshot(schedule)
    return () => {
      offView()
      offSnap()
      cancelAnimationFrame(raf)
    }
  }, [controller, glState])

  useEffect(() => {
    if (glState === "ready" || !active) return
    let raf = 0
    const loop = () => {
      onFrame(performance.now())
      raf = requestAnimationFrame(loop)
    }
    raf = requestAnimationFrame(loop)
    return () => cancelAnimationFrame(raf)
  }, [glState, active, onFrame])

  // A handle for verification (frame times, point budget), read by the CDP probe.
  useEffect(() => {
    const w = window as unknown as { __sphere?: unknown }
    w.__sphere = {
      stats: () => controller.frameStats(),
      get gl() {
        return glStateRef.current
      },
      get points() {
        return controller.points?.count ?? 0
      },
      get clustersDrawn() {
        return controller.points?.clustersDrawn ?? 0
      },
      get clusters() {
        return controller.snapshot?.clusters.id.length ?? 0
      },
      get lod() {
        return controller.points?.lod ?? false
      },
      get memberCap() {
        return controller.points?.memberCap ?? 0
      },
      get quality() {
        return controller.quality.name
      },
      get view() {
        return { yaw: controller.yaw, pitch: controller.pitch, dolly: controller.dolly, orb: controller.orb.phase }
      },
      screenOf: (id: number) => {
        const s = controller.snapshot
        const i = s ? findCluster(s, id) : -1
        return i < 0 ? null : controller.toScreen(controller.clusterCentre(i))
      },
    }
  }, [controller])
  const onReady = useCallback(() => {
    controller.frozen = false
    setGlState("ready")
  }, [controller])
  const onLost = useCallback(() => {
    controller.frozen = true
    setGlState("off")
  }, [controller])

  // Labels ---------------------------------------------------------------------------------------

  const showTip = useCallback(
    (index: number, x: number, y: number, source: Tip["source"]) => {
      const s = controller.snapshot
      if (!s) return
      controller.hoverHold = true
      setTip({ id: s.clusters.id[index], index, x, y, source })
    },
    [controller]
  )
  const closeTip = useCallback(() => {
    controller.hoverHold = false
    setTip(null)
  }, [controller])

  // Keep the label on its cluster as the view moves, and re-find it when the snapshot is replaced.
  useEffect(() => {
    const follow = () => {
      const t = tipRef.current
      const s = controller.snapshot
      if (!t || !s) return
      const index = s.clusters.id[t.index] === t.id ? t.index : findCluster(s, t.id)
      if (index < 0) {
        closeTip()
        return
      }
      const p = controller.toScreen(controller.clusterCentre(index))
      if (index !== t.index || Math.abs(p.x - t.x) > 0.5 || Math.abs(p.y - t.y) > 0.5) {
        setTip({ ...t, index, x: p.x, y: p.y })
      }
    }
    const offView = controller.onView(follow)
    const offSnap = controller.onSnapshot(follow)
    return () => {
      offView()
      offSnap()
    }
  }, [controller, closeTip])

  const labelOf = (index: number): { text: string; named: boolean } => {
    const s = controller.snapshot!
    const label = s.clusters.label[index]
    if (label) return { text: label, named: true }
    return {
      text: s.clusters.n[index] < MIN_LABEL_MEMBERS ? SPHERE.labelUnder(MIN_LABEL_MEMBERS) : RESULT.labelPrivate,
      named: false,
    }
  }

  // Pointer --------------------------------------------------------------------------------------

  const hoverAt = useCallback(() => {
    const p = hoverPoint.current
    if (!p || controller.dragging || controller.locked) return
    const t = tipRef.current
    if (t && t.source !== "hover") return
    const hit = controller.pick(p.x, p.y)
    if (hit) {
      if (!t || t.index !== hit.index) showTip(hit.index, hit.x, hit.y, "hover")
    } else if (t) closeTip()
  }, [controller, showTip, closeTip])

  const onPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return
    const now = performance.now()
    down.current = { x: e.clientX, y: e.clientY, t: now, id: e.pointerId, moved: false, type: e.pointerType }
    try {
      e.currentTarget.setPointerCapture(e.pointerId)
    } catch {
      // Capture fails on a pointer that is no longer down; the drag still works without it.
    }
    controller.beginDrag(e.clientX, e.clientY, now)
  }

  const onPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerType === "mouse") {
      controller.pointer((e.clientX / controller.width) * 2 - 1, (e.clientY / controller.height) * 2 - 1)
    }
    const d = down.current
    if (d && d.id === e.pointerId) {
      if (!d.moved && Math.hypot(e.clientX - d.x, e.clientY - d.y) > 6) {
        d.moved = true
        if (controller.dragging) {
          setDragging(true)
          closeTip()
        }
      }
      controller.drag(e.clientX, e.clientY, performance.now())
      return
    }
    if (e.pointerType !== "mouse") return
    hoverPoint.current = { x: e.clientX, y: e.clientY }
    if (!hoverRaf.current) {
      hoverRaf.current = requestAnimationFrame(() => {
        hoverRaf.current = 0
        hoverAt()
      })
    }
  }

  const onPointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    const d = down.current
    down.current = null
    controller.endDrag(performance.now())
    setDragging(false)
    if (!d || d.id !== e.pointerId || d.moved || performance.now() - d.t > 500 || controller.locked) return
    // A tap or click names the cluster under it (touch has no hover); anywhere else clears the label.
    const hit = controller.pick(e.clientX, e.clientY, d.type === "mouse" ? 24 : 32)
    if (hit) showTip(hit.index, hit.x, hit.y, "tap")
    else closeTip()
  }

  const onPointerLeave = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerType === "mouse") controller.pointer(0, 0)
    hoverPoint.current = null
    if (tipRef.current?.source === "hover") closeTip()
  }

  // Keyboard -------------------------------------------------------------------------------------

  const onKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    let dYaw = 0
    let dPitch = 0
    switch (e.key) {
      case "ArrowLeft":
        dYaw = -STEP
        break
      case "ArrowRight":
        dYaw = STEP
        break
      case "ArrowUp":
        dPitch = -STEP
        break
      case "ArrowDown":
        dPitch = STEP
        break
      case "Escape":
        if (tipRef.current) {
          e.preventDefault()
          closeTip()
        }
        return
      default:
        return
    }
    e.preventDefault()
    if (tipRef.current) closeTip()
    controller.nudge(dYaw, dPitch, performance.now())
    window.clearTimeout(keyTimer.current)
    keyTimer.current = window.setTimeout(
      () => {
        const i = controller.frontCluster()
        const s = controller.snapshot
        if (i < 0 || !s) return
        const p = controller.toScreen(controller.clusterCentre(i))
        showTip(i, p.x, p.y, "key")
        onAnnounce(ANNOUNCE.front(labelOf(i).text, SPHERE.people(s.clusters.n[i])))
      },
      controller.reducedMotion || controller.frozen ? 0 : 340
    )
  }

  const tipLabel = tip && controller.snapshot ? labelOf(tip.index) : null
  const tipN = tip && controller.snapshot ? controller.snapshot.clusters.n[tip.index] : 0
  const anchor = tip
    ? { getBoundingClientRect: () => DOMRect.fromRect({ x: tip.x, y: tip.y, width: 0, height: 0 }) }
    : undefined
  const ringR = ring.r * 1.04

  return (
    <div
      ref={rootRef}
      data-stage=""
      className={cn(
        "fixed inset-0 touch-pinch-zoom select-none",
        glState === "ready" && (dragging ? "cursor-grabbing" : "cursor-grab")
      )}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerUp}
      onPointerLeave={onPointerLeave}
    >
      <canvas ref={stillRef} aria-hidden className="absolute inset-0 size-full" />
      {(glState === "loading" || glState === "ready") && (
        <div
          aria-hidden
          className={cn(
            "absolute inset-0 transition-opacity duration-300 ease-out",
            glState === "ready" ? "opacity-100" : "opacity-0"
          )}
        >
          <GLBoundary onError={onLost}>
            <SphereGL controller={controller} active={active} onFrame={onFrame} onReady={onReady} onLost={onLost} />
          </GLBoundary>
        </div>
      )}
      <canvas ref={orbRef} aria-hidden className="pointer-events-none absolute inset-0 size-full mix-blend-plus-lighter" />
      <div
        tabIndex={0}
        role="application"
        aria-roledescription="sphere"
        aria-label={simulated ? `${SPHERE.name}, ${SIMULATED.sphere.toLowerCase()}` : SPHERE.name}
        aria-describedby={instructionsId}
        onKeyDown={onKeyDown}
        onBlur={() => {
          if (tipRef.current?.source === "key") closeTip()
        }}
        className="pointer-events-none absolute rounded-full outline-none focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-4 focus-visible:outline-ring"
        style={{ left: ring.cx - ringR, top: ring.cy - ringR, width: 2 * ringR, height: 2 * ringR }}
      />
      <p id={instructionsId} className="sr-only">
        {glState === "off" ? `${SPHERE.noWebgl} ${SPHERE.instructionsKeys}` : SPHERE.instructions}
      </p>
      <Tooltip
        open={!!tip}
        onOpenChange={(open) => {
          if (!open) closeTip()
        }}
      >
        <TooltipContent anchor={anchor} side="top" sideOffset={14} className="pointer-events-none">
          {tipLabel && (
            <>
              <p className={cn("text-[15px] leading-snug text-balance", !tipLabel.named && "text-muted-foreground")}>
                {tipLabel.text}
              </p>
              <p className="mt-1 flex items-center gap-2 text-sm text-muted-foreground tabular">
                {SPHERE.people(tipN)}
                {simulated && <Badge variant="outline">{SIMULATED.badge}</Badge>}
              </p>
            </>
          )}
        </TooltipContent>
      </Tooltip>
    </div>
  )
}
