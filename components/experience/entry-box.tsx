"use client"

// The glass box. No button: Enter sends (the PRD's flow), so the box carries an accessible name, a visible
// hint, enterkeyhint="send" for phone keyboards, and stays above the keyboard.
import {
  useEffect,
  useId,
  useImperativeHandle,
  useRef,
  useState,
  type Ref,
} from "react"
import { cn } from "cn"

import { BOX, PLACEHOLDERS } from "@/lib/copy"
import { countChars, MAX_CHARS } from "@/lib/text"

export type EntryBoxHandle = {
  focus: () => void
  /** The point the orb rises from: the middle of the box's top edge. */
  launchPoint: () => { x: number; y: number }
  /** Collapses the words toward the top of the box. Resolves when they are gone. */
  collapse: (text: string, reduced: boolean) => Promise<void>
  turnstileSlot: () => HTMLDivElement | null
}

type Props = {
  ref?: Ref<EntryBoxHandle>
  value: string
  onChange: (value: string) => void
  onSubmit: (value: string) => void
  busy: boolean
  error: string | null
  preview: boolean
  placeholder?: string
  /** The pause control also stops the cycling placeholder. */
  paused: boolean
  /** Replaces the how-to-send hint while sending can't work (the daily limit). */
  hintOverride?: string
}

const LINE = 28
const MAX_LINES = 3
const COUNT_FROM = MAX_CHARS - 40

export function EntryBox({
  ref,
  value,
  onChange,
  onSubmit,
  busy,
  error,
  preview,
  placeholder,
  paused,
  hintOverride,
}: Props) {
  const boxRef = useRef<HTMLDivElement>(null)
  const areaRef = useRef<HTMLTextAreaElement>(null)
  const ghostRef = useRef<HTMLDivElement>(null)
  const slotRef = useRef<HTMLDivElement>(null)
  const [ghost, setGhost] = useState<string | null>(null)
  const [touch, setTouch] = useState(false)
  const [cycle, setCycle] = useState(0)
  const [focused, setFocused] = useState(false)
  const [hovered, setHovered] = useState(false)
  const hintId = useId()
  const errorId = useId()
  const countId = useId()
  const chars = countChars(value)

  useEffect(() => {
    const mq = window.matchMedia("(pointer: coarse)")
    const apply = () => setTouch(mq.matches)
    apply()
    mq.addEventListener("change", apply)
    return () => mq.removeEventListener("change", apply)
  }, [])

  // Keep the box above an on-screen keyboard where the browser doesn't resize the page for it (iOS).
  useEffect(() => {
    const vv = window.visualViewport
    if (!vv) return
    const apply = () => {
      const inset = Math.max(0, window.innerHeight - vv.height - vv.offsetTop)
      document.documentElement.style.setProperty(
        "--kb-inset",
        `${Math.round(inset)}px`
      )
    }
    apply()
    vv.addEventListener("resize", apply)
    vv.addEventListener("scroll", apply)
    return () => {
      vv.removeEventListener("resize", apply)
      vv.removeEventListener("scroll", apply)
      document.documentElement.style.setProperty("--kb-inset", "0px")
    }
  }, [])

  // Example moments cycle in the empty box, and stop while it's focused, hovered, paused or filled.
  const cycling =
    !placeholder && !focused && !hovered && !paused && !value && !busy
  useEffect(() => {
    if (!cycling) return
    const t = window.setInterval(
      () => setCycle((c) => (c + 1) % PLACEHOLDERS.length),
      4200
    )
    return () => window.clearInterval(t)
  }, [cycling])

  // One line, growing to three.
  useEffect(() => {
    const el = areaRef.current
    if (!el) return
    el.style.height = "auto"
    el.style.height = `${Math.min(el.scrollHeight, LINE * MAX_LINES)}px`
  }, [value])

  useImperativeHandle(
    ref,
    () => ({
      focus: () => areaRef.current?.focus(),
      launchPoint: () => {
        const r = boxRef.current?.getBoundingClientRect()
        return r
          ? { x: r.left + r.width / 2, y: r.top + 6 }
          : { x: window.innerWidth / 2, y: window.innerHeight * 0.8 }
      },
      collapse: async (text, reduced) => {
        setGhost(text)
        await new Promise((r) => requestAnimationFrame(() => r(null)))
        const el = ghostRef.current
        if (el) {
          const frames = reduced
            ? [{ opacity: 1 }, { opacity: 0 }]
            : [
                { opacity: 1, transform: "scale(1)", filter: "blur(0px)" },
                {
                  opacity: 0,
                  transform: "translateY(-10px) scale(0.18)",
                  filter: "blur(6px)",
                },
              ]
          const anim = el.animate(frames, {
            duration: reduced ? 150 : 400,
            easing: "cubic-bezier(0.23, 1, 0.32, 1)",
            fill: "forwards",
          })
          await anim.finished.catch(() => undefined)
        }
        setGhost(null)
      },
      turnstileSlot: () => slotRef.current,
    }),
    []
  )

  const hint =
    hintOverride ??
    (preview
      ? touch
        ? BOX.hintPreviewTouch
        : BOX.hintPreview
      : touch
        ? BOX.hintTouch
        : BOX.hint)
  const shownPlaceholder =
    busy || ghost ? "" : (placeholder ?? PLACEHOLDERS[cycle])
  const describedBy = [
    error ? errorId : null,
    hintId,
    chars >= COUNT_FROM ? countId : null,
  ]
    .filter(Boolean)
    .join(" ")

  return (
    <div
      ref={boxRef}
      className={cn(
        "glass relative rounded-glass px-5 pt-4 pb-3 transition-[border-color] duration-200 ease-out",
        "has-[textarea:focus-visible]:outline-2 has-[textarea:focus-visible]:outline-offset-2 has-[textarea:focus-visible]:outline-ring",
        error && "border-destructive"
      )}
      onPointerEnter={() => setHovered(true)}
      onPointerLeave={() => setHovered(false)}
    >
      <label htmlFor={`${hintId}-entry`} className="sr-only">
        {BOX.label}
      </label>
      <div className="relative">
        <textarea
          ref={areaRef}
          id={`${hintId}-entry`}
          rows={1}
          value={value}
          readOnly={busy}
          aria-busy={busy || undefined}
          aria-invalid={error ? true : undefined}
          aria-describedby={describedBy}
          enterKeyHint="send"
          autoComplete="off"
          autoCorrect="on"
          spellCheck
          maxLength={MAX_CHARS * 2}
          placeholder={shownPlaceholder}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          onChange={(e) => onChange(e.target.value.replace(/[\r\n]+/g, " "))}
          onKeyDown={(e) => {
            if (e.key !== "Enter") return
            // An IME is still composing (Japanese, Chinese, Korean): Enter picks the candidate, not send.
            if (e.nativeEvent.isComposing || e.keyCode === 229) return
            e.preventDefault()
            if (!e.shiftKey && !busy) onSubmit(value)
          }}
          className={cn(
            "block max-h-[84px] min-h-7 w-full resize-none bg-transparent text-[19px] leading-7 font-normal text-foreground outline-none placeholder:text-muted-foreground"
          )}
        />
        {ghost && (
          <div
            ref={ghostRef}
            aria-hidden
            className="pointer-events-none absolute inset-0 origin-top overflow-hidden text-[19px] leading-7 font-normal break-words text-foreground"
          >
            {ghost}
          </div>
        )}
      </div>
      <div className="mt-2 flex items-baseline justify-between gap-3 text-sm text-muted-foreground">
        <p id={hintId}>{hint}</p>
        {chars >= COUNT_FROM && (
          <p
            id={countId}
            className={cn(
              "tabular shrink-0",
              chars > MAX_CHARS && "text-destructive"
            )}
          >
            {MAX_CHARS - chars}
          </p>
        )}
      </div>
      {error && (
        <p id={errorId} className="mt-1 text-sm text-destructive">
          {error}
        </p>
      )}
      <div ref={slotRef} className="empty:hidden" />
    </div>
  )
}
