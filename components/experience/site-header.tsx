"use client"

import { Pause, Play } from "lucide-react"
import Link from "next/link"

import { Badge } from "@/components/ui/badge"
import { buttonVariants } from "@/components/ui/button"
import { Toggle } from "@/components/ui/toggle"
import { countLine, HEADER, PREVIEW, SIMULATED, SITE, SPHERE } from "@/lib/copy"
import type { SphereState } from "@/lib/sphere/snapshot"

type Props = {
  total: number | null
  state: SphereState
  paused: boolean
  onPausedChange: (paused: boolean) => void
  /** A plain-language note about how the sphere is being shown (a still, or a failed load). */
  note?: string | null
}

export function SiteHeader({
  total,
  state,
  paused,
  onPausedChange,
  note,
}: Props) {
  return (
    <header className="pt-safe pointer-events-none fixed inset-x-0 top-0 z-20 flex items-start justify-between gap-4 px-4 sm:px-6">
      <div className="pointer-events-auto flex min-w-0 flex-col gap-1 pt-2">
        <h1 className="text-[22px] leading-none font-[350]">{SITE.name}</h1>
        <p className="tabular flex min-h-7 flex-wrap items-center gap-2 text-sm text-muted-foreground">
          {total !== null && countLine(total, state)}
          {state === "simulated" && (
            <Badge variant="outline">{SIMULATED.badge}</Badge>
          )}
          {state === "preview" && (
            <Badge variant="outline">{PREVIEW.badge}</Badge>
          )}
        </p>
        {/* Below md the note sits above the box instead (Experience), where it can't cover the sphere. */}
        {note && (
          <p className="hidden max-w-[34ch] text-sm text-muted-foreground md:block">
            {note}
          </p>
        )}
      </div>
      <nav
        aria-label="Site"
        className="pointer-events-auto flex items-center gap-1"
      >
        <Link href="/about" className={buttonVariants({ variant: "ghost" })}>
          {HEADER.about}
        </Link>
        <Toggle
          aria-label={SPHERE.pause}
          pressed={paused}
          onPressedChange={onPausedChange}
          className="size-11"
        >
          {paused ? <Play strokeWidth={1.5} /> : <Pause strokeWidth={1.5} />}
        </Toggle>
      </nav>
    </header>
  )
}
