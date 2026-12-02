import type { Sql } from "@/lib/server/db"
import { labelMilestone } from "@/lib/server/clusters"
import type { Models } from "@/lib/server/models/types"
import { looksLikePii } from "@/lib/server/pii"

/** Tidies a model-written label, or returns null when it can't be a safe public label. */
export function cleanLabel(raw: string): string | null {
  // Markdown marks and wrapping quotes go; an apostrophe inside the phrase ("a friend's wedding") stays.
  const s = raw
    .replace(/[*_#`"“”]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/^['‘’]+|['‘’]+$/g, "")
    .replace(/[.!?;:,]+$/, "")
    .trim()
  if (!s) return null
  const words = s.split(" ").length
  if (words < 2 || words > 10 || s.length > 70) return null
  if (/\d/.test(s) || looksLikePii(s) || /\p{Extended_Pictographic}/u.test(s)) return null
  return s[0].toUpperCase() + s.slice(1)
}

/**
 * Layer 5 of the PRD's safety stack. At 5, 10, 100 and 1,000 members a cluster gets a label written from
 * the canonicals nearest its centre. The label is checked by the moderation model again, and it is public
 * only when that check passes. Public reads also require 5+ members, so no single story is identifiable.
 */
export async function refreshLabel(
  sql: Sql,
  models: Models,
  clusterId: number,
): Promise<{ label: string | null; isPublic: boolean } | null> {
  const [c] = await sql<{ member_count: number; label_at_count: number | null }[]>`
    select member_count, label_at_count from clusters where id = ${clusterId} and merged_into is null`
  if (!c) return null
  const m = labelMilestone(c.member_count)
  if (m === null || (c.label_at_count ?? 0) >= m) return null
  // Claim the milestone so two requests crossing it together don't both write a label.
  const claimed = await sql`
    update clusters set label_at_count = ${m}
    where id = ${clusterId} and coalesce(label_at_count, 0) < ${m}
    returning id`
  if (!claimed.length) return null
  try {
    const rows = await sql<{ canonical_specific: string }[]>`
      with recursive members (id) as (
        select ${clusterId}::bigint
        union
        select m.old_cluster_id from cluster_merges m join members on m.new_cluster_id = members.id
      )
      select s.canonical_specific from submissions s
      where s.cluster_id in (select id from members) and s.outcome = 'accepted' and s.counted
        and s.canonical_specific is not null
      order by s.embedding <=> (select centroid from clusters where id = ${clusterId})
      limit 12`
    const written = await models.label(rows.map((r) => r.canonical_specific))
    const label = cleanLabel(written.value)
    let isPublic = false
    if (label) {
      const mod = await models.moderate(label)
      isPublic = !Object.values(mod.value).some(Boolean)
    }
    await sql`
      update clusters set label = ${label}, label_public = ${isPublic}, label_updated_at = now()
      where id = ${clusterId}`
    return { label, isPublic }
  } catch (err) {
    // Give the milestone back so the next entry into this cluster retries it.
    await sql`update clusters set label_at_count = ${c.label_at_count} where id = ${clusterId} and label_at_count = ${m}`
    throw err
  }
}
