-- "Swing together": either of them taps the garden swing, and both characters go and ride it
-- for a while, on every phone at once. Additive only: one new single-row table that the garden
-- reads (like boombox_scene), written only through public.swing_together().
-- Undo with supabase/rollbacks/20261216150000_swing_together.sql.
begin;

create table public.swing_scene (
 slot boolean primary key default true check(slot),
 decoration uuid,
 started_at timestamptz
);
insert into public.swing_scene default values;
alter table public.swing_scene enable row level security;
revoke all on public.swing_scene from public,anon,authenticated;
grant select on public.swing_scene to anon,authenticated;
create policy public_swing_scene on public.swing_scene for select to anon,authenticated using (true);

create function private.swing_together(p_decoration uuid) returns timestamptz
language plpgsql security definer set search_path='' as $$
declare
 scene public.swing_scene%rowtype;
 stamp timestamptz:=clock_timestamp();
begin
 if auth.uid() is null or private.my_role() is null then
  raise exception 'Only Labib and Mehezad can swing together' using errcode='42501';
 end if;
 if exists (select 1 from public.game_clock where no_data_mode) then return null; end if;
 if not exists (select 1 from public.decorations where inventory_id=p_decoration and catalog_id='garden-swing') then
  raise exception 'That swing is not in the garden' using errcode='22023';
 end if;
 select * into scene from public.swing_scene where slot for update;
 -- A ride under way carries on: asking again does not start it over.
 if scene.started_at is not null and scene.started_at+interval '45 seconds'>stamp then return scene.started_at; end if;
 -- Start a moment from now, so both phones hear of it before the two of them set off.
 update public.swing_scene set decoration=p_decoration,started_at=stamp+interval '1.5 seconds' where slot
 returning started_at into stamp;
 return stamp;
end $$;
create function public.swing_together(p_decoration uuid) returns timestamptz
language sql security invoker set search_path='' as $$select private.swing_together(p_decoration)$$;
revoke all on function private.swing_together(uuid), public.swing_together(uuid) from public, anon;
grant execute on function private.swing_together(uuid), public.swing_together(uuid) to authenticated;

do $$ begin
 if exists(select 1 from pg_publication where pubname='supabase_realtime') then
  alter publication supabase_realtime add table public.swing_scene;
 end if;
end $$;

commit;
