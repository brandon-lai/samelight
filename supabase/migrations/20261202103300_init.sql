-- Same Light, initial schema. The PRD's four tables (themes, clusters, cluster_merges, submissions), plus
-- two operational ones: rate_limits (the PRD suggests Upstash; Postgres does the job at MVP scale) and
-- counters (N, the live total, read on every submission).
--
-- pgvector lives in the "extensions" schema, as Supabase recommends, never in public. The types below are
-- schema-qualified so this file applies the same way whatever the session's search_path is; the app's queries
-- use bare ::vector and <=>, which resolve because "extensions" is on the search_path (Supabase sets that for
-- its roles, and scripts/migrate.ts sets it on local databases).
create schema if not exists extensions;
create extension if not exists vector with schema extensions;

create table themes (
  id smallint primary key,
  slug text not null unique,
  name text not null,
  family text not null,
  x real not null,
  y real not null,
  z real not null
);

create table clusters (
  id bigint generated always as identity primary key,
  theme_id smallint not null references themes (id),
  centroid extensions.vector(1024) not null,
  member_count integer not null default 0 check (member_count >= 0),
  -- A unit direction. Depth comes from member_count and N at draw time, so it never goes stale.
  x real not null,
  y real not null,
  z real not null,
  label text,
  -- True only after the label passed moderation a second time. Public reads also require 5+ members.
  label_public boolean not null default false,
  label_at_count integer,
  label_updated_at timestamptz,
  merged_into bigint references clusters (id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index clusters_centroid_hnsw on clusters using hnsw (centroid extensions.vector_cosine_ops) where merged_into is null;
create index clusters_live_size on clusters (member_count desc) where merged_into is null;

create table cluster_merges (
  old_cluster_id bigint primary key references clusters (id),
  new_cluster_id bigint not null references clusters (id),
  merged_at timestamptz not null default now(),
  check (old_cluster_id <> new_cluster_id)
);

create table submissions (
  id bigint generated always as identity primary key,
  -- Only accepted entries get a share link.
  share_id text unique,
  -- HMAC of a random per-browser cookie. Never a fingerprint.
  device_hash bytea not null,
  -- HMAC of (UTC day, address) with a server secret. The address itself is never stored.
  ip_hash bytea not null,
  -- AES-256-GCM ciphertext, cleared after 30 days by the retention job. Never stored for held entries.
  raw_text bytea,
  canonical_specific text,
  canonical_broad text,
  embedding extensions.vector(1024),
  cluster_id bigint references clusters (id),
  outcome text not null check (outcome in ('accepted', 'held', 'rejected')),
  reason text,
  flags jsonb not null default '{}'::jsonb,
  tags jsonb not null default '{}'::jsonb,
  language text,
  -- False for burst entries: they land, but don't add to member_count or N.
  counted boolean not null default false,
  score_at_submit smallint check (score_at_submit between 0 and 100),
  n_at_submit integer,
  total_at_submit integer,
  created_at timestamptz not null default now(),
  check (outcome = 'accepted' or (share_id is null and cluster_id is null and score_at_submit is null and counted = false)),
  check (outcome <> 'held' or (raw_text is null and canonical_specific is null and embedding is null))
);

create index submissions_cluster on submissions (cluster_id) where outcome = 'accepted';
create index submissions_ip_cluster on submissions (ip_hash, cluster_id) where outcome = 'accepted';
create index submissions_device_cluster on submissions (device_hash, cluster_id) where outcome = 'accepted';
create index submissions_raw_created on submissions (created_at) where raw_text is not null;

create table rate_limits (
  key_hash bytea not null,
  day date not null,
  kind text not null,
  count integer not null default 0 check (count >= 0),
  primary key (key_hash, day, kind)
);

create table counters (
  name text primary key,
  value bigint not null default 0
);

insert into counters (name, value) values ('accepted_total', 0);
