-- Every read and write goes through Same Light's own server routes, which connect as the table owner and so are
-- not subject to row-level security. Nothing is meant to be reachable through Supabase's Data API with the
-- public anon key, so every table gets RLS with one policy that matches no row, and the API roles lose their
-- grants as a second lock. A new table needs the same three lines; tests/integration checks that none is missing.
alter table themes enable row level security;
alter table clusters enable row level security;
alter table cluster_merges enable row level security;
alter table submissions enable row level security;
alter table rate_limits enable row level security;
alter table counters enable row level security;

create policy "server routes only" on themes for all to public using (false) with check (false);
create policy "server routes only" on clusters for all to public using (false) with check (false);
create policy "server routes only" on cluster_merges for all to public using (false) with check (false);
create policy "server routes only" on submissions for all to public using (false) with check (false);
create policy "server routes only" on rate_limits for all to public using (false) with check (false);
create policy "server routes only" on counters for all to public using (false) with check (false);

-- The anon and authenticated roles exist only on Supabase, so a plain local Postgres skips this block.
do $$
begin
  if exists (select 1 from pg_roles where rolname = 'anon') and exists (select 1 from pg_roles where rolname = 'authenticated') then
    revoke all on all tables in schema public from anon, authenticated;
    revoke all on all sequences in schema public from anon, authenticated;
    revoke all on all functions in schema public from anon, authenticated;
    alter default privileges in schema public revoke all on tables from anon, authenticated;
    alter default privileges in schema public revoke all on sequences from anon, authenticated;
    alter default privileges in schema public revoke all on functions from anon, authenticated;
  end if;
end
$$;
