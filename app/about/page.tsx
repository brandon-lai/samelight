import type { Metadata } from "next"
import Link from "next/link"

import { buttonVariants } from "@/components/ui/button"
import { ABOUT, HEADER, SITE } from "@/lib/copy"
import { currentState } from "@/lib/server/snapshot"

export const metadata: Metadata = {
  title: "About",
  description: ABOUT.description,
}

export default function AboutPage() {
  const state = currentState()
  const turnstile = !!process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY
  return (
    <div className="pt-safe min-h-dvh px-5 pb-16 sm:px-8">
      {/* 17px here too, so 62ch measures the same width as the main column below. */}
      <header className="mx-auto flex max-w-[62ch] items-center justify-between pt-2 text-[17px]">
        <Link
          href="/"
          aria-label={HEADER.home}
          className={buttonVariants({
            variant: "ghost",
            className: "-ml-4 text-[22px] font-[350]",
          })}
        >
          {SITE.name}
        </Link>
      </header>
      <main className="mx-auto mt-10 flex max-w-[62ch] flex-col gap-10 text-[17px] leading-relaxed">
        <div className="flex flex-col gap-4">
          <h1 className="text-[40px] leading-tight font-extralight text-balance">
            {ABOUT.title}
          </h1>
          {state !== "open" && (
            <p className="glass rounded-glass px-5 py-4 text-foreground">
              {ABOUT.preview[state]}
            </p>
          )}
          <p className="text-pretty">{ABOUT.intro}</p>
        </div>
        {ABOUT.sections.map((s) => (
          <section
            key={s.title}
            className="flex flex-col gap-3"
            aria-labelledby={slug(s.title)}
          >
            <h2
              id={slug(s.title)}
              className="text-[22px] leading-snug font-normal"
            >
              {s.title}
            </h2>
            {s.body.map((p) => (
              <p key={p} className="text-pretty text-muted-foreground">
                {p}
              </p>
            ))}
            {"tiers" in s && (
              <table className="tabular mt-2 w-full border-collapse text-left text-[15px]">
                <caption className="sr-only">Score tiers</caption>
                <thead>
                  <tr className="border-b border-border text-muted-foreground">
                    <th scope="col" className="py-2 pr-4 font-normal">
                      Tier
                    </th>
                    <th scope="col" className="py-2 pr-4 font-normal">
                      Score
                    </th>
                    <th scope="col" className="py-2 font-normal">
                      Feels like
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {s.tiers.map(([name, range, feels]) => (
                    <tr key={name} className="border-b border-border/60">
                      <th scope="row" className="py-2 pr-4 font-normal">
                        {name}
                      </th>
                      <td className="py-2 pr-4 whitespace-nowrap">{range}</td>
                      <td className="py-2 text-muted-foreground">{feels}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
            {s.title === "What is kept, and for how long" && turnstile && (
              <p className="text-muted-foreground">{ABOUT.turnstile}</p>
            )}
          </section>
        ))}
        <section className="flex flex-col gap-3" aria-labelledby="contact">
          <h2 id="contact" className="text-[22px] leading-snug font-normal">
            {ABOUT.contactTitle}
          </h2>
          <p className="text-muted-foreground">{ABOUT.contactSlot}</p>
        </section>
        <Link
          href="/"
          className={buttonVariants({
            variant: "outline",
            className: "self-start",
          })}
        >
          {ABOUT.back}
        </Link>
      </main>
    </div>
  )
}

function slug(s: string) {
  return s
    .toLowerCase()
    .replace(/[^a-z]+/g, "-")
    .replace(/^-|-$/g, "")
}
