import { config, hasDatabase } from "@/lib/env"
import { db, type Sql } from "@/lib/server/db"
import { entriesOpen } from "@/lib/server/pipeline"
import { simulatedSnapshot } from "@/lib/sphere/simulated"
import { MIN_LABEL_MEMBERS, type Snapshot, type SphereState } from "@/lib/sphere/snapshot"

// Enough for the MVP's first months; past this, the smallest clusters drop out of the snapshot first.
const MAX_CLUSTERS = 60_000

export async function liveSnapshot(sql: Sql, unlockN: number, accepting = false): Promise<Snapshot> {
  const [rows, [counter]] = await Promise.all([
    sql<{ id: string; x: number; y: number; z: number; member_count: number; theme_id: number; label: string | null }[]>`
      select id, x, y, z, member_count, theme_id,
        case when label_public and member_count >= ${MIN_LABEL_MEMBERS} then label end as label
      from clusters
      where merged_into is null and member_count > 0
      order by member_count desc, id
      limit ${MAX_CLUSTERS}`,
    sql<{ value: string }[]>`select value from counters where name = 'accepted_total'`,
  ])
  const total = Number(counter?.value ?? 0)
  const id: number[] = []
  const dir: number[] = []
  const n: number[] = []
  const theme: number[] = []
  const label: (string | null)[] = []
  for (const r of rows) {
    id.push(Number(r.id))
    dir.push(+r.x.toFixed(4), +r.y.toFixed(4), +r.z.toFixed(4))
    n.push(r.member_count)
    theme.push(r.theme_id)
    label.push(r.label)
  }
  return {
    v: 1,
    mode: "live",
    accepting,
    generatedAt: new Date().toISOString(),
    total,
    unlockN,
    scoreVisible: total >= unlockN,
    minLabelMembers: MIN_LABEL_MEMBERS,
    clusters: { id, dir, n, theme, label },
  }
}

/**
 * Live data when a database exists, the labelled simulation when it doesn't. Never a mix of the two: with a
 * database but no models yet, the sphere shows the real entries (none, at first) and the client runs previews.
 */
export async function getSnapshot(): Promise<Snapshot> {
  const cfg = config()
  if (!hasDatabase()) return simulatedSnapshot(cfg.scoreUnlockN)
  return liveSnapshot(db(), cfg.scoreUnlockN, entriesOpen(cfg))
}

/** The same state the snapshot will report, for server-rendered pages to start in before it loads. */
export function currentState(): SphereState {
  if (!hasDatabase()) return "simulated"
  return entriesOpen(config()) ? "open" : "preview"
}
