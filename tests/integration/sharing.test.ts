import { beforeEach, describe, expect, it } from "vitest"

import { GET as ogImage } from "@/app/og/share/[shareId]/route"
import { generateMetadata } from "@/app/s/[shareId]/page"
import { DEEP } from "@/lib/copy"
import { mergeClusters, resolveCluster } from "@/lib/server/clusters"
import { db } from "@/lib/server/db"
import { stubModels } from "@/lib/server/models/stub"
import type { Models } from "@/lib/server/models/types"
import { getShareView } from "@/lib/server/share"
import { liveSnapshot } from "@/lib/server/snapshot"

import { grow, resetDb, submit, withTestDb } from "./helpers"

withTestDb()
beforeEach(resetDb)

async function og(shareId: string, query = "") {
  const res = await ogImage(new Request(`http://localhost/og/share/${shareId}${query}`), {
    params: Promise.resolve({ shareId }),
  } as never)
  return { status: res.status, type: res.headers.get("content-type"), bytes: Buffer.from(await res.arrayBuffer()) }
}

async function meta(shareId: string) {
  const m = await generateMetadata({
    params: Promise.resolve({ shareId }),
    searchParams: Promise.resolve({}),
  } as never)
  return { m, text: JSON.stringify(m) }
}

async function forceLabel(clusterId: number, label: string | null, isPublic: boolean, at: number | null) {
  await db()`
    update clusters set label = ${label}, label_public = ${isPublic}, label_at_count = ${at}, label_updated_at = now()
    where id = ${clusterId}`
}

const MOMENT = "I saw a double rainbow over the motorway"
const LABEL = "Saw a double rainbow over the motorway"
const LABEL_IN_LINE = "saw a double rainbow over the motorway"

describe("cluster labels", () => {
  it("stay off every public surface below five members, even when one is stored", async () => {
    const four = await grow(MOMENT, 4)
    const { shareId } = four[0]
    const clusterId = four[0].cluster.id
    expect(four.every((b) => b.cluster.label === null && b.cluster.labelState === "too_small")).toBe(true)

    const before = await og(shareId, "?style=common")
    expect(before.status).toBe(200)
    expect(before.type).toBe("image/png")

    // A label can't be written below five, so plant one to prove every read path checks the count itself.
    await forceLabel(clusterId, LABEL, true, 5)

    expect((await getShareView(db(), shareId))!.label).toBeNull()
    const snap = await liveSnapshot(db(), 10_000)
    expect(snap.mode).toBe("live")
    expect(snap.clusters.label).toEqual([null])
    const { m, text } = await meta(shareId)
    expect(m.title).toBe(DEEP.untitled)
    expect(text).not.toContain("double rainbow")
    for (const style of ["?style=common", "?style=rare", "?slot=1"]) {
      const after = await og(shareId, style)
      expect(after.status).toBe(200)
      if (style === "?style=common") expect(after.bytes.equals(before.bytes)).toBe(true)
    }
  })

  it("go public at five members once the label passes moderation a second time", async () => {
    const four = await grow(MOMENT, 4)
    const { shareId } = four[0]
    const [fifth] = await grow(MOMENT, 1)
    expect(fifth.cluster.n).toBe(5)
    expect(fifth.cluster.labelState).toBe("pending")

    const view = await getShareView(db(), shareId)
    expect(view).toMatchObject({ n: 5, label: LABEL })
    const snap = await liveSnapshot(db(), 10_000)
    expect(snap.clusters.label).toEqual([LABEL])
    const { m, text } = await meta(shareId)
    expect(m.title).toBe(`You and 4 others have ${LABEL_IN_LINE}.`)
    expect(text).toContain(LABEL_IN_LINE)
    const labelled = await og(shareId, "?style=common")
    expect(labelled.status).toBe(200)

    // Same cluster, same count: the only difference between these two renders is whether the label is public.
    await forceLabel(fifth.cluster.id, LABEL, false, 5)
    const hidden = await og(shareId, "?style=common")
    expect(labelled.bytes.equals(hidden.bytes)).toBe(false)
    await forceLabel(fifth.cluster.id, LABEL, true, 5)

    const [sixth] = await grow(MOMENT, 1)
    expect(sixth.cluster).toMatchObject({ label: LABEL, labelState: "public" })
  })

  it("stay private when the written label fails the second moderation pass", async () => {
    const base = stubModels()
    const models: Models = {
      ...base,
      label: async () => ({ value: "hatetest words about a group", usage: { input: 0, output: 0 }, ms: 0, model: "stub" }),
    }
    const five = await grow(MOMENT, 5, models)
    const [c] = await db()<{ label: string; label_public: boolean }[]>`select label, label_public from clusters`
    expect(c).toMatchObject({ label: "Hatetest words about a group", label_public: false })

    expect((await getShareView(db(), five[0].shareId))!.label).toBeNull()
    expect((await liveSnapshot(db(), 10_000)).clusters.label).toEqual([null])
    expect((await meta(five[0].shareId)).text).not.toMatch(/hatetest/i)
    const [sixth] = await grow(MOMENT, 1, models)
    expect(sixth.cluster).toMatchObject({ label: null, labelState: "private" })
  })

  it("never come from a held entry, which gets no link at all", async () => {
    await grow(MOMENT, 4)
    const held = await submit(`heavytest:grief ${MOMENT} the day after the funeral`)
    expect(held.body).toMatchObject({ outcome: "held" })
    const [c] = await db()<{ member_count: number }[]>`select member_count from clusters`
    expect(c.member_count).toBe(4)
    const [{ links }] = await db()<{ links: number }[]>`
      select count(share_id)::int as links from submissions where outcome = 'held'`
    expect(links).toBe(0)
  })
})

describe("share links", () => {
  it("resolve through cluster merges, including a chain of them", async () => {
    const [a] = await grow("I fell asleep on a night bus and woke up at the depot", 1)
    const [b] = await grow("I missed my stop and rode the train to the end of the line", 2)
    const [c] = await grow("I got off the ferry on the wrong island", 3)
    await mergeClusters(db(), a.cluster.id, b.cluster.id)
    await mergeClusters(db(), b.cluster.id, c.cluster.id)

    expect(await resolveCluster(db(), a.cluster.id)).toBe(c.cluster.id)
    expect(await resolveCluster(db(), b.cluster.id)).toBe(c.cluster.id)
    const merges = await db()<{ old_cluster_id: string; new_cluster_id: string }[]>`
      select old_cluster_id, new_cluster_id from cluster_merges order by old_cluster_id`
    expect(merges.map((m) => [Number(m.old_cluster_id), Number(m.new_cluster_id)])).toEqual([
      [a.cluster.id, c.cluster.id],
      [b.cluster.id, c.cluster.id],
    ])

    const view = await getShareView(db(), a.shareId)
    expect(view).toMatchObject({ clusterId: c.cluster.id, n: 6 })
    view!.dir.forEach((v, i) => expect(v).toBeCloseTo(c.cluster.dir[i], 3))
    expect((await og(a.shareId)).status).toBe(200)
    expect((await meta(a.shareId)).m.title).toBeTruthy()

    const snap = await liveSnapshot(db(), 10_000)
    expect(snap.clusters.id).toEqual([c.cluster.id])
    expect(snap.clusters.n).toEqual([6])
  })

  it("answer 404 for an unknown or malformed id, and never for a held or rejected entry", async () => {
    await submit("heavytest:grief I sat with my father in the hospital all night")
    await submit("asdf qwer zxcv hjkl asdf qwer zxcv")
    const ids = await db()<{ share_id: string | null }[]>`select share_id from submissions`
    expect(ids.every((r) => r.share_id === null)).toBe(true)
    for (const id of ["AAAAAAAAAA", "short", "../../etc", "%27%20or%201%3D1"]) {
      expect(await getShareView(db(), id)).toBeNull()
      expect((await og(id)).status).toBe(404)
      expect((await meta(id)).m.title).toBe("Not found")
    }
  })
})
