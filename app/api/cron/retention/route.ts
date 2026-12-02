import { timingSafeEqual } from "node:crypto"

import { config, hasDatabase } from "@/lib/env"
import { db } from "@/lib/server/db"
import { runRetention } from "@/lib/server/retention"

export const runtime = "nodejs"

function authorized(header: string | null, secret: string): boolean {
  const want = Buffer.from(`Bearer ${secret}`)
  const got = Buffer.from(header ?? "")
  return got.length === want.length && timingSafeEqual(got, want)
}

/** Daily (vercel.json): deletes raw text older than 30 days and expired rate-limit rows. */
export async function GET(req: Request) {
  const cfg = config()
  if (!cfg.cronSecret) return Response.json({ error: "misconfigured" }, { status: 503 })
  if (!authorized(req.headers.get("authorization"), cfg.cronSecret)) {
    return Response.json({ error: "unauthorized" }, { status: 401 })
  }
  if (!hasDatabase()) return Response.json({ error: "no_database" }, { status: 503 })
  const result = await runRetention(db())
  return Response.json(result, { headers: { "Cache-Control": "no-store" } })
}
