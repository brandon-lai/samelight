"use client"

// The whole loop on one screen: type, Enter, the words collapse into an orb that rises and holds while the
// server moderates, canonicalizes, embeds and matches, then flies to its cluster and lands at a depth that
// shows how rare it is. The card follows the landing, never the other way round.
import { useCallback, useEffect, useRef, useState } from "react"

import { DeepLinkPanel } from "@/components/experience/deep-link-panel"
import {
  EntryBox,
  type EntryBoxHandle,
} from "@/components/experience/entry-box"
import { ResultCard } from "@/components/experience/result-card"
import { ShareDialog } from "@/components/experience/share-dialog"
import { SiteHeader } from "@/components/experience/site-header"
import type { DeepLink, Outcome } from "@/components/experience/types"
import {
  SphereController,
  type FlightTarget,
} from "@/components/sphere/controller"
import { SphereStage, type GLState } from "@/components/sphere/sphere-stage"
import { formatReset, quotaSpent, writeQuota } from "@/lib/client/quota"
import { turnstileToken, TURNSTILE_SITE_KEY } from "@/lib/client/turnstile"
import {
  ANNOUNCE,
  BOX,
  ERRORS,
  LIMITED,
  othersLine,
  REJECTED,
  SPHERE,
} from "@/lib/copy"
import { lights, tierLight } from "@/lib/design"
import { hash32 } from "@/lib/prng"
import { tierFor, TIERS, tierIndex, uniquenessScore } from "@/lib/score"
import type { AcceptedBody, SubmitBody } from "@/lib/server/pipeline"
import { clusterDirection, radiusFor } from "@/lib/sphere/layout"
import {
  findCluster,
  sphereState,
  type Snapshot,
  type SphereState,
} from "@/lib/sphere/snapshot"
import { THEMES } from "@/lib/sphere/themes"
import { clientCheck, MAX_CHARS, MIN_CHARS, normalizeEntry } from "@/lib/text"

type Reply =
  | {
      kind: "response"
      status: number
      body: SubmitBody | null
      server: number | null
    }
  | { kind: "network" }
  | { kind: "timeout" }

// Longer than the server's 25 s pipeline cap (PIPELINE_TIMEOUT_MS), so the client never gives up on an entry
// the server is still saving: the server answers first, with a 503 if its models ran out of time.
const TIMEOUT_MS = 27_000
/** The card waits this long after touchdown, so the landing reads first. */
const CARD_DELAY_MS = 300

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))

function fieldMessage(reason: string | undefined): string {
  switch (reason) {
    case "too_short":
      return BOX.tooShort(MIN_CHARS)
    case "too_long":
      return BOX.tooLong(MAX_CHARS)
    case "link":
      return BOX.link
    case "noise":
      return BOX.noise
    case "blocked":
      return BOX.blocked
    default:
      return ERRORS.unavailable
  }
}

async function send(text: string, slot: HTMLElement | null): Promise<Reply> {
  const signal = AbortSignal.timeout(TIMEOUT_MS)
  try {
    const turnstile =
      TURNSTILE_SITE_KEY && slot ? await turnstileToken(slot) : null
    const res = await fetch("/experience", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ text, turnstileToken: turnstile ?? undefined }),
      credentials: "same-origin",
      signal,
    })
    const body = (await res.json().catch(() => null)) as SubmitBody | null
    const total = /(?:^|,\s*)total;dur=(\d+)/.exec(
      res.headers.get("server-timing") ?? ""
    )
    return {
      kind: "response",
      status: res.status,
      body,
      server: total ? Number(total[1]) : null,
    }
  } catch {
    return signal.aborted ? { kind: "timeout" } : { kind: "network" }
  }
}

/** Preview mode: nothing is matched, so the light lands near the theme its words suggest, at mid depth. */
function previewTarget(words: string): FlightTarget {
  const lower = words.toLowerCase()
  let theme = THEMES.findIndex((t) => t.keywords.some((k) => lower.includes(k)))
  if (theme < 0) theme = hash32(lower) % THEMES.length
  // Lamplight, the colour of your words in flight: a preview has no tier to show.
  return {
    kind: "preview",
    dir: clusterDirection(theme, null, `preview:${lower}`),
    r: 0.6,
    cluster: -1,
    color: lights.lamplight,
  }
}

function record(t0: number, outcome: string, server: number | null) {
  const w = window as unknown as {
    __flights?: { ms: number; outcome: string; server: number | null }[]
  }
  ;(w.__flights ??= []).push({
    ms: Math.round(performance.now() - t0),
    outcome,
    server,
  })
}

type Props = {
  deepLink?: DeepLink
  /** What the server expects the snapshot to say, so the box and header are right before it loads. */
  initialState: SphereState
}

export function Experience({ deepLink, initialState }: Props) {
  const [controller] = useState(() => new SphereController())
  const [snap, setSnap] = useState<Snapshot | null>(null)
  const [snapFailed, setSnapFailed] = useState<"network" | "server" | null>(
    null
  )
  const [, setVersion] = useState(0)
  const [paused, setPaused] = useState(false)
  const [glState, setGlState] = useState<GLState>("checking")
  const [text, setText] = useState("")
  const [fieldError, setFieldError] = useState<string | null>(null)
  const [phase, setPhase] = useState<"idle" | "sending" | "result">("idle")
  const [outcome, setOutcome] = useState<Outcome | null>(null)
  const [words, setWords] = useState<string | null>(null)
  const [shareOpen, setShareOpen] = useState(false)
  const [announcement, setAnnouncement] = useState({ id: 0, text: "" })
  const [deepOpen, setDeepOpen] = useState(!!deepLink)
  const box = useRef<EntryBoxHandle>(null)
  const landings = useRef<{ c: AcceptedBody["cluster"]; N: number }[]>([])
  const deepDone = useRef(false)

  const announce = useCallback(
    (t: string) => setAnnouncement((a) => ({ id: a.id + 1, text: t })),
    []
  )

  useEffect(
    () => controller.onSnapshot(() => setVersion((v) => v + 1)),
    [controller]
  )

  // Reduced motion starts the page paused; the pause control is the person's to change.
  useEffect(() => {
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)")
    const apply = () => setPaused(mq.matches)
    apply()
    mq.addEventListener("change", apply)
    return () => mq.removeEventListener("change", apply)
  }, [])

  // The sphere comes from one cached JSON file. While entries are open it refreshes every minute the tab is
  // visible; otherwise nothing can change it.
  useEffect(() => {
    let stopped = false
    let timer = 0
    const load = async (): Promise<Snapshot | null> => {
      let res: Response
      try {
        res = await fetch("/sphere.json")
      } catch {
        if (!stopped) setSnapFailed("network")
        return null
      }
      try {
        if (!res.ok) throw new Error(String(res.status))
        const s = (await res.json()) as Snapshot
        if (stopped) return null
        setSnap(s)
        setSnapFailed(null)
        controller.setSnapshot(s)
        // A cached snapshot can be older than this visitor's own landings; keep them on the sphere.
        for (const l of landings.current) controller.applyLanding(l.c, l.N)
        return s
      } catch {
        // The server answered but couldn't draw the sphere (its database is down or paused).
        if (!stopped) setSnapFailed("server")
        return null
      }
    }
    void load().then((s) => {
      if (stopped || !s || !s.accepting) return
      timer = window.setInterval(() => {
        if (document.visibilityState === "visible") void load()
      }, 60_000)
    })
    return () => {
      stopped = true
      window.clearInterval(timer)
    }
  }, [controller])

  // A share link opens zoomed to its cluster, once the sphere is drawn (live or still).
  useEffect(() => {
    if (!deepLink || deepDone.current || !snap || !controller.snapshot) return
    if (glState === "checking" || glState === "loading") return
    deepDone.current = true
    let i = findCluster(controller.snapshot, deepLink.clusterId)
    if (i < 0) {
      i = controller.applyLanding(
        {
          id: deepLink.clusterId,
          dir: deepLink.dir,
          n: deepLink.n,
          theme: deepLink.theme,
          label: deepLink.label,
        },
        deepLink.N
      )
    }
    controller.focusCluster(i, performance.now())
    if (window.matchMedia("(pointer: fine)").matches) box.current?.focus()
  }, [deepLink, snap, glState, controller])

  const liveN = (clusterId: number) => {
    const s = controller.snapshot
    const i = s ? findCluster(s, clusterId) : -1
    return s && i >= 0 ? s.clusters.n[i] : 0
  }

  const submit = useCallback(
    async (raw: string) => {
      if (phase === "sending") return
      const entry = normalizeEntry(raw)
      const check = clientCheck(entry)
      if (!check.ok) {
        const msg = fieldMessage(check.reason)
        setFieldError(msg)
        announce(msg)
        return
      }
      if (!snap || !controller.snapshot) {
        setFieldError(BOX.loading)
        announce(BOX.loading)
        return
      }
      setFieldError(null)
      // Entries not open (the simulation, or a database with no models yet): a local preview that never
      // sends the words anywhere.
      const preview = !snap.accepting
      if (!preview) {
        const spent = quotaSpent()
        if (spent) {
          setOutcome({ kind: "limited", resetAt: spent.resetAt })
          announce(ANNOUNCE.limited(formatReset(spent.resetAt)))
          return
        }
      }

      const t0 = performance.now()
      setPhase("sending")
      setOutcome(null)
      setDeepOpen(false)
      setShareOpen(false)
      setText("")
      announce(ANNOUNCE.sending)
      // The request starts now and runs under the collapse and the rise. Preview mode never sends anything.
      const request = preview
        ? null
        : send(entry, box.current?.turnstileSlot() ?? null)
      await box.current?.collapse(entry, controller.reducedMotion)
      const from = box.current?.launchPoint() ?? {
        x: window.innerWidth / 2,
        y: window.innerHeight * 0.8,
      }
      controller.launch(from, performance.now())

      const backToBox = (o: Outcome, message: string) => {
        setText(entry)
        setPhase("idle")
        setOutcome(o)
        announce(message)
        requestAnimationFrame(() => box.current?.focus())
      }

      if (!request) {
        await controller.land(previewTarget(entry), performance.now())
        record(t0, "preview", null)
        await sleep(CARD_DELAY_MS)
        setOutcome({ kind: "preview", simulated: snap.mode === "simulated" })
        setPhase("result")
        announce(ANNOUNCE.preview)
        return
      }

      const reply = await request
      if (reply.kind !== "response") {
        const message =
          reply.kind === "timeout" ? ERRORS.timeout : ERRORS.network
        await controller.recall(from, performance.now())
        backToBox({ kind: "error", message }, message)
        return
      }
      const { status, body } = reply
      if (
        body &&
        "remaining" in body &&
        typeof body.remaining === "number" &&
        body.resetAt
      ) {
        writeQuota({ remaining: body.remaining, resetAt: body.resetAt })
      }
      if (!body || "error" in body) {
        await controller.recall(from, performance.now())
        if (status === 429 && body?.resetAt) {
          backToBox(
            { kind: "limited", resetAt: body.resetAt },
            ANNOUNCE.limited(formatReset(body.resetAt))
          )
        } else if (status === 400 && body?.error === "invalid") {
          const msg = fieldMessage(body.reason)
          setFieldError(msg)
          setText(entry)
          setPhase("idle")
          announce(msg)
          requestAnimationFrame(() => box.current?.focus())
        } else if (
          body?.error === "models_unavailable" ||
          body?.error === "no_database"
        ) {
          // Entries closed or paused since the snapshot said they were open: say so, never fake a landing.
          backToBox(
            {
              kind: "error",
              title: ERRORS.pausedTitle,
              message: ERRORS.paused,
            },
            `${ERRORS.pausedTitle}. ${ERRORS.paused}`
          )
        } else {
          const message =
            body?.error === "bot_check" ? ERRORS.botCheck : ERRORS.unavailable
          backToBox({ kind: "error", message }, message)
        }
        return
      }

      if (body.outcome === "rejected") {
        await controller.dissolve(performance.now())
        record(t0, "rejected", reply.server)
        backToBox(
          { kind: "rejected", body },
          ANNOUNCE.rejected(REJECTED[body.reason])
        )
        return
      }

      if (body.outcome === "held") {
        await controller.land(
          {
            kind: "held",
            dir: body.dir,
            r: 1,
            cluster: -1,
            color: lights.daylight,
          },
          performance.now()
        )
        record(t0, "held", reply.server)
        await sleep(CARD_DELAY_MS)
        setOutcome({ kind: "held", body })
        setPhase("result")
        announce(ANNOUNCE.held)
        return
      }

      const c = body.cluster
      const s = controller.snapshot!
      const N = Math.max(s.total, body.N)
      const colour =
        tierLight[
          tierIndex(
            tierFor(uniquenessScore(Math.max(1, c.n), Math.max(1, N))).id
          )
        ]
      await controller.land(
        {
          kind: "cluster",
          dir: c.dir,
          r: radiusFor(c.n, N),
          cluster: findCluster(s, c.id),
          color: colour,
        },
        performance.now()
      )
      record(t0, "accepted", reply.server)
      landings.current.push({ c, N: body.N })
      const i = controller.applyLanding(c, body.N)
      controller.celebrate(i, performance.now())
      setWords(entry)
      await sleep(CARD_DELAY_MS)
      setOutcome({ kind: "accepted", body })
      setPhase("result")
      const label =
        c.labelState === "public" && c.label ? c.label : body.heardAs
      const others = othersLine(body.n)
      announce(
        body.score !== null && body.tier
          ? ANNOUNCE.landedScore(
              label,
              others,
              body.score,
              TIERS[tierIndex(body.tier)].name
            )
          : ANNOUNCE.landedEarly(label, others)
      )
    },
    [phase, snap, controller, announce]
  )

  const another = () => {
    controller.rest(performance.now())
    setOutcome(null)
    setPhase("idle")
    setShareOpen(false)
    requestAnimationFrame(() => box.current?.focus())
  }

  const state = snap ? sphereState(snap) : initialState
  const replacesBox =
    phase === "result" &&
    !!outcome &&
    ["accepted", "held", "preview"].includes(outcome.kind)
  const accepted = outcome?.kind === "accepted" ? outcome.body : null
  const sphereNote = snapFailed
    ? snapFailed === "network"
      ? SPHERE.loadFailed
      : SPHERE.unavailable
    : glState === "off"
      ? SPHERE.noWebgl
      : null

  return (
    <>
      <SphereStage
        controller={controller}
        simulated={state === "simulated"}
        paused={paused}
        onAnnounce={announce}
        onGlState={setGlState}
      />
      <SiteHeader
        total={snap ? (controller.snapshot?.total ?? snap.total) : null}
        state={state}
        paused={paused}
        onPausedChange={setPaused}
        note={sphereNote}
      />
      <main className="pb-keyboard pointer-events-none fixed inset-x-0 bottom-0 z-10 flex justify-center px-3 sm:px-6">
        <div className="pointer-events-auto flex w-full max-w-xl flex-col gap-3 pb-4 sm:pb-6">
          {sphereNote && (
            <p className="px-1 text-sm text-muted-foreground md:hidden">
              {sphereNote}
            </p>
          )}
          {deepLink && deepOpen && phase === "idle" && !outcome && (
            <DeepLinkPanel link={deepLink} liveN={liveN(deepLink.clusterId)} />
          )}
          {outcome && (
            <ResultCard
              outcome={outcome}
              liveN={accepted ? liveN(accepted.cluster.id) : 0}
              onShare={() => setShareOpen(true)}
              onAnother={another}
              takeFocus={replacesBox}
            />
          )}
          {!replacesBox && (
            <EntryBox
              ref={box}
              value={text}
              onChange={(v) => {
                setText(v)
                if (fieldError) setFieldError(null)
                if (outcome && outcome.kind !== "limited" && phase === "idle")
                  setOutcome(null)
              }}
              onSubmit={submit}
              busy={phase === "sending"}
              error={fieldError}
              preview={state !== "open"}
              placeholder={
                deepLink && deepOpen ? BOX.deepLinkPlaceholder : undefined
              }
              paused={paused}
              hintOverride={
                outcome?.kind === "limited"
                  ? LIMITED.hint(formatReset(outcome.resetAt))
                  : undefined
              }
            />
          )}
        </div>
      </main>
      {accepted && (
        <ShareDialog
          open={shareOpen}
          onOpenChange={setShareOpen}
          shareId={accepted.shareId}
          card={{
            label:
              accepted.cluster.labelState === "public"
                ? accepted.cluster.label
                : null,
            n: Math.max(accepted.n, liveN(accepted.cluster.id)),
            N: accepted.N,
            score: accepted.score,
            tier: accepted.tier,
            earlyLight: accepted.earlyLight,
          }}
          words={words}
        />
      )}
      <div role="status" className="sr-only">
        <span key={announcement.id}>{announcement.text}</span>
      </div>
    </>
  )
}
