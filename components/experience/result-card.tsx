"use client"

import { Phone, MessageSquare, Share2 } from "lucide-react"
import { useEffect, useRef, useState, type ReactNode } from "react"

import type { Outcome } from "@/components/experience/types"
import { Badge } from "@/components/ui/badge"
import { Button, buttonVariants } from "@/components/ui/button"
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import { formatReset } from "@/lib/client/quota"
import {
  ERRORS,
  haveLine,
  HELD,
  LIMITED,
  othersLine,
  PREVIEW,
  REJECTED,
  RESULT,
  TIER_LINES,
} from "@/lib/copy"
import { tierLight } from "@/lib/design"
import { TIERS, tierIndex } from "@/lib/score"
import { MIN_LABEL_MEMBERS } from "@/lib/sphere/snapshot"

type Props = {
  outcome: Outcome
  /** Live member count of the landed cluster (the score stays frozen). */
  liveN: number
  onShare: () => void
  onAnother: () => void
  /** Move focus to the card's title when it replaces the box. */
  takeFocus: boolean
}

const link =
  "underline decoration-(--night-600) underline-offset-4 hover:decoration-current"

/** Hotline numbers never break at their hyphens ("800-656-" / "4673." on a phone). */
function keepNumbers(text: string) {
  return text.split(/(\d{3}-\d{3}-\d{4})/).map((part, i) =>
    i % 2 ? (
      <span key={i} className="whitespace-nowrap">
        {part}
      </span>
    ) : (
      part
    )
  )
}

/**
 * The card's text scrolls on short screens while its actions stay pinned below it, and the lower
 * edge fades while there's more to read, so a cut line never looks like the end of the card.
 */
function CardBody({ children }: { children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null)
  const [more, setMore] = useState(false)
  useEffect(() => {
    const el = ref.current
    if (!el) return
    // A few pixels of slack: a glyph box taller than its line counts as overflow.
    const check = () =>
      setMore(el.scrollTop + el.clientHeight < el.scrollHeight - 4)
    const ro = new ResizeObserver(check)
    ro.observe(el)
    for (const child of el.children) ro.observe(child)
    el.addEventListener("scroll", check, { passive: true })
    return () => {
      ro.disconnect()
      el.removeEventListener("scroll", check)
    }
  }, [])
  return (
    <div
      ref={ref}
      data-more={more ? "" : undefined}
      className="-mx-5 -my-1 flex min-h-0 scroll-fade flex-col gap-4 overflow-y-auto overscroll-contain px-5 py-1"
    >
      {children}
    </div>
  )
}

export function ResultCard({
  outcome,
  liveN,
  onShare,
  onAnother,
  takeFocus,
}: Props) {
  const titleRef = useRef<HTMLHeadingElement>(null)
  useEffect(() => {
    if (takeFocus) titleRef.current?.focus({ preventScroll: true })
  }, [takeFocus, outcome])

  const title = (text: string, className?: string) => (
    <CardTitle className={className}>
      <h2 ref={titleRef} tabIndex={-1} className="outline-none">
        {text}
      </h2>
    </CardTitle>
  )

  switch (outcome.kind) {
    case "accepted": {
      const b = outcome.body
      const label = b.cluster.labelState === "public" ? b.cluster.label : null
      const tier = b.tier ? TIERS[tierIndex(b.tier)] : null
      const labelNote =
        b.cluster.labelState === "too_small"
          ? RESULT.labelPending(MIN_LABEL_MEMBERS)
          : b.cluster.labelState === "private"
            ? RESULT.labelPrivate
            : b.cluster.labelState === "pending"
              ? RESULT.labelPending(MIN_LABEL_MEMBERS)
              : null
      return (
        <Card className="card-enter max-h-[min(30rem,55dvh)]">
          <CardBody>
            <CardHeader>
              {label ? (
                <>
                  {title(haveLine(Math.max(liveN, b.n), label))}
                  <CardDescription>
                    {RESULT.heardAs}: {b.heardAs}
                  </CardDescription>
                </>
              ) : (
                <>
                  <p className="text-sm text-muted-foreground">
                    {RESULT.heardAs}
                  </p>
                  {title(b.heardAs)}
                  {labelNote && <CardDescription>{labelNote}</CardDescription>}
                </>
              )}
            </CardHeader>
            <CardContent className="flex flex-col gap-3">
              {!label && (
                <p className="tabular text-[17px]">
                  {othersLine(Math.max(liveN, b.n))}
                </p>
              )}
              {b.score !== null && tier ? (
                <div className="flex items-center gap-4">
                  <p className="flex flex-col">
                    <span className="text-sm text-muted-foreground">
                      {RESULT.scoreLabel}
                    </span>
                    {/* Jost's font box is taller than this 1.0 line and Chrome counts the overhang as scrollable
                        overflow; the digits' ink sits inside the box, so clipping cuts nothing. */}
                    <span className="tabular overflow-clip text-[56px] leading-none font-extralight">
                      {b.score}
                    </span>
                  </p>
                  <div className="flex min-w-0 flex-col gap-1">
                    <p className="flex items-center gap-2 text-[17px]">
                      <span
                        aria-hidden
                        className="size-2.5 shrink-0 rounded-full"
                        style={{
                          backgroundColor: tierLight[tierIndex(tier.id)],
                        }}
                      />
                      {tier.name}
                    </p>
                    <p className="text-sm text-muted-foreground">
                      {TIER_LINES[tier.id]}
                    </p>
                  </div>
                </div>
              ) : (
                <div className="flex flex-col items-start gap-2">
                  <Badge variant="early">{RESULT.earlyLight}</Badge>
                  <p className="text-sm text-muted-foreground">
                    {RESULT.earlyLightLine(b.unlockN)}
                  </p>
                </div>
              )}
            </CardContent>
          </CardBody>
          <CardFooter className="shrink-0">
            <Button onClick={onShare}>
              <Share2 strokeWidth={1.5} />
              {RESULT.share}
            </Button>
            <Button
              variant="ghost"
              onClick={onAnother}
              disabled={b.remaining <= 0}
            >
              {RESULT.another}
            </Button>
            <p className="ml-auto text-sm text-muted-foreground">
              {RESULT.remaining(b.remaining)}
            </p>
          </CardFooter>
        </Card>
      )
    }
    case "held": {
      const extra = HELD.extra[outcome.body.category]
      return (
        <Card className="card-enter max-h-[calc(100dvh-7rem)]">
          <CardBody>
            <CardHeader>
              {title(HELD.title)}
              <CardDescription className="text-foreground">
                {HELD.body}
              </CardDescription>
            </CardHeader>
            <CardContent className="flex flex-col gap-3 text-[15px]">
              <p>{HELD.supportLead}</p>
              <p className="text-muted-foreground">{HELD.lifeline}</p>
              <div className="flex flex-wrap gap-2">
                <a
                  href="tel:988"
                  className={buttonVariants({ variant: "outline" })}
                >
                  <Phone strokeWidth={1.5} />
                  {HELD.call}
                </a>
                <a
                  href="sms:988"
                  className={buttonVariants({ variant: "outline" })}
                >
                  <MessageSquare strokeWidth={1.5} />
                  {HELD.text}
                </a>
              </div>
              {/* The emergency line comes first, so a short screen cuts the other lines, never this one. */}
              <ul className="flex flex-col gap-2 text-muted-foreground">
                <li>
                  <a className={link} href="tel:911">
                    {HELD.danger}
                  </a>
                </li>
                <li>
                  <a
                    className={link}
                    href="https://988lifeline.org/chat/"
                    target="_blank"
                    rel="noreferrer"
                  >
                    {HELD.lifelineChat}
                  </a>
                </li>
                {extra && (
                  <li>
                    <a className={link} href={extra.href}>
                      {keepNumbers(extra.text)}
                    </a>
                  </li>
                )}
                <li>
                  <a
                    className={link}
                    href="https://findahelpline.com"
                    target="_blank"
                    rel="noreferrer"
                  >
                    {HELD.elsewhere}
                  </a>
                </li>
              </ul>
            </CardContent>
          </CardBody>
          {/* No "N more today" here: a tally right after a disclosure reads as an invitation to go again. */}
          <CardFooter className="shrink-0">
            <Button variant="ghost" className="-ml-4" onClick={onAnother}>
              {HELD.close}
            </Button>
          </CardFooter>
        </Card>
      )
    }
    case "rejected":
      return (
        <Card className="card-enter">
          <CardHeader>
            {title(REJECTED.title)}
            <CardDescription className="text-foreground">
              {REJECTED[outcome.body.reason]}
            </CardDescription>
          </CardHeader>
        </Card>
      )
    case "limited":
      return (
        <Card className="card-enter">
          <CardHeader>
            {title(LIMITED.title)}
            <CardDescription className="text-foreground">
              {LIMITED.body}
            </CardDescription>
            <CardDescription>
              {LIMITED.resetsAt(formatReset(outcome.resetAt))}
            </CardDescription>
          </CardHeader>
        </Card>
      )
    case "error":
      return (
        <Card className="card-enter">
          <CardHeader>
            {title(outcome.title ?? ERRORS.title)}
            <CardDescription className="text-foreground">
              {outcome.message}
            </CardDescription>
          </CardHeader>
        </Card>
      )
    case "preview":
      return (
        <Card className="card-enter">
          <CardHeader>
            <Badge variant="outline">{PREVIEW.badge}</Badge>
            {title(PREVIEW.title)}
            <CardDescription className="text-foreground">
              {outcome.simulated ? PREVIEW.bodySimulated : PREVIEW.body}
            </CardDescription>
          </CardHeader>
          <CardFooter>
            <Button onClick={onAnother}>{PREVIEW.again}</Button>
          </CardFooter>
        </Card>
      )
  }
}
