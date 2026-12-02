import { after, type NextRequest } from "next/server"

import { config } from "@/lib/env"
import { submitExperience, type SubmitResult } from "@/lib/server/pipeline"

export const runtime = "nodejs"
export const maxDuration = 60

const DEVICE_COOKIE = "sl_device"
const MAX_BODY = 8_000

function json(status: number, body: unknown, headers: Record<string, string> = {}) {
  return Response.json(body, { status, headers: { "Cache-Control": "no-store", ...headers } })
}

function clientIp(req: NextRequest): string {
  const forwarded = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim()
  return forwarded || req.headers.get("x-real-ip") || "unknown"
}

function serverTiming(t: Record<string, number>): string {
  return Object.entries(t)
    .map(([k, v]) => `${k};dur=${v}`)
    .join(", ")
}

function runLater(job: NonNullable<SubmitResult["followUp"]>) {
  const safe = () =>
    job().catch((err) => console.error("[experience] label job failed", err instanceof Error ? err.message : err))
  try {
    after(safe)
  } catch {
    void safe()
  }
}

/** The one write endpoint (PRD: POST /experience). */
export async function POST(req: NextRequest) {
  // Cross-site posts are refused outright; JSON-only also forces a CORS preflight that nobody answers.
  if (req.headers.get("sec-fetch-site") === "cross-site") return json(403, { error: "cross_site" })
  if (!req.headers.get("content-type")?.toLowerCase().startsWith("application/json")) {
    return json(415, { error: "invalid", reason: "json_only" })
  }
  const raw = await req.text()
  if (raw.length > MAX_BODY) return json(413, { error: "invalid", reason: "too_long" })
  let payload: { text?: unknown; turnstileToken?: unknown }
  try {
    payload = JSON.parse(raw)
  } catch {
    return json(400, { error: "invalid", reason: "json" })
  }
  if (!payload || typeof payload !== "object") return json(400, { error: "invalid", reason: "json" })

  const result = await submitExperience({
    text: payload.text,
    turnstileToken: payload.turnstileToken,
    deviceToken: req.cookies.get(DEVICE_COOKIE)?.value ?? null,
    ip: clientIp(req),
  })

  const headers: Record<string, string> = {}
  if (Object.keys(result.timings).length) headers["Server-Timing"] = serverTiming(result.timings)
  if ("error" in result.body && result.body.error === "rate_limited" && result.body.resetAt) {
    headers["Retry-After"] = String(Math.max(1, Math.ceil((Date.parse(result.body.resetAt) - Date.now()) / 1000)))
  }
  const res = json(result.status, result.body, headers)
  if (result.setDevice) {
    res.headers.append(
      "Set-Cookie",
      [
        `${DEVICE_COOKIE}=${result.setDevice}`,
        "Path=/",
        "Max-Age=31536000",
        "HttpOnly",
        "SameSite=Lax",
        config().production || req.nextUrl.protocol === "https:" ? "Secure" : "",
      ]
        .filter(Boolean)
        .join("; "),
    )
  }
  if (result.followUp) runLater(result.followUp)
  return res
}
