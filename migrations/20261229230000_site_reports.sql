-- A client site can report its own plugin versions. Its key can do that and nothing
-- else: it can't read anything, and it can't touch another site.
create table public.feeds (
  site_id  bigint primary key,
  owner_id text not null default auth.uid(),
  key      uuid not null unique default gen_random_uuid(),
  made_at  timestamptz not null default now(),
  tried_at timestamptz,
  -- The last report that was saved, and how many of its plugins no source knows.
  last_at  timestamptz,
  skipped  int not null default 0,
  foreign key (site_id, owner_id) references public.sites (id, owner_id) on delete cascade
);
create index feeds_owner_idx on public.feeds (owner_id);
alter table public.feeds enable row level security;
create policy feeds_read on public.feeds for select to authenticated using ((select auth.uid()) = owner_id);
create policy feeds_on on public.feeds for insert to authenticated with check ((select auth.uid()) = owner_id);
create policy feeds_off on public.feeds for delete to authenticated using ((select auth.uid()) = owner_id);
revoke all on public.feeds from anon, authenticated;
grant select, insert (site_id), delete on public.feeds to authenticated;

-- by_site: the site itself reported this version, nobody typed it. gone_at: a report no longer had it.
alter table public.picks add column by_site boolean not null default false, add column gone_at timestamptz;
alter table public.moves add column by_site boolean not null default false;
-- An agency can't mark its own typing as a report from the site.
revoke insert on public.picks from authenticated;
grant insert (site_id, slug, name, version, known, chosen_at) on public.picks to authenticated;

create or replace function public.keep_history() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.chosen_at < old.chosen_at or new.chosen_at > now() + interval '1 day' then
    raise exception 'bad_date' using errcode = 'P0001';
  end if;
  -- The free plan's database is small, so one plugin can't fill it.
  if (select count(*) from public.moves where pick_id = old.id) >= 200 then
    raise exception 'too_many_moves' using errcode = 'P0001';
  end if;
  insert into public.moves (owner_id, pick_id, version, known, chosen_at, until, next_version, by_site)
  values (old.owner_id, old.id, old.version, old.known, old.chosen_at, coalesce(old.gone_at, new.chosen_at), new.version, old.by_site);
  -- Only a site's report runs without a signed-in user.
  if auth.uid() is not null then new.by_site := false; end if;
  return new;
end $$;
drop trigger picks_history on public.picks;
create trigger picks_history before update of version on public.picks
  for each row when (old.version is distinct from new.version or (old.gone_at is not null and new.gone_at is null))
  execute function public.keep_history();

-- Starts a report: checks the key and allows one every 20 seconds. Null means no such key.
create function public.open_report(report_key uuid) returns text language plpgsql security definer set search_path = '' as $$
begin
  update public.feeds set tried_at = now() where key = report_key and (tried_at is null or tried_at < now() - interval '20 seconds');
  if found then return 'ok'; end if;
  if exists (select 1 from public.feeds where key = report_key) then return 'wait'; end if;
  return null;
end $$;

-- Saves a report in one go. plugins: what was matched and checked. present: every plugin
-- folder in the report, so one that couldn't be checked isn't taken for removed.
create function public.file_report(report_key uuid, plugins jsonb, present text[], unmatched int) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  f public.feeds; p public.picks; r record;
  added int := 0; moved int := 0; removed int := 0;
begin
  select * into f from public.feeds where key = report_key for update;
  if not found then raise exception 'no_such_key' using errcode = 'P0001'; end if;
  if coalesce(cardinality(present), 0) = 0 then raise exception 'empty_report' using errcode = 'P0001'; end if;
  for r in select * from jsonb_to_recordset(plugins) as x(slug text, name text, version text) loop
    select * into p from public.picks where site_id = f.site_id and slug = r.slug for update;
    if not found then
      insert into public.picks (owner_id, site_id, slug, name, version, by_site)
      values (f.owner_id, f.site_id, r.slug, r.name, r.version, true);
      added := added + 1;
    elsif p.version <> r.version or p.gone_at is not null then
      update public.picks set version = r.version, known = '{}', by_site = true, gone_at = null,
        chosen_at = greatest(now(), p.chosen_at), checked_at = null where id = p.id;
      moved := moved + 1;
    end if;
  end loop;
  update public.picks set gone_at = greatest(now(), chosen_at)
    where site_id = f.site_id and gone_at is null and not (slug = any (present));
  get diagnostics removed = row_count;
  update public.feeds set last_at = now(), skipped = unmatched where key = report_key;
  return jsonb_build_object('site', f.site_id, 'name', (select name from public.sites where id = f.site_id),
    'added', added, 'moved', moved, 'removed', removed);
end $$;
revoke execute on function public.open_report(uuid), public.file_report(uuid, jsonb, text[], int) from public;
grant execute on function public.open_report(uuid), public.file_report(uuid, jsonb, text[], int) to service_role;

-- Plugins that are gone need no email. fresh: the hole came out after the version was chosen or reported.
drop function public.due_alerts();
create function public.due_alerts() returns table (
  id bigint, email text, stop uuid, site text, plugin text, version text, target text,
  title text, score numeric, published date, link text, fresh boolean
) language sql stable security definer set search_path = '' as $$
  select c.id, u.email::text, a.stop, s.name, p.name, c.version, c.target, c.title, c.score, c.published, c.link,
    not p.by_site or c.published >= p.chosen_at::date
  from public.alerts a
  join auth."user" u on u.id = a.owner_id and u."emailVerified"
  join public.changes c on c.owner_id = a.owner_id and c.emailed_at is null and c.found_at >= a.on_since
  join public.picks p on p.id = c.pick_id and p.version = c.version and p.gone_at is null and not (c.hole = any (p.known))
  join public.sites s on s.id = p.site_id
  order by a.owner_id, s.name, p.name, c.published
  limit 2000
$$;
revoke execute on function public.due_alerts() from public;
grant execute on function public.due_alerts() to service_role;
