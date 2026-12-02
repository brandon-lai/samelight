// The sphere snapshot: one fetch draws the whole sphere. Columnar so a few thousand clusters stay small.
export type SphereMode = "live" | "simulated"

export type Snapshot = {
  v: 1
  mode: SphereMode
  /**
   * Whether this deployment takes real entries right now (a database, its secrets and usable models). When
   * false the client runs a local preview and never sends anyone's words. Always false for the simulation.
   */
  accepting: boolean
  generatedAt: string
  /** N: total accepted entries. */
  total: number
  unlockN: number
  scoreVisible: boolean
  minLabelMembers: number
  clusters: {
    id: number[]
    /** Flat unit directions, x y z per cluster, rounded to 4 decimals. */
    dir: number[]
    n: number[]
    theme: number[]
    /** Public label, only for clusters with 5+ members whose label passed moderation again. */
    label: (string | null)[]
  }
}

export type ClusterView = {
  id: number
  dir: [number, number, number]
  n: number
  theme: number
  label: string | null
}

export function clusterAt(s: Snapshot, i: number): ClusterView {
  const c = s.clusters
  return {
    id: c.id[i],
    dir: [c.dir[i * 3], c.dir[i * 3 + 1], c.dir[i * 3 + 2]],
    n: c.n[i],
    theme: c.theme[i],
    label: c.label[i],
  }
}

export function findCluster(s: Snapshot, id: number): number {
  return s.clusters.id.indexOf(id)
}

export const MIN_LABEL_MEMBERS = 5

/**
 * How the sphere is running: the labelled simulation (no database), the real sphere with entries not open yet
 * (a database but no models, so the box runs local previews), or open for real entries.
 */
export type SphereState = "simulated" | "preview" | "open"

export function sphereState(s: Pick<Snapshot, "mode" | "accepting">): SphereState {
  return s.mode === "simulated" ? "simulated" : s.accepting ? "open" : "preview"
}
