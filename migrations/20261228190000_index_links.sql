-- Deleting a site or a plugin looks up its rows by these columns.
create index picks_site on public.picks (site_id, owner_id);
create index changes_pick on public.changes (pick_id, owner_id);
