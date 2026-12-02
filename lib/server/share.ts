import { tierFor, type TierId } from "@/lib/score"
import { resolveCluster } from "@/lib/server/clusters"
import type { Sql } from "@/lib/server/db"
import { SHARE_ID } from "@/lib/server/crypto"
import type { Vec3 } from "@/lib/sphere/layout"
import { MIN_LABEL_MEMBERS } from "@/lib/sphere/snapshot"

/**
 * Everything a share link may show. It never carries the entry's words or its canonical statement, only
 * the cluster's public label (5+ members, re-moderated), the live count, and the score frozen at submit.
 */
export type ShareView = {
  shareId: string
  clusterId: number
  dir: Vec3
  theme: number
  /** Live member count of the cluster the entry belongs to now (after any merges). */
  n: number
  /** Live total of accepted entries. */
  N: number
  label: string | null
  score: number | null
  tier: TierId | null
  earlyLight: boolean
}

export async function getShareView(sql: Sql, shareId: string): Promise<ShareView | null> {
  if (!SHARE_ID.test(shareId)) return null
  const [s] = await sql<{ cluster_id: string | null; score_at_submit: number | null; early: boolean | null }[]>`
    select cluster_id, score_at_submit, (flags->>'early_light')::boolean as early
    from submissions
    where share_id = ${shareId} and outcome = 'accepted'`
  if (!s || s.cluster_id === null) return null
  const clusterId = await resolveCluster(sql, Number(s.cluster_id))
  if (clusterId === null) return null
  const [c] = await sql<
    { x: number; y: number; z: number; theme_id: number; member_count: number; label: string | null; total: string }[]
  >`
    select x, y, z, theme_id, member_count,
      case when label_public and member_count >= ${MIN_LABEL_MEMBERS} then label end as label,
      (select value from counters where name = 'accepted_total') as total
    from clusters where id = ${clusterId}`
  if (!c) return null
  const earlyLight = s.early !== false
  const score = earlyLight || s.score_at_submit === null ? null : s.score_at_submit
  return {
    shareId,
    clusterId,
    dir: [c.x, c.y, c.z],
    theme: c.theme_id,
    n: c.member_count,
    N: Math.max(1, Number(c.total)),
    label: c.label,
    score,
    tier: score === null ? null : tierFor(score).id,
    earlyLight,
  }
}
