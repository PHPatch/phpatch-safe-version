-- A dated history of each plugin on each client site. When an agency moves to
-- another version, the database itself files the old choice here, so the record
-- can't be written or edited from outside.
create table public.moves (
  id           bigint generated always as identity primary key,
  owner_id     text not null,
  pick_id      bigint not null,
  version      text not null,
  known        text[] not null,
  chosen_at    timestamptz not null,
  until        timestamptz not null,
  next_version text not null,
  foreign key (pick_id, owner_id) references public.picks (id, owner_id) on delete cascade
);
create index moves_owner_idx on public.moves (owner_id);
create index moves_pick on public.moves (pick_id, owner_id);

-- One row for each agency that wants emails. Deleting the row turns them off.
create table public.alerts (
  owner_id text primary key default auth.uid() references auth."user"(id) on delete cascade,
  on_since timestamptz not null default now(),
  -- Goes in the email's "stop" link, so it works without signing in.
  stop     uuid not null unique default gen_random_uuid()
);
alter table public.changes add column emailed_at timestamptz;

alter table public.moves enable row level security;
alter table public.alerts enable row level security;
create policy moves_read on public.moves for select to authenticated using ((select auth.uid()) = owner_id);
create policy alerts_read on public.alerts for select to authenticated using ((select auth.uid()) = owner_id);
create policy alerts_on on public.alerts for insert to authenticated with check ((select auth.uid()) = owner_id);
create policy alerts_off on public.alerts for delete to authenticated using ((select auth.uid()) = owner_id);

revoke all on public.moves, public.alerts from anon, authenticated;
grant select on public.moves to authenticated;
grant select (owner_id, on_since), insert (owner_id), delete on public.alerts to authenticated;
grant select, delete on public.alerts to service_role;
grant update (emailed_at) on public.changes to service_role;

create function public.keep_history() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.chosen_at < old.chosen_at or new.chosen_at > now() + interval '1 day' then
    raise exception 'bad_date' using errcode = 'P0001';
  end if;
  -- The free plan's database is small, so one plugin can't fill it.
  if (select count(*) from public.moves where pick_id = old.id) >= 200 then
    raise exception 'too_many_moves' using errcode = 'P0001';
  end if;
  insert into public.moves (owner_id, pick_id, version, known, chosen_at, until, next_version)
  values (old.owner_id, old.id, old.version, old.known, old.chosen_at, new.chosen_at, new.version);
  return new;
end $$;
revoke execute on function public.keep_history() from public;
create trigger picks_history before update of version on public.picks
  for each row when (old.version is distinct from new.version) execute function public.keep_history();

-- What still has to be emailed: new holes in versions still in use, for agencies that
-- asked for alerts and confirmed their address. Only the server's own role may call it.
create function public.due_alerts() returns table (
  id bigint, email text, stop uuid, site text, plugin text, version text, target text,
  title text, score numeric, published date, link text
) language sql stable security definer set search_path = '' as $$
  select c.id, u.email::text, a.stop, s.name, p.name, c.version, c.target, c.title, c.score, c.published, c.link
  from public.alerts a
  join auth."user" u on u.id = a.owner_id and u."emailVerified"
  join public.changes c on c.owner_id = a.owner_id and c.emailed_at is null and c.found_at >= a.on_since
  join public.picks p on p.id = c.pick_id and p.version = c.version and not (c.hole = any (p.known))
  join public.sites s on s.id = p.site_id
  order by a.owner_id, s.name, p.name, c.published desc
  limit 2000
$$;
revoke execute on function public.due_alerts() from public;
grant execute on function public.due_alerts() to service_role;
