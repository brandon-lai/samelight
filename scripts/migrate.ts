// Applies supabase/migrations/*.sql to a LOCAL Postgres, in order and once each, the way `supabase db push` applies
// them to the hosted project. Applied versions are tracked in supabase_migrations.schema_migrations, as the CLI
// does, so the public schema holds only the app's tables. The hosted database is migrated with `supabase db push`
// and never with this script, which refuses any host but this machine.
// Usage: DATABASE_URL=postgres://localhost/samelight npx tsx scripts/migrate.ts
import { readdirSync, readFileSync } from "node:fs"
import { join } from "node:path"

import { closeDb, db } from "@/lib/server/db"

export const MIGRATIONS_DIR = join(process.cwd(), "supabase", "migrations")

const LOCAL_HOSTS = new Set(["", "localhost", "127.0.0.1", "[::1]", "::1"])

/** Throws unless the URL points at a Postgres on this machine. Tests, fixtures and tuning never touch a hosted DB. */
export function assertLocalDatabase(url: string | undefined, purpose: string): string {
  if (!url) throw new Error(`${purpose} needs DATABASE_URL pointing at a local Postgres.`)
  const { hostname, pathname } = new URL(url)
  if (!LOCAL_HOSTS.has(hostname)) {
    throw new Error(`${purpose} only runs against a Postgres on this machine, not "${hostname}".`)
  }
  return decodeURIComponent(pathname.replace(/^\//, ""))
}

export async function migrate(): Promise<string[]> {
  assertLocalDatabase(process.env.DATABASE_URL, "scripts/migrate.ts (use `supabase db push` for the hosted database)")
  const sql = db()
  // Supabase keeps extensions in their own schema and puts it on every role's search_path. Mirror both here, so
  // the migrations and the app's bare ::vector casts resolve locally exactly as they do in production. The
  // database default covers connections opened from now on; the session setting covers this one.
  await sql`create schema if not exists extensions`
  await sql.unsafe(
    `do $$ begin execute format('alter database %I set search_path = "$user", public, extensions', current_database()); end $$`,
  )
  await sql.unsafe(`set search_path = "$user", public, extensions`)
  await sql`create schema if not exists supabase_migrations`
  await sql`
    create table if not exists supabase_migrations.schema_migrations (
      version text primary key,
      name text not null,
      applied_at timestamptz not null default now()
    )`
  const files = readdirSync(MIGRATIONS_DIR)
    .filter((f) => /^\d{14}_.+\.sql$/.test(f))
    .sort()
  const applied = new Set(
    (await sql<{ version: string }[]>`select version from supabase_migrations.schema_migrations`).map((r) => r.version),
  )
  const ran: string[] = []
  for (const file of files) {
    const [, version, name] = /^(\d{14})_(.+)\.sql$/.exec(file)!
    if (applied.has(version)) continue
    const body = readFileSync(join(MIGRATIONS_DIR, file), "utf8")
    await sql.begin(async (tx) => {
      await tx.unsafe(`set local search_path = "$user", public, extensions`)
      await tx.unsafe(body)
      await tx`insert into supabase_migrations.schema_migrations (version, name) values (${version}, ${name})`
    })
    ran.push(file)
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
