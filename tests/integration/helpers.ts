import { afterAll, beforeAll } from "vitest"

import { closeDb, db } from "@/lib/server/db"
import { stubModels } from "@/lib/server/models/stub"
import type { Models } from "@/lib/server/models/types"
import { submitExperience, type AcceptedBody, type SubmitRequest } from "@/lib/server/pipeline"
import { migrate } from "@/scripts/migrate"

export async function resetDb() {
  const sql = db()
  await sql`truncate submissions, cluster_merges, clusters, rate_limits restart identity cascade`
  await sql`update counters set value = 0 where name = 'accepted_total'`
}

export function withTestDb() {
  beforeAll(async () => {
    await migrate()
    await resetDb()
  })
  afterAll(async () => {
    await closeDb()
  })
}

let ipSeq = 0
/** A new documentation-range address per call, so per-network limits only bite when a test means them to. */
export const freshIp = () => `198.51.100.${(ipSeq++ % 250) + 1}`

/** The stub models, with a count of every call, to prove which requests never reached a model. */
export function countingModels(base: Models = stubModels()) {
  const calls = { moderate: 0, gate: 0, embed: 0, label: 0 }
  const models: Models = {
    provider: base.provider,
    moderate: (t, s) => (calls.moderate++, base.moderate(t, s)),
    gate: (t, s) => (calls.gate++, base.gate(t, s)),
    embed: (t, s) => (calls.embed++, base.embed(t, s)),
    label: (c, s) => (calls.label++, base.label(c, s)),
  }
  return { models, calls }
}

export function submit(text: string, opts: Partial<SubmitRequest> & { models?: Models } = {}) {
  const { models = stubModels(), ...req } = opts
  return submitExperience({ text, deviceToken: null, ip: freshIp(), ...req }, { models })
}

/** Sends the same moment from `count` different people, running each label job the way the route would. */
export async function grow(text: string, count: number, models: Models = stubModels()) {
  const out: AcceptedBody[] = []
  for (let i = 0; i < count; i++) {
    const r = await submit(text, { models })
    if (r.body && "outcome" in r.body && r.body.outcome === "accepted") out.push(r.body)
    else throw new Error(`expected an accepted entry, got ${JSON.stringify(r.body)}`)
    await r.followUp?.()
  }
  return out
}
