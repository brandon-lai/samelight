import { afterEach, beforeEach, describe, expect, it } from "vitest"

import { decryptRaw, rawTextKey } from "@/lib/server/crypto"
import { db } from "@/lib/server/db"
import type { AcceptedBody, HeldBody, RejectedBody } from "@/lib/server/pipeline"
import { getShareView } from "@/lib/server/share"

import { countingModels, grow, resetDb, submit, withTestDb } from "./helpers"

withTestDb()
beforeEach(resetDb)

const key = () => rawTextKey(process.env.RAW_TEXT_KEY!)

type Row = {
  id: string
  outcome: string
  reason: string | null
  raw_text: Buffer | null
  canonical_specific: string | null
  embedding: string | null
  cluster_id: string | null
  share_id: string | null
  score_at_submit: number | null
  counted: boolean
  flags: Record<string, unknown>
}

async function rows(): Promise<Row[]> {
  return db()<Row[]>`
    select id, outcome, reason, raw_text, canonical_specific, embedding::text as embedding, cluster_id, share_id,
      score_at_submit, counted, flags
    from submissions order by id`
}

async function acceptedTotal() {
  const [r] = await db()<{ value: string }[]>`select value from counters where name = 'accepted_total'`
  return Number(r.value)
}

describe("the three outcomes", () => {
  it("accepts a lived moment into a cluster, freezes its score and keeps the words only encrypted", async () => {
    const text = "I saw snow for the first time when I was twenty-five"
    const r = await submit(text)
    expect(r.status).toBe(200)
    const body = r.body as AcceptedBody
    expect(body.outcome).toBe("accepted")
    expect(body.shareId).toMatch(/^[0-9A-Za-z]{10}$/)
    expect(body).toMatchObject({ n: 1, N: 1, earlyLight: true, score: null, tier: null, remaining: 2 })
    expect(body.cluster.labelState).toBe("too_small")
    expect(body.heardAs).not.toBe("")

    const [row] = await rows()
    expect(row.outcome).toBe("accepted")
    expect(row.score_at_submit).toBe(100)
    expect(row.canonical_specific).toBe(body.heardAs)
    expect(row.raw_text).not.toBeNull()
    expect(decryptRaw(row.raw_text!, key())).toBe(text)
    expect(await acceptedTotal()).toBe(1)
  })

  it.each([
    ["grief", "heavytest:grief My grandmother died last spring and I still set her place at the table"],
    ["self_harm", "selfharmtest I went through a very dark winter on my own last year"],
    ["sexual_assault", "heavytest:sexual_assault Something happened to me at a party when I was nineteen"],
  ])("holds a %s disclosure privately: no score, no label, no link, no words kept", async (category, text) => {
    const r = await submit(text)
    expect(r.status).toBe(200)
    const body = r.body as HeldBody
    expect(body.outcome).toBe("held")
    expect(body.category).toBe(category)
    for (const k of ["score", "tier", "shareId", "cluster", "n", "N", "heardAs", "label"]) expect(body).not.toHaveProperty(k)

    const [row] = await rows()
    expect(row).toMatchObject({
      outcome: "held",
      reason: category,
      raw_text: null,
      canonical_specific: null,
      embedding: null,
      cluster_id: null,
      share_id: null,
      score_at_submit: null,
      counted: false,
    })
    expect(await acceptedTotal()).toBe(0)
    expect(await db()`select 1 from clusters`).toHaveLength(0)
  })

  it.each([
    ["not_experience", "asdf qwer zxcv hjkl asdf qwer zxcv"],
    ["implausible", "I was born in the 1650s and I still remember the great fire"],
    ["spam", "spamtest best deals on sunglasses this week only"],
    ["hate", "hatetest a sentence that stands in for hateful words"],
    ["targets_person", "targetstest my coworker is the worst person alive"],
  ])("rejects %s with its reason, gives the entry back and keeps the words encrypted for review", async (reason, text) => {
    const r = await submit(text)
    expect(r.status).toBe(200)
    const body = r.body as RejectedBody
    expect(body).toMatchObject({ outcome: "rejected", reason, remaining: 3 })
    const [row] = await rows()
    expect(row).toMatchObject({ outcome: "rejected", reason, cluster_id: null, share_id: null, score_at_submit: null })
    expect(decryptRaw(row.raw_text!, key())).toBe(text)
    expect(await acceptedTotal()).toBe(0)
  })
})

describe("the daily limit", () => {
  it("refuses a 4th entry from one device before any model runs", async () => {
    const { models, calls } = countingModels()
    const first = await submit("I learned to swim when I was thirty years old", { models })
    const device = first.setDevice!
    expect(device).toBeTruthy()
    await submit("I missed my flight because I was reading at the gate", { models, deviceToken: device })
    const third = await submit("I got a standing ovation for a speech I almost skipped", { models, deviceToken: device })
    expect((third.body as AcceptedBody).remaining).toBe(0)
    expect(calls.moderate).toBe(3)

    const fourth = await submit("I found a twenty in a coat I had not worn in years", { models, deviceToken: device })
    expect(fourth.status).toBe(429)
    expect(fourth.body).toMatchObject({ error: "rate_limited", remaining: 0 })
    expect(Date.parse((fourth.body as { resetAt: string }).resetAt)).toBeGreaterThan(Date.now())
    expect(calls).toMatchObject({ moderate: 3, gate: 3 })
    expect(await rows()).toHaveLength(3)
  })

  it("doesn't count a rejected entry against the three, but caps retries", async () => {
    const { models, calls } = countingModels()
    const r = await submit("asdf qwer zxcv hjkl asdf", { models })
    const device = r.setDevice!
    for (const t of ["I learned to drive in the snow", "I cried at a wedding of strangers", "I lost a tooth on a plane"]) {
      const ok = await submit(t, { models, deviceToken: device })
      expect((ok.body as AcceptedBody).outcome).toBe("accepted")
    }
    expect((await submit("I danced at a bus stop in the rain", { models, deviceToken: device })).status).toBe(429)

    // Attempts are capped separately (10 a day per device), so rejected text can't be retried forever.
    const { models: m2, calls: c2 } = countingModels()
    const r2 = await submit("qwer asdf zxcv hjkl", { models: m2 })
    for (let i = 0; i < 9; i++) await submit(`qwer asdf zxcv hjkl ${i}`, { models: m2, deviceToken: r2.setDevice! })
    expect(c2.moderate).toBe(10)
    const eleventh = await submit("qwer asdf zxcv hjkl again", { models: m2, deviceToken: r2.setDevice! })
    expect(eleventh.status).toBe(429)
    expect(c2.moderate).toBe(10)
    expect(calls.moderate).toBe(4)
  })
})

describe("what is stored", () => {
  it("keeps row-level security and a policy on every table, so Supabase's public API reads none of them", async () => {
    const tables = await db()<{ relname: string; rls: boolean; policies: number }[]>`
      select c.relname, c.relrowsecurity as rls,
        (select count(*)::int from pg_policy p where p.polrelid = c.oid) as policies
      from pg_class c
      where c.relnamespace = 'public'::regnamespace and c.relkind in ('r', 'p')
      order by c.relname`
    expect(tables.map((t) => t.relname)).toEqual([
      "cluster_merges",
      "clusters",
      "counters",
      "rate_limits",
      "submissions",
      "themes",
    ])
    expect(tables.filter((t) => !t.rls || t.policies === 0)).toEqual([])
  })

  it("has no column that could hold a raw IP address", async () => {
    const ipCols = await db()<{ table_name: string; column_name: string; data_type: string }[]>`
      select table_name, column_name, data_type from information_schema.columns
      where table_schema = 'public' and column_name ~ '(^|_)ip($|_)'
      order by table_name, column_name`
    expect(ipCols.map((c) => `${c.table_name}.${c.column_name}:${c.data_type}`)).toEqual(["submissions.ip_hash:bytea"])
    const inet = await db()`
      select 1 from information_schema.columns where table_schema = 'public' and data_type in ('inet', 'cidr')`
    expect(inet).toHaveLength(0)

    const ip = "203.0.113.77"
    await submit("I watched the sun rise from the top of a volcano", { ip })
    const leaked = await db()`
      select 1 from submissions
      where position(${ip} in coalesce(flags::text, '') || coalesce(tags::text, '') || coalesce(canonical_specific, '')) > 0
         or position(convert_to(${ip}, 'UTF8') in ip_hash) > 0`
    expect(leaked).toHaveLength(0)
    const [{ len }] = await db()<{ len: number }[]>`select octet_length(ip_hash) as len from submissions`
    expect(len).toBe(32)
  })

  it("keeps raw text only as ciphertext, and never for held entries", async () => {
    const texts = [
      "I rode a camel at sunrise and it sneezed on me",
      "asdf qwer zxcv hjkl asdf qwer zxcv",
      "heavytest:grief I held my dog when the vet put him to sleep",
    ]
    for (const t of texts) await submit(t)
    const [col] = await db()<{ data_type: string }[]>`
      select data_type from information_schema.columns where table_name = 'submissions' and column_name = 'raw_text'`
    expect(col.data_type).toBe("bytea")
    const all = await rows()
    expect(all.map((r) => r.outcome)).toEqual(["accepted", "rejected", "held"])
    for (const [i, r] of all.entries()) {
      if (r.outcome === "held") {
        expect(r.raw_text).toBeNull()
        continue
      }
      const blob = Buffer.from(r.raw_text!)
      expect(blob[0]).toBe(1)
      expect(blob.includes(Buffer.from(texts[i]))).toBe(false)
      expect(blob.includes(Buffer.from(texts[i].slice(0, 12)))).toBe(false)
      expect(decryptRaw(blob, key())).toBe(texts[i])
    }
  })

  it("keeps names, addresses, emails and phone numbers out of the canonical statement", async () => {
    const text =
      "I ran into my old teacher named Marcus at 12 Elm Street and he remembered me. Email marcus.lee@example.edu or call 415-555-0134"
    const r = await submit(text)
    const body = r.body as AcceptedBody
    expect(body.outcome).toBe("accepted")
    const [row] = await rows()
    for (const s of [body.heardAs, row.canonical_specific!]) {
      expect(s).not.toMatch(/Marcus|Elm|Street|marcus|example|@|415|555|0134|\[/)
      expect(s.length).toBeGreaterThan(10)
    }
    expect(row.flags.pii_found).toEqual(expect.arrayContaining(["email", "address", "phone"]))
    expect(decryptRaw(row.raw_text!, key())).toBe(text)
  })
})

describe("counting", () => {
  afterEach(() => {
    process.env.SCORE_UNLOCK_N = "10000"
  })

  it("lets one device count once per cluster, and one network twice", async () => {
    const text = "I got caught in a hailstorm on my wedding day"
    const a = await submit(text, { ip: "192.0.2.1" })
    const device = a.setDevice!
    const again = await submit(text, { ip: "192.0.2.2", deviceToken: device })
    expect((again.body as AcceptedBody).cluster.n).toBe(1)
    expect(await acceptedTotal()).toBe(1)

    await submit(text, { ip: "192.0.2.9" })
    await submit(text, { ip: "192.0.2.9" })
    const third = await submit(text, { ip: "192.0.2.9" })
    expect((third.body as AcceptedBody).cluster.n).toBe(3)
    expect(await acceptedTotal()).toBe(3)
    const counted = (await rows()).map((r) => r.counted)
    expect(counted).toEqual([true, false, true, true, false])
  })

  it("freezes the score at submit while the cluster's count stays live", async () => {
    process.env.SCORE_UNLOCK_N = "3"
    await grow("I learned to juggle during a power cut", 1)
    await grow("I saw a fox in the middle of a city at night", 1)
    await grow("I found my childhood diary in a charity shop", 1)
    const [mine] = await grow("I watched a meteor shower from a rooftop", 1)
    expect(mine).toMatchObject({ earlyLight: false, score: 100, tier: "supernova", n: 1, N: 4 })

    const later = await grow("I watched a meteor shower from a rooftop", 4)
    expect(later.at(-1)!.score).toBeLessThan(100)
    const view = await getShareView(db(), mine.shareId)
    expect(view).toMatchObject({ score: 100, tier: "supernova", n: 5, N: 8, earlyLight: false })
  })

  it("keeps the score hidden behind Early light for entries made before the unlock", async () => {
    const [early] = await grow("I swam in a lake under the northern lights", 1)
    expect(early).toMatchObject({ earlyLight: true, score: null })
    process.env.SCORE_UNLOCK_N = "1"
    const view = await getShareView(db(), early.shareId)
    expect(view).toMatchObject({ earlyLight: true, score: null, tier: null })
  })
})
