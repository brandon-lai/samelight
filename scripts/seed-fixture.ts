// A local fixture for screenshots and manual checks: about 12,000 accepted entries in a power-law, so the
// score is unlocked (N >= 10,000) and labels, hover and deep links have something real to show. It refuses
// to run unless the database is on this machine and its name ends in "_fixture", so it can never write into a
// real Same Light database.
// Usage: DATABASE_URL=postgres://localhost/samelight_fixture npx tsx --env-file=.env.local scripts/seed-fixture.ts
import { randomBytes } from "node:crypto"

import { config } from "@/lib/env"
import { gaussian, mulberry32 } from "@/lib/prng"
import { uniquenessScore } from "@/lib/score"
import { labelMilestone } from "@/lib/server/clusters"
import { newShareId } from "@/lib/server/crypto"
import { closeDb, db, toVector } from "@/lib/server/db"
import { getModels } from "@/lib/server/models"
import { clusterDirection } from "@/lib/sphere/layout"
import { THEMES, themeIndex } from "@/lib/sphere/themes"

import { assertLocalDatabase, migrate } from "./migrate"

type Named = { canonical: string; label: string | null; theme: string; size: number; isPublic?: boolean }

const NAMED: Named[] = [
  { canonical: "Got lost in an unfamiliar city.", label: "Gotten lost in an unfamiliar city", theme: "lost", size: 1400 },
  { canonical: "Fell asleep in class.", label: "Fallen asleep in class", theme: "school", size: 1100 },
  { canonical: "Locked the keys inside the car.", label: "Locked the keys inside the car", theme: "mishaps", size: 800 },
  { canonical: "Learned to ride a bike from a parent.", label: "Learned to ride a bike from a parent", theme: "childhood", size: 650 },
  { canonical: "Woke up with a jolt from a dream of falling.", label: "Woken up from a dream of falling", theme: "sleep", size: 520 },
  { canonical: "Sent a message to the wrong person.", label: "Sent a message to the wrong person", theme: "mishaps", size: 430 },
  { canonical: "Waved back at someone who was waving at someone else.", label: "Waved back at someone waving at someone else", theme: "mishaps", size: 380 },
  { canonical: "Saw snow for the first time.", label: "Seen snow for the first time", theme: "firsts", size: 300 },
  { canonical: "Cried at a movie in a theater.", label: "Cried at a movie in a theater", theme: "wonder", size: 250 },
  { canonical: "Got a first paycheck.", label: "Gotten a first paycheck", theme: "work", size: 210 },
  { canonical: "Moved away from a hometown.", label: "Moved away from home", theme: "moving", size: 180 },
  { canonical: "Lost a grandparent as a child.", label: "Lost a grandparent as a child", theme: "grandparents", size: 160 },
  { canonical: "Was walked home by a stranger after getting lost.", label: "Been walked home by a stranger", theme: "kindness", size: 140 },
  { canonical: "Burned a meal while cooking for someone special.", label: "Burned a meal cooked for someone special", theme: "food", size: 120 },
  { canonical: "Forgot lines on stage.", label: "Forgotten lines on stage", theme: "music", size: 95 },
  { canonical: "Missed a flight.", label: "Missed a flight", theme: "travel", size: 90 },
  { canonical: "Adopted a dog from a shelter.", label: "Adopted a dog from a shelter", theme: "animals", size: 80 },
  { canonical: "Learned to swim as an adult.", label: "Learned to swim as an adult", theme: "learning", size: 64 },
  { canonical: "Quit a job without another one lined up.", label: "Quit a job with nothing lined up", theme: "career", size: 55 },
  { canonical: "Laughed at a funeral.", label: "Laughed at a funeral", theme: "loss", size: 48 },
  { canonical: "Got a tattoo on a whim.", label: "Gotten a tattoo on a whim", theme: "body", size: 40 },
  { canonical: "Met a partner online.", label: "Met a partner online", theme: "romance", size: 36 },
  { canonical: "Ran a marathon.", label: "Run a marathon", theme: "achievement", size: 30 },
  { canonical: "Got stuck in an elevator.", label: "Been stuck in an elevator", theme: "danger", size: 26 },
  { canonical: "Saw the northern lights.", label: "Seen the northern lights", theme: "wonder", size: 22 },
  { canonical: "Broke an arm falling out of a tree as a child.", label: "Broken an arm falling out of a tree", theme: "injury", size: 19 },
  { canonical: "Was the only guest who showed up to a party.", label: "Been the only guest to show up", theme: "friendship", size: 16 },
  { canonical: "Proposed and heard yes.", label: "Proposed and heard yes", theme: "commitment", size: 14 },
  { canonical: "Saw a whale from a ferry.", label: "Seen a whale from a ferry", theme: "nature", size: 12, isPublic: false },
  { canonical: "Won a scholarship.", label: "Won a scholarship", theme: "achievement", size: 12 },
  { canonical: "Lost a wallet abroad and got it back.", label: "Lost a wallet abroad and gotten it back", theme: "travel", size: 10 },
  { canonical: "Sang karaoke alone in front of strangers.", label: "Sung karaoke alone for strangers", theme: "music", size: 9 },
  { canonical: "Grew a garden from seed.", label: "Grown a garden from seed", theme: "nature", size: 8 },
  { canonical: "Found a message in a bottle.", label: "Found a message in a bottle", theme: "wonder", size: 7 },
  { canonical: "Taught a parent to use a smartphone.", label: "Taught a parent to use a smartphone", theme: "parents", size: 6 },
  { canonical: "Was mistaken for someone famous.", label: "Been mistaken for someone famous", theme: "mishaps", size: 5 },
  // Under five: no public label, whatever the model wrote.
  { canonical: "Helped deliver a baby in a car.", label: null, theme: "parenthood", size: 4 },
]

const TAIL_CLUSTERS = 3500

function unit(v: number[]): number[] {
  const l = Math.hypot(...v) || 1
  return v.map((x) => x / l)
}

async function main() {
  const name = assertLocalDatabase(process.env.DATABASE_URL, "The fixture seeder")
  if (!name.endsWith("_fixture")) throw new Error(`refusing: the database name must end in _fixture (got "${name}")`)
  await migrate()
  const sql = db()
  const [{ count }] = await sql<{ count: number }[]>`select count(*)::int as count from submissions`
  if (count > 0) throw new Error("refusing: the fixture database already has submissions (drop and recreate it)")

  const models = getModels(config())
  if (!models) throw new Error("no model provider configured")
  const embedded = await models.embed(NAMED.map((m) => m.canonical))
  const rand = mulberry32(20261202)

  type C = { canonical: string; theme: number; size: number; embedding: number[]; label: string | null; isPublic: boolean }
  const clusters: C[] = NAMED.map((m, i) => ({
    canonical: m.canonical,
    theme: themeIndex(m.theme),
    size: m.size,
    embedding: embedded.value[i],
    label: m.label,
    isPublic: m.label !== null && m.size >= 5 && m.isPublic !== false,
  }))
  for (let i = 0; i < TAIL_CLUSTERS; i++) {
    const u = rand()
    const size = u < 0.7 ? 1 : u < 0.9 ? 2 : u < 0.97 ? 3 : 4
    clusters.push({
      canonical: `Fixture moment ${i + 1}.`,
      theme: Math.floor(rand() * THEMES.length),
      size,
      embedding: unit(Array.from({ length: 1024 }, () => gaussian(rand))),
      label: null,
      isPublic: false,
    })
  }

  const ids: number[] = []
  for (let i = 0; i < clusters.length; i += 200) {
    const batch = clusters.slice(i, i + 200).map((c) => {
      const d = clusterDirection(c.theme, c.embedding, c.canonical)
      return {
        theme_id: c.theme,
        centroid: toVector(c.embedding),
        member_count: c.size,
        x: d[0],
        y: d[1],
        z: d[2],
        label: c.label,
        label_public: c.isPublic,
        label_at_count: c.label ? labelMilestone(c.size) : null,
      }
    })
    const rows = await sql<{ id: string }[]>`insert into clusters ${sql(batch)} returning id`
    ids.push(...rows.map((r) => Number(r.id)))
  }

  // Entries arrive in a random order over the last 20 days; each one's score is frozen at its own n and N.
  const order: number[] = []
  clusters.forEach((c, i) => {
    for (let k = 0; k < c.size; k++) order.push(i)
  })
  for (let i = order.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1))
    ;[order[i], order[j]] = [order[j], order[i]]
  }
  const total = order.length
  const seen = new Array<number>(clusters.length).fill(0)
  const start = Date.now() - 20 * 86_400_000
  const unlockN = config().scoreUnlockN
  const subs = order.map((ci, k) => {
    const n = ++seen[ci]
    const N = k + 1
    return {
      share_id: newShareId(),
      device_hash: randomBytes(32),
      ip_hash: randomBytes(32),
      canonical_specific: clusters[ci].canonical,
      canonical_broad: clusters[ci].canonical,
      cluster_id: ids[ci],
      outcome: "accepted",
      flags: sql.json({ early_light: N < unlockN, fixture: true }),
      tags: sql.json({ theme: THEMES[clusters[ci].theme].slug }),
      language: "en",
      counted: true,
      score_at_submit: uniquenessScore(Math.min(n, N), N),
      n_at_submit: n,
      total_at_submit: N,
      created_at: new Date(start + (k / total) * 20 * 86_400_000),
    }
  })
  for (let i = 0; i < subs.length; i += 2000) {
    await sql`insert into submissions ${sql(subs.slice(i, i + 2000))}`
  }
  await sql`update counters set value = ${total} where name = 'accepted_total'`
  console.log(JSON.stringify({ clusters: clusters.length, entries: total, unlockN }))
  await closeDb()
}

main().catch(async (err) => {
  console.error(err instanceof Error ? err.message : err)
  await closeDb()
  process.exit(1)
})
