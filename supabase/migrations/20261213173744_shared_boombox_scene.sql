begin;

-- This row contains scenery state only. All audio details stay in private history.
create table public.boombox_scene (
 slot boolean primary key default true check(slot),
 dedication_id uuid,
 playing boolean not null default false,
 expires_at timestamptz
);
insert into public.boombox_scene default values;
alter table public.boombox_scene enable row level security;
revoke all on public.boombox_scene from public,anon,authenticated;
grant select on public.boombox_scene to anon,authenticated;
create policy public_boombox_scenery on public.boombox_scene for select to anon,authenticated using (true);
do $$
begin
 if exists(select 1 from pg_publication where pubname='supabase_realtime') then
  alter publication supabase_realtime add table public.boombox_scene;
 end if;
end $$;

alter table private.boombox_history
 add column scene_sequence integer not null default 0,
 add column scene_position_ms integer,
 add column scene_duration_ms integer,
 add column scene_sampled_at timestamptz;

create function private.publish_boombox_scene(
 p_id uuid,p_token uuid,p_sequence integer,p_playing boolean,p_position_ms integer,p_duration_ms integer
) returns boolean language plpgsql security definer set search_path='' as $$
declare entry private.boombox_history%rowtype; scene public.boombox_scene%rowtype; stamp timestamptz;
begin
 perform private.require_role('CARETAKER');
 if p_sequence is null or p_sequence<1 or p_playing is null or p_position_ms is null
    or p_duration_ms is null or p_position_ms<0 or p_duration_ms<1
    or p_position_ms>p_duration_ms then return false; end if;
 if exists (select 1 from public.game_clock where no_data_mode) then return false; end if;
 -- Lock in the same order as completion. An old sample cannot reverse a pause
 -- or overwrite the scene from a newer authorized dedication.
 select * into entry from private.boombox_history
 where dedication_id=p_id and start_token=p_token for update;
 if not found or entry.finished_at is not null or entry.protected_until<=clock_timestamp()
    or entry.scene_sequence>=p_sequence then return false; end if;
 select * into scene from public.boombox_scene where slot for update;
 if scene.dedication_id<>p_id and exists (
  select 1 from private.boombox_history h
  where h.dedication_id=scene.dedication_id and h.authorized_at>entry.authorized_at
 ) then return false; end if;
 stamp:=clock_timestamp();
 update private.boombox_history set scene_sequence=p_sequence,scene_sampled_at=stamp,
  scene_position_ms=p_position_ms,scene_duration_ms=p_duration_ms where id=entry.id;
 update public.boombox_scene set dedication_id=p_id,playing=p_playing,expires_at=stamp+interval '35 seconds' where slot;
 return true;
end $$;

create function private.close_boombox_scene() returns trigger language plpgsql security invoker set search_path='' as $$
begin
 -- A close from an older song never dismisses a newer one.
 update public.boombox_scene set playing=false,expires_at=null where dedication_id=new.dedication_id;
 return null;
end $$;
revoke all on function private.close_boombox_scene() from public,anon,authenticated;
create trigger close_finished_boombox after update of finished_at on private.boombox_history
 for each row when(old.finished_at is null and new.finished_at is not null) execute function private.close_boombox_scene();

create function private.listen_to_dedication(p_id uuid) returns jsonb
language plpgsql security definer set search_path='' as $$
declare stamp timestamptz:=clock_timestamp();
begin
 perform private.require_role('GARDENER');
 if exists (select 1 from public.game_clock where no_data_mode) then return null; end if;
 return (
  select jsonb_build_object('path',h.path,'title',h.title,'playing',s.playing,
   'position_ms',least(h.scene_duration_ms,h.scene_position_ms+case when s.playing
    then greatest(0,extract(epoch from (stamp-h.scene_sampled_at))*1000)::integer else 0 end),
   'duration_ms',h.scene_duration_ms)
  from public.boombox_scene s join private.boombox_history h on h.dedication_id=s.dedication_id
  where s.dedication_id=p_id and s.expires_at>stamp and h.finished_at is null
 );
end $$;

create function public.publish_boombox_scene(
 p_id uuid,p_token uuid,p_sequence integer,p_playing boolean,p_position_ms integer,p_duration_ms integer
) returns boolean language sql security invoker set search_path='' as
 'select private.publish_boombox_scene(p_id,p_token,p_sequence,p_playing,p_position_ms,p_duration_ms)';
create function public.listen_to_dedication(p_id uuid) returns jsonb language sql security invoker set search_path='' as
 'select private.listen_to_dedication(p_id)';
revoke all on function public.publish_boombox_scene(uuid,uuid,integer,boolean,integer,integer),
 private.publish_boombox_scene(uuid,uuid,integer,boolean,integer,integer),
 public.listen_to_dedication(uuid),private.listen_to_dedication(uuid) from public,anon;
grant execute on function public.publish_boombox_scene(uuid,uuid,integer,boolean,integer,integer),
 private.publish_boombox_scene(uuid,uuid,integer,boolean,integer,integer),
 public.listen_to_dedication(uuid),private.listen_to_dedication(uuid) to authenticated;

commit;
