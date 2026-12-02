// Applies db/migrations/*.sql in order, once each, then upserts the theme rows from lib/sphere/themes.ts.
// Usage: DATABASE_URL=postgres://… npx tsx scripts/migrate.ts
import { readdirSync, readFileSync } from "node:fs"
import { join } from "node:path"

import { closeDb, db } from "@/lib/server/db"
import { THEME_ANCHORS, THEMES } from "@/lib/sphere/themes"

export async function migrate(): Promise<string[]> {
  const sql = db()
  await sql`create table if not exists schema_migrations (name text primary key, applied_at timestamptz not null default now())`
  const dir = join(process.cwd(), "db", "migrations")
  const files = readdirSync(dir).filter((f) => f.endsWith(".sql")).sort()
  const applied = new Set((await sql<{ name: string }[]>`select name from schema_migrations`).map((r) => r.name))
  const ran: string[] = []
  for (const file of files) {
    if (applied.has(file)) continue
    const body = readFileSync(join(dir, file), "utf8")
    await sql.begin(async (tx) => {
      await tx.unsafe(body)
      await tx`insert into schema_migrations (name) values (${file})`
    })
    ran.push(file)
  }
  for (const [i, t] of THEMES.entries()) {
    const [x, y, z] = THEME_ANCHORS[i]
    await sql`
      insert into themes (id, slug, name, family, x, y, z)
      values (${i}, ${t.slug}, ${t.name}, ${t.family}, ${x}, ${y}, ${z})
      on conflict (id) do update set slug = excluded.slug, name = excluded.name, family = excluded.family,
        x = excluded.x, y = excluded.y, z = excluded.z`
  }
  return ran
}

async function main() {
  const ran = await migrate()
  console.log(ran.length ? `applied ${ran.join(", ")}` : "schema up to date")
  await closeDb()
}

if (process.argv[1]?.endsWith("migrate.ts")) {
  main().catch(async (err) => {
    console.error(err)
    await closeDb()
    process.exit(1)
  })
}
