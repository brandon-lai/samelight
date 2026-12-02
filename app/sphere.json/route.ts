import { getSnapshot } from "@/lib/server/snapshot"

export const runtime = "nodejs"

/**
 * The whole sphere in one cacheable fetch, served from Vercel's CDN. Live data is at most a minute old
 * (stale-while-revalidate keeps it instant); the simulation never changes, so it caches for a day.
 */
export async function GET() {
  try {
    const snapshot = await getSnapshot()
    const cache =
      snapshot.mode === "live"
        ? "public, max-age=0, s-maxage=60, stale-while-revalidate=300"
        : "public, max-age=3600, s-maxage=86400, stale-while-revalidate=604800"
    return Response.json(snapshot, { headers: { "Cache-Control": cache } })
  } catch (err) {
    console.error("[sphere.json] snapshot failed", err instanceof Error ? err.message : err)
    return Response.json({ error: "unavailable" }, { status: 503, headers: { "Cache-Control": "no-store" } })
  }
}
