import { NextRequest } from "next/server"
import { afterEach, beforeEach, describe, expect, it } from "vitest"

import { GET as cron } from "@/app/api/cron/retention/route"
import { POST } from "@/app/experience/route"
import { GET as sphere } from "@/app/sphere.json/route"
import { db } from "@/lib/server/db"
import { MODELS_PAUSED_REASON, NO_DATABASE_REASON, NO_MODELS_REASON } from "@/lib/server/pipeline"

import { countingModels, freshIp, grow, resetDb, submit, withTestDb } from "./helpers"

withTestDb()
beforeEach(resetDb)

type PostOpts = { ip?: string; cookie?: string; headers?: Record<string, string>; origin?: string }

function post(body: unknown, { ip = freshIp(), cookie, headers = {}, origin = "http://localhost" }: PostOpts = {}) {
  return POST(
    new NextRequest(`${origin}/experience`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "sec-fetch-site": "same-origin",
        "x-forwarded-for": ip,
        ...(cookie ? { cookie } : {}),
        ...headers,
      },
      body: typeof body === "string" ? body : JSON.stringify(body),
    }),
  )
}

async function stored() {
  const [r] = await db()<{ submissions: number; limits: number }[]>`
    select (select count(*) from submissions)::int as submissions, (select count(*) from rate_limits)::int as limits`
  return r
}

function withoutEnv(name: string) {
  const saved = process.env[name]
  delete process.env[name]
  return () => {
    if (saved !== undefined) process.env[name] = saved
  }
}

describe("POST /experience", () => {
  it("refuses loudly with no database, and the sphere falls back to the labelled simulation", async () => {
    const restore = withoutEnv("DATABASE_URL")
    try {
      const res = await post({ text: "I saw snow for the first time when I was twenty-five" })
      expect(res.status).toBe(503)
      expect(await res.json()).toEqual({ error: "no_database", reason: NO_DATABASE_REASON })
      expect(res.headers.get("set-cookie")).toBeNull()
      const snap = await (await sphere()).json()
      expect(snap).toMatchObject({ mode: "simulated", accepting: false })
    } finally {
      restore()
    }
    expect(await stored()).toEqual({ submissions: 0, limits: 0 })
  })

  it("refuses anything that isn't a same-site JSON entry before touching the database", async () => {
    const text = "I saw snow for the first time when I was twenty-five"
    const cases: [Promise<Response>, number, unknown][] = [
      [post({ text }, { headers: { "sec-fetch-site": "cross-site" } }), 403, { error: "cross_site" }],
      [post(`text=${text}`, { headers: { "content-type": "application/x-www-form-urlencoded" } }), 415, { error: "invalid", reason: "json_only" }],
      [post({ text: "x".repeat(9000) }), 413, { error: "invalid", reason: "too_long" }],
      [post("{not json"), 400, { error: "invalid", reason: "json" }],
      [post({ text: "short" }), 400, { error: "invalid", reason: "too_short" }],
      [post({ text: "my band is at somewhere.com tonight, come along" }), 400, { error: "invalid", reason: "link" }],
      [post({ text: "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa" }), 400, { error: "invalid", reason: "noise" }],
      [post({ text: 42 }), 400, { error: "invalid", reason: "too_long" }],
    ]
    for (const [res, status, body] of cases) {
      const r = await res
      expect(r.status).toBe(status)
      expect(await r.json()).toEqual(body)
    }
    expect(await stored()).toEqual({ submissions: 0, limits: 0 })
  })

  it("sets an HttpOnly device cookie, reuses it, and answers the 4th entry with 429 and Retry-After", async () => {
    const first = await post({ text: "I learned to whistle when I was forty" })
    expect(first.status).toBe(200)
    const setCookie = first.headers.get("set-cookie")!
    expect(setCookie).toMatch(/^sl_device=[A-Za-z0-9_-]{43}; Path=\/; Max-Age=31536000; HttpOnly; SameSite=Lax$/)
    expect(first.headers.get("server-timing")).toMatch(/total;dur=\d+/)
    expect(first.headers.get("cache-control")).toBe("no-store")
    const cookie = setCookie.split(";")[0]

    for (const text of ["I ate a whole lemon on a dare at school", "I got lost in an IKEA for an hour"]) {
      const r = await post({ text }, { cookie })
      expect(r.status).toBe(200)
      expect(r.headers.get("set-cookie")).toBeNull()
    }
    const fourth = await post({ text: "I swam with a sea turtle on my honeymoon" }, { cookie })
    expect(fourth.status).toBe(429)
    expect(await fourth.json()).toMatchObject({ error: "rate_limited", remaining: 0 })
    const retry = Number(fourth.headers.get("retry-after"))
    expect(retry).toBeGreaterThan(0)
    expect(retry).toBeLessThanOrEqual(86_400)
    expect((await stored()).submissions).toBe(3)

    const secure = await post({ text: "I swam with a sea turtle on my honeymoon" }, { origin: "https://localhost" })
    expect(secure.headers.get("set-cookie")).toMatch(/; Secure$/)
  })
})

describe("entries not open, or paused", () => {
  const text = "I saw the northern lights from a train window"

  it("with a database but no models: the real, empty sphere, a snapshot that says so, and a loud refusal", async () => {
    const restore = withoutEnv("MODEL_PROVIDER")
    try {
      const snap = await (await sphere()).json()
      expect(snap).toMatchObject({ mode: "live", accepting: false, total: 0 })
      expect(snap.clusters.id).toEqual([])
      const res = await post({ text })
      expect(res.status).toBe(503)
      expect(await res.json()).toEqual({ error: "models_unavailable", reason: NO_MODELS_REASON })
      expect(res.headers.get("set-cookie")).toBeNull()
    } finally {
      restore()
    }
    expect(await stored()).toEqual({ submissions: 0, limits: 0 })
  })

  it("pauses loudly when the model provider refuses for credit, and never lands the entry or uses up a try", async () => {
    const counted = async (kind: "entries" | "attempts") => {
      const [r] = await db()<{ n: number }[]>`select coalesce(sum(count), 0)::int as n from rate_limits where kind = ${kind}`
      return r.n
    }
    // What the AI Gateway answers with no card on file, and what a spent credit looks like after the SDK's retry.
    const noCard = Object.assign(new Error("To use free AI Gateway credit, add a credit card in the Vercel dashboard."), {
      statusCode: 403,
    })
    const spent = Object.assign(new Error("Failed after 2 attempts."), {
      lastError: Object.assign(new Error("Insufficient funds"), { statusCode: 402 }),
    })
    const { models, calls } = countingModels()
    const refuse = (err: Error) => async () => {
      throw err
    }
    for (const broken of [
      { ...models, gate: refuse(noCard) },
      { ...models, embed: refuse(spent) },
    ]) {
      const r = await submit(text, { models: broken })
      expect(r).toMatchObject({ status: 503, body: { error: "models_unavailable", reason: MODELS_PAUSED_REASON } })
      expect(r.followUp).toBeUndefined()
    }
    expect(calls.moderate).toBe(2)
    expect((await stored()).submissions).toBe(0)
    expect(await counted("entries")).toBe(0)
    // A refusal costs nothing and isn't the person's doing, so an outage can't lock a shared network out
    // for the rest of the day once entries resume.
    expect(await counted("attempts")).toBe(0)

    // A passing glitch is not a pause, and it may have spent a model call, so the try still counts
    // (once for the device and once for the network).
    const glitch = await submit(text, { models: { ...models, gate: refuse(new Error("fetch failed")) } })
    expect(glitch).toMatchObject({ status: 503, body: { error: "unavailable" } })
    expect(await counted("entries")).toBe(0)
    expect(await counted("attempts")).toBe(2)
  })
})

describe("GET /sphere.json with a database", () => {
  it("serves only real entries, never the simulation, and never anyone's words", async () => {
    const empty = await (await sphere()).json()
    expect(empty).toMatchObject({ mode: "live", accepting: true, total: 0, scoreVisible: false })
    expect(empty.clusters.id).toEqual([])

    await grow("I fainted at my own wedding during the vows", 3)
    await submit("heavytest:grief My brother died the summer I turned twelve")
    const res = await sphere()
    expect(res.headers.get("cache-control")).toContain("s-maxage=60")
    const body = await res.json()
    expect(body).toMatchObject({ mode: "live", total: 3 })
    expect(body.clusters.n).toEqual([3])
    expect(body.clusters.label).toEqual([null])
    expect(JSON.stringify(body)).not.toMatch(/fainted|wedding|vows|brother|died/i)
  })
})

describe("GET /api/cron/retention", () => {
  const url = "http://localhost/api/cron/retention"
  const call = (authorization?: string) =>
    cron(new Request(url, { headers: authorization ? { authorization } : {} }))

  it("refuses without its secret", async () => {
    expect((await call()).status).toBe(401)
    expect((await call("Bearer wrong")).status).toBe(401)
    expect((await call(`Bearer ${process.env.CRON_SECRET}x`)).status).toBe(401)
    expect((await call(process.env.CRON_SECRET)).status).toBe(401)
    const restore = withoutEnv("CRON_SECRET")
    try {
      expect((await call("Bearer ")).status).toBe(503)
    } finally {
      restore()
    }
  })

  it("deletes raw text after 30 days and keeps newer text", async () => {
    await submit("I found a four-leaf clover on my first day of school")
    await submit("asdf qwer zxcv hjkl asdf qwer zxcv")
    await submit("I baked bread for the first time during a blackout")
    await db()`update submissions set created_at = now() - interval '31 days' where id in (1, 2)`
    await db()`update submissions set created_at = now() - interval '29 days' where id = 3`
    await db()`insert into rate_limits (key_hash, day, kind, count) values (${Buffer.alloc(32)}, current_date - 3, 'entries', 1)`

    const res = await call(`Bearer ${process.env.CRON_SECRET}`)
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ rawTextDeleted: 2, rateLimitRowsDeleted: 1 })
    const rows = await db()<{ has_raw: boolean }[]>`select raw_text is not null as has_raw from submissions order by id`
    expect(rows.map((r) => r.has_raw)).toEqual([false, false, true])
  })
})

describe("Turnstile, behind its flag", () => {
  afterEach(() => {
    delete process.env.TURNSTILE_SECRET_KEY
  })
  const text = "I saw the northern lights from a train window"

  it("refuses a missing token before any model or limit is touched", async () => {
    process.env.TURNSTILE_SECRET_KEY = "1x0000000000000000000000000000000AA"
    const { models, calls } = countingModels()
    const r = await submit(text, { models })
    expect(r).toMatchObject({ status: 403, body: { error: "bot_check" } })
    expect(calls.moderate + calls.gate).toBe(0)
    expect(await stored()).toEqual({ submissions: 0, limits: 0 })
  })

  it("passes and fails with Cloudflare's published test secrets", async (ctx) => {
    const online = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", {
      method: "POST",
      signal: AbortSignal.timeout(5000),
    }).then(
      () => true,
      () => false,
    )
    if (!online) ctx.skip()
    const token = "XXXX.DUMMY.TOKEN.XXXX"
    process.env.TURNSTILE_SECRET_KEY = "2x0000000000000000000000000000000AA"
    expect(await submit(text, { turnstileToken: token })).toMatchObject({ status: 403, body: { error: "bot_check" } })
    process.env.TURNSTILE_SECRET_KEY = "1x0000000000000000000000000000000AA"
    expect(await submit(text, { turnstileToken: token })).toMatchObject({ status: 200, body: { outcome: "accepted" } })
  })
})
