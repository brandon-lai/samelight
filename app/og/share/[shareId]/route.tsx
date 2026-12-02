import { hasDatabase } from "@/lib/env"
import { renderCard } from "@/lib/server/card-image"
import { db } from "@/lib/server/db"
import { getShareView } from "@/lib/server/share"
import { cardModel, defaultStyle, parseStyle } from "@/lib/share-card"

export const runtime = "nodejs"

const NOT_FOUND = { status: 404, headers: { "Cache-Control": "public, max-age=60, s-maxage=60" } }

/**
 * A share card as a PNG, for link previews and downloads. It is built from public data only: the label
 * (5+ members and re-moderated, enforced in getShareView and again in cardModel), the live count and the
 * frozen score. `slot=1` leaves the words area empty so the sharer's own device can draw their words in.
 */
export async function GET(req: Request, ctx: RouteContext<"/og/share/[shareId]">) {
  const { shareId } = await ctx.params
  if (!hasDatabase()) return new Response("Not found", NOT_FOUND)
  try {
    const view = await getShareView(db(), shareId)
    if (!view) return new Response("Not found", NOT_FOUND)
    const url = new URL(req.url)
    const style = parseStyle(url.searchParams.get("style")) ?? defaultStyle(view)
    return renderCard(cardModel(view, style), {
      slot: url.searchParams.get("slot") === "1",
      n: view.n,
      seed: shareId,
      cache: "public, max-age=60, s-maxage=300, stale-while-revalidate=86400",
    })
  } catch (err) {
    console.error("[og/share] failed", err instanceof Error ? err.message : err)
    return new Response("Unavailable", { status: 503, headers: { "Cache-Control": "no-store" } })
  }
}
