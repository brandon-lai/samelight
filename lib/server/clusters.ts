import { uniquenessScore } from "@/lib/score"
import { newShareId } from "@/lib/server/crypto"
import { fromVector, toVector, type Sql } from "@/lib/server/db"
import { normalizeVec } from "@/lib/server/models/types"
import { clusterDirection, type Vec3 } from "@/lib/sphere/layout"
import { MIN_LABEL_MEMBERS } from "@/lib/sphere/snapshot"
import { themeIndex } from "@/lib/sphere/themes"

// One writer at a time decides "join or start a cluster", so two people sending the same moment in the
// same instant can't each found their own singleton. At MVP volume the lock costs a few milliseconds.
const MATCH_LOCK = 7_300_421

export const LABEL_MILESTONES = [MIN_LABEL_MEMBERS, 10, 100, 1000] as const

export function labelMilestone(memberCount: number): number | null {
  let m: number | null = null
  for (const x of LABEL_MILESTONES) if (memberCount >= x) m = x
  return m
}

export type LabelState = "public" | "pending" | "private" | "too_small"

export function labelState(row: { member_count: number; label_public: boolean; label_at_count: number | null }): LabelState {
  if (row.member_count < MIN_LABEL_MEMBERS) return "too_small"
  if (row.label_public) return "public"
  const m = labelMilestone(row.member_count)
  return row.label_at_count === null || (m !== null && row.label_at_count < m) ? "pending" : "private"
}

export type AcceptInput = {
  embedding: number[]
  themeSlug: string
  canonicalSpecific: string
  canonicalBroad: string
  rawCipher: Buffer | null
  deviceHash: Buffer
  ipHash: Buffer
  flags: Record<string, unknown>
  tags: Record<string, unknown>
  language: string
  threshold: number
  unlockN: number
}

export type AcceptResult = {
  submissionId: number
  shareId: string
  clusterId: number
  joined: boolean
  similarity: number | null
  memberCount: number
  dir: Vec3
  themeId: number
  label: string | null
  labelState: LabelState
  needsLabel: boolean
  n: number
  N: number
  score: number
  earlyLight: boolean
  counted: boolean
  burst: "repeat" | "ip_burst" | null
}

type NearRow = {
  id: string
  member_count: number
  x: number
  y: number
  z: number
  theme_id: number
  label: string | null
  label_public: boolean
  label_at_count: number | null
  centroid: string
  similarity: number
}

export async function acceptSubmission(sql: Sql, input: AcceptInput): Promise<AcceptResult> {
  return sql.begin(async (tx) => {
    await tx`select pg_advisory_xact_lock(${MATCH_LOCK})`
    const vec = toVector(input.embedding)
    const [near] = await tx<NearRow[]>`
      select id, member_count, x, y, z, theme_id, label, label_public, label_at_count, centroid::text as centroid,
             1 - (centroid <=> ${vec}::vector) as similarity
      from clusters
      where merged_into is null
      order by centroid <=> ${vec}::vector
      limit 1`

    let clusterId: number
    let memberCount: number
    let dir: Vec3
    let themeId: number
    let row: { label: string | null; label_public: boolean; label_at_count: number | null }
    let burst: AcceptResult["burst"] = null
    const joined = Boolean(near && near.similarity >= input.threshold)

    if (near && joined) {
      clusterId = Number(near.id)
      // Brigading guard: a device can't count twice in one cluster, and one network can't add more than two
      // entries to one cluster in a day (ip_hash is salted per UTC day). Such entries land but don't count.
      const [prior] = await tx<{ same_device: number; same_ip: number }[]>`
        select count(*) filter (where device_hash = ${input.deviceHash})::int as same_device,
               count(*) filter (where ip_hash = ${input.ipHash})::int as same_ip
        from submissions
        where cluster_id = ${clusterId} and outcome = 'accepted'
          and (device_hash = ${input.deviceHash} or ip_hash = ${input.ipHash})`
      burst = prior.same_device > 0 ? "repeat" : prior.same_ip >= 2 ? "ip_burst" : null
      if (burst) {
        memberCount = near.member_count
      } else {
        const old = fromVector(near.centroid)
        const k = near.member_count
        const next = normalizeVec(old.map((v, i) => (v * k + input.embedding[i]) / (k + 1)))
        const [c] = await tx<{ member_count: number }[]>`
          update clusters
          set centroid = ${toVector(next)}::vector, member_count = member_count + 1, updated_at = now()
          where id = ${clusterId}
          returning member_count`
        memberCount = c.member_count
      }
      dir = [near.x, near.y, near.z]
      themeId = near.theme_id
      row = near
    } else {
      themeId = themeIndex(input.themeSlug)
      dir = clusterDirection(themeId, input.embedding, input.canonicalSpecific)
      const [c] = await tx<{ id: string }[]>`
        insert into clusters (theme_id, centroid, member_count, x, y, z)
        values (${themeId}, ${vec}::vector, 1, ${dir[0]}, ${dir[1]}, ${dir[2]})
        returning id`
      clusterId = Number(c.id)
      memberCount = 1
      row = { label: null, label_public: false, label_at_count: null }
    }

    const counted = burst === null
    const [{ value }] = counted
      ? await tx<{ value: string }[]>`
          update counters set value = value + 1 where name = 'accepted_total' returning value`
      : await tx<{ value: string }[]>`select value from counters where name = 'accepted_total'`
    const N = Math.max(1, Number(value))
    const n = Math.max(1, memberCount)
    const score = uniquenessScore(Math.min(n, N), N)
    const earlyLight = N < input.unlockN
    const shareId = newShareId()

    const [s] = await tx<{ id: string }[]>`
      insert into submissions (
        share_id, device_hash, ip_hash, raw_text, canonical_specific, canonical_broad, embedding, cluster_id,
        outcome, flags, tags, language, counted, score_at_submit, n_at_submit, total_at_submit
      ) values (
        ${shareId}, ${input.deviceHash}, ${input.ipHash}, ${input.rawCipher}, ${input.canonicalSpecific},
        ${input.canonicalBroad}, ${vec}::vector, ${clusterId}, 'accepted',
        ${tx.json({ ...input.flags, burst, early_light: earlyLight } as never)}, ${tx.json(input.tags as never)},
        ${input.language}, ${counted}, ${score}, ${n}, ${N}
      )
      returning id`

    // `row` may be the nearest-cluster row, whose member_count predates this entry, so the new count goes last.
    const state = labelState({ ...row, member_count: memberCount })
    const m = labelMilestone(memberCount)
    return {
      submissionId: Number(s.id),
      shareId,
      clusterId,
      joined,
      similarity: near ? Number(near.similarity) : null,
      memberCount,
      dir: dir.map((v) => Math.round(v * 1e4) / 1e4) as Vec3,
      themeId,
      label: state === "public" ? row.label : null,
      labelState: state,
      needsLabel: counted && m !== null && (row.label_at_count ?? 0) < m,
      n,
      N,
      score,
      earlyLight,
      counted,
      burst,
    }
  })
}

/**
 * Folds one cluster into another and records the move in cluster_merges, so share links keep resolving.
 * The MVP has no automatic re-clustering (the nightly HDBSCAN job is Phase 2); this runs from
 * scripts/merge-clusters.ts when someone curating the sphere spots two clusters that are one moment.
 */
export async function mergeClusters(sql: Sql, fromId: number, intoId: number): Promise<void> {
  if (fromId === intoId) throw new Error("Can't merge a cluster into itself")
  await sql.begin(async (tx) => {
    await tx`select pg_advisory_xact_lock(${MATCH_LOCK})`
    const rows = await tx<{ id: string; member_count: number; centroid: string; merged_into: string | null }[]>`
      select id, member_count, centroid::text as centroid, merged_into from clusters
      where id in (${fromId}, ${intoId}) for update`
    const from = rows.find((r) => Number(r.id) === fromId)
    const into = rows.find((r) => Number(r.id) === intoId)
    if (!from || !into) throw new Error("Both clusters must exist")
    if (from.merged_into || into.merged_into) throw new Error("Both clusters must be live")
    const a = fromVector(into.centroid)
    const b = fromVector(from.centroid)
    const total = into.member_count + from.member_count || 1
    const centroid = normalizeVec(a.map((v, i) => (v * into.member_count + b[i] * from.member_count) / total))
    await tx`
      update clusters set member_count = member_count + ${from.member_count}, centroid = ${toVector(centroid)}::vector,
        updated_at = now()
      where id = ${intoId}`
    await tx`update clusters set merged_into = ${intoId}, member_count = 0, updated_at = now() where id = ${fromId}`
    // Anything that already pointed at the old cluster now points one hop further, so chains stay short.
    await tx`update cluster_merges set new_cluster_id = ${intoId} where new_cluster_id = ${fromId}`
    await tx`insert into cluster_merges (old_cluster_id, new_cluster_id) values (${fromId}, ${intoId})`
  })
}

/** Follows cluster_merges from any cluster id to the live cluster it now belongs to. */
export async function resolveCluster(sql: Sql, clusterId: number): Promise<number | null> {
  const rows = await sql<{ id: string }[]>`
    with recursive chain (id, depth) as (
      select ${clusterId}::bigint, 0
      union all
      select m.new_cluster_id, chain.depth + 1
      from chain join cluster_merges m on m.old_cluster_id = chain.id
      where chain.depth < 32
    )
    select chain.id from chain join clusters c on c.id = chain.id
    where c.merged_into is null
    order by chain.depth desc
    limit 1`
  return rows.length ? Number(rows[0].id) : null
}
