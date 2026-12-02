// The weekly review the PRD's false-reject metric needs: a random sample of recent entries, decrypted for
// the operator who holds RAW_TEXT_KEY, as JSON lines. Only for that review and for abuse reports; nothing
// here is ever shown to another visitor. Held entries never appear, because their words were never stored,
// and anything older than 30 days is already gone (the retention job).
// Usage: npx tsx --env-file=.env.local scripts/review-sample.ts [--outcome rejected|accepted] [--days 7] [--limit 100]
import { decryptRaw, rawTextKey } from "@/lib/server/crypto"
import { closeDb, db } from "@/lib/server/db"

function arg(name: string, fallback: string): string {
  const i = process.argv.indexOf(`--${name}`)
  return i > 0 && process.argv[i + 1] ? process.argv[i + 1] : fallback
}

async function main() {
  const outcome = arg("outcome", "rejected")
  if (outcome !== "rejected" && outcome !== "accepted") throw new Error("--outcome is rejected or accepted")
  const days = Number(arg("days", "7"))
  const limit = Number(arg("limit", "100"))
  if (!Number.isFinite(days) || days <= 0 || !Number.isSafeInteger(limit) || limit <= 0) {
    throw new Error("--days and --limit must be positive numbers")
  }
  if (!process.env.RAW_TEXT_KEY) throw new Error("RAW_TEXT_KEY is not set")
  const key = rawTextKey(process.env.RAW_TEXT_KEY)
  const sql = db()
  const rows = await sql<{ id: string; created_at: Date; reason: string | null; canonical_specific: string | null; raw_text: Buffer }[]>`
    select id, created_at, reason, canonical_specific, raw_text
    from submissions
    where outcome = ${outcome} and raw_text is not null and created_at > now() - make_interval(days => ${days})
    order by random()
    limit ${limit}`
  for (const r of rows) {
    console.log(
      JSON.stringify({
        id: Number(r.id),
        at: r.created_at.toISOString(),
        reason: r.reason,
        canonical: r.canonical_specific,
        text: decryptRaw(r.raw_text, key),
      }),
    )
  }
  console.error(`${rows.length} ${outcome} entries from the last ${days} days`)
  await closeDb()
}

main().catch(async (err) => {
  console.error(err instanceof Error ? err.message : err)
  await closeDb()
  process.exit(1)
})
