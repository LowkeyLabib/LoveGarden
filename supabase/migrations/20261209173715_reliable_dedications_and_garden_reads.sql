begin;

-- Keep the existing API addresses, with elevated implementations in the private schema.
alter function public.queue_boombox(text) set schema private;
alter function public.claim_boombox() set schema private;
alter function public.queue_mp3(text,text) set schema private;
create function public.queue_boombox(p_video text) returns void language sql security invoker set search_path='' as
  'select private.queue_boombox(p_video)';
create function public.claim_boombox() returns text language sql security invoker set search_path='' as
  'select private.claim_boombox()';
create function public.queue_mp3(p_path text,p_title text) returns void language sql security invoker set search_path='' as
  'select private.queue_mp3(p_path,p_title)';
-- A cached older client cannot acknowledge playback. Leave its song pending for the update.
create or replace function public.claim_mp3() returns jsonb language plpgsql security invoker set search_path='' as $$
begin
 if private.my_role() is distinct from 'CARETAKER' then raise exception 'Caretaker required'; end if;
 return null;
end $$;

alter table private.mp3_dedication add column lease uuid, add column lease_until timestamptz;
create or replace function private.queue_mp3(p_path text,p_title text) returns void language plpgsql security definer set search_path='' as $$
begin
 perform private.require_role('GARDENER');
 if not exists(select 1 from storage.objects where bucket_id='dedications' and name=p_path) then raise exception 'Upload missing'; end if;
 insert into private.mp3_dedication(slot,path,title,queued_at) values(true,p_path,trim(p_title),clock_timestamp())
 on conflict(slot) do update set path=excluded.path,title=excluded.title,queued_at=excluded.queued_at,lease=null,lease_until=null;
end $$;

create function private.reserve_mp3(p_token uuid) returns jsonb language plpgsql security definer set search_path='' as $$
declare song private.mp3_dedication%rowtype;
begin
 perform private.require_role('CARETAKER');
 if p_token is null then raise exception 'Playback token required'; end if;
 select d.* into song from private.mp3_dedication d join auth.sessions s
 on s.id=(auth.jwt()->>'session_id')::uuid and s.user_id=auth.uid() and s.created_at>d.queued_at
 where d.slot for update of d;
 if not found then return null; end if;
 if song.lease is distinct from p_token and song.lease_until>clock_timestamp() then
  return jsonb_build_object('retry_ms',ceil(extract(epoch from (song.lease_until-clock_timestamp()))*1000)+250);
 end if;
 update private.mp3_dedication set lease=p_token,lease_until=clock_timestamp()+interval '75 seconds' where slot;
 return jsonb_build_object('path',song.path,'title',song.title);
end $$;

create function private.ack_mp3(p_token uuid,p_path text) returns void language plpgsql security definer set search_path='' as $$
begin
 perform private.require_role('CARETAKER');
 delete from private.mp3_dedication where slot and lease=p_token and path=p_path;
end $$;
create function public.reserve_mp3(p_token uuid) returns jsonb language sql security invoker set search_path='' as 'select private.reserve_mp3(p_token)';
create function public.ack_mp3(p_token uuid,p_path text) returns void language sql security invoker set search_path='' as 'select private.ack_mp3(p_token,p_path)';

revoke all on function public.queue_boombox(text),public.claim_boombox(),public.queue_mp3(text,text),public.reserve_mp3(uuid),public.ack_mp3(uuid,text),private.reserve_mp3(uuid),private.ack_mp3(uuid,text) from public,anon;
grant execute on function public.queue_boombox(text),public.claim_boombox(),public.queue_mp3(text,text),public.reserve_mp3(uuid),public.ack_mp3(uuid,text),private.reserve_mp3(uuid),private.ack_mp3(uuid,text) to authenticated;

-- Evaluate expiry against the same database clock as placement protection.
create view public.garden_flowers with (security_invoker=true) as
 select * from public.seeds where removed_at is null and (opened_at is null or opened_at>now()-interval '2 minutes');
create view public.garden_gifts with (security_invoker=true) as
 select * from public.gifts where claimed_at is null or claimed_at>now()-interval '2 minutes';
grant select on public.garden_flowers,public.garden_gifts to anon,authenticated;
commit;
