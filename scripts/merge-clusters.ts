// Folds one cluster into another by hand, for when two clusters turn out to be the same moment. Share links
// for the old cluster keep working through cluster_merges. Automatic re-clustering is Phase 2.
// Usage: npx tsx --env-file=.env.local scripts/merge-clusters.ts <from-id> <into-id>
import { mergeClusters, resolveCluster } from "@/lib/server/clusters"
import { closeDb, db } from "@/lib/server/db"

async function main() {
  const [from, into] = process.argv.slice(2).map(Number)
  if (!Number.isSafeInteger(from) || !Number.isSafeInteger(into)) {
    throw new Error("usage: merge-clusters.ts <from-id> <into-id>")
  }
  const sql = db()
  await mergeClusters(sql, from, into)
  console.log(`merged ${from} into ${into}; ${from} now resolves to ${await resolveCluster(sql, from)}`)
  await closeDb()
}

main().catch(async (err) => {
  console.error(err instanceof Error ? err.message : err)
  await closeDb()
  process.exit(1)
})
