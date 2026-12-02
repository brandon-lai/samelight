import type { Metadata } from "next"
import { notFound } from "next/navigation"
import { cache } from "react"

import { Experience } from "@/components/experience/experience"
import { CARD, DEEP, SITE } from "@/lib/copy"
import { hasDatabase } from "@/lib/env"
import { db } from "@/lib/server/db"
import { getShareView } from "@/lib/server/share"
import { currentState } from "@/lib/server/snapshot"
import { cardModel, defaultStyle, parseStyle } from "@/lib/share-card"

const view = cache(async (shareId: string) => (hasDatabase() ? getShareView(db(), shareId) : null))

export async function generateMetadata({ params, searchParams }: PageProps<"/s/[shareId]">): Promise<Metadata> {
  const { shareId } = await params
  const v = await view(shareId)
  if (!v) return { title: "Not found", robots: { index: false } }
  const c = (await searchParams).c
  const style = parseStyle(typeof c === "string" ? c : null) ?? defaultStyle(v)
  const model = cardModel(v, style)
  const image = { url: `/og/share/${shareId}?style=${style}`, width: 1200, height: 630, alt: model.alt }
  const title = model.label ? model.sentence : DEEP.untitled
  const description = `${CARD.invite} ${SITE.name} is a sphere of light made of moments people have lived.`
  return {
    title,
    description,
    robots: { index: false },
    alternates: { canonical: `/s/${shareId}` },
    openGraph: { title, description, url: `/s/${shareId}`, images: [image] },
    twitter: { card: "summary_large_image", title, description, images: [image] },
  }
}

/** A share link: the sphere opens turned to the sharer's cluster, with the box ready for yours. */
export default async function SharePage({ params }: PageProps<"/s/[shareId]">) {
  const { shareId } = await params
  const v = await view(shareId)
  if (!v) notFound()
  return <Experience deepLink={v} initialState={currentState()} />
}
