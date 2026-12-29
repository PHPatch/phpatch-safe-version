-- An agency's client sites, the plugin versions it chose to stop at, and what
-- changed since. Every row belongs to one agency, and only that agency can read it.
create table public.sites (
  id         bigint generated always as identity primary key,
  owner_id   text not null default auth.uid() references auth."user"(id) on delete cascade,
  name       text not null check (length(btrim(name)) between 1 and 80),
  created_at timestamptz not null default now(),
  unique (id, owner_id)
);
create index sites_owner_idx on public.sites (owner_id);

create table public.picks (
  id         bigint generated always as identity primary key,
  owner_id   text not null default auth.uid(),
  site_id    bigint not null,
  slug       text not null check (length(slug) between 1 and 200),
  name       text not null check (length(name) between 1 and 300),
  version    text not null check (length(version) between 1 and 60),
  -- Holes already on record for this version when the agency chose it.
  known      text[] not null default '{}' check (cardinality(known) <= 500),
  chosen_at  timestamptz not null default now(),
  checked_at timestamptz,
  -- With the owner in the key, a pick can't point at another agency's site.
  foreign key (site_id, owner_id) references public.sites (id, owner_id) on delete cascade,
  unique (site_id, slug),
  unique (id, owner_id)
);
create index picks_owner_idx on public.picks (owner_id);

create table public.changes (
  id        bigint generated always as identity primary key,
  owner_id  text not null,
  pick_id   bigint not null,
  version   text not null,
  hole      text not null,
  title     text not null,
  score     numeric(3,1),
  published date,
  link      text not null,
  target    text,
  found_at  timestamptz not null default now(),
  foreign key (pick_id, owner_id) references public.picks (id, owner_id) on delete cascade,
  unique (pick_id, version, hole)
);
create index changes_owner_idx on public.changes (owner_id);

alter table public.sites enable row level security;
alter table public.picks enable row level security;
alter table public.changes enable row level security;

create policy sites_read on public.sites for select to authenticated using ((select auth.uid()) = owner_id);
create policy sites_add on public.sites for insert to authenticated with check ((select auth.uid()) = owner_id);
create policy sites_remove on public.sites for delete to authenticated using ((select auth.uid()) = owner_id);

create policy picks_read on public.picks for select to authenticated using ((select auth.uid()) = owner_id);
create policy picks_add on public.picks for insert to authenticated with check ((select auth.uid()) = owner_id);
create policy picks_change on public.picks for update to authenticated
  using ((select auth.uid()) = owner_id) with check ((select auth.uid()) = owner_id);
create policy picks_remove on public.picks for delete to authenticated using ((select auth.uid()) = owner_id);

-- Agencies read changes. Only the watcher, which runs on the server, writes them.
create policy changes_read on public.changes for select to authenticated using ((select auth.uid()) = owner_id);

revoke all on public.sites, public.picks, public.changes from anon, authenticated;
grant select, insert, delete on public.sites to authenticated;
grant select, insert, delete on public.picks to authenticated;
grant update (version, known, chosen_at) on public.picks to authenticated;
grant select on public.changes to authenticated;
grant select on public.picks to service_role;
grant update (checked_at) on public.picks to service_role;
grant select, insert on public.changes to service_role;
grant usage on all sequences in schema public to service_role;

-- The free plan's database is small, so one account can't fill it.
create function public.keep_small() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  -- One insert at a time for each owner, or two at once could both pass the count.
  perform pg_advisory_xact_lock(hashtextextended(new.owner_id, 0));
  if tg_table_name = 'sites' and (select count(*) from public.sites where owner_id = new.owner_id) >= 50 then
    raise exception 'too_many_sites' using errcode = 'P0001';
  elsif tg_table_name = 'picks' and (select count(*) from public.picks where owner_id = new.owner_id) >= 1000 then
    raise exception 'too_many_plugins' using errcode = 'P0001';
  end if;
  return new;
end $$;
revoke execute on function public.keep_small() from public;
create trigger sites_small before insert on public.sites for each row execute function public.keep_small();
create trigger picks_small before insert on public.picks for each row execute function public.keep_small();
