begin;
create table private.boombox (slot boolean primary key check(slot), video text not null check(video ~ '^[A-Za-z0-9_-]{11}$'), queued_at timestamptz not null);
alter table private.boombox enable row level security;
revoke all on private.boombox from public,anon,authenticated;
create function public.queue_boombox(p_video text) returns void language plpgsql security definer set search_path='' as $$
begin
 perform private.require_role('GARDENER');
 insert into private.boombox values(true,p_video,clock_timestamp()) on conflict(slot) do update set video=excluded.video,queued_at=excluded.queued_at;
end $$;
create function public.claim_boombox() returns text language plpgsql security definer set search_path='' as $$
declare result text;
begin
 perform private.require_role('CARETAKER');
 delete from private.boombox b using auth.sessions s where s.user_id=auth.uid() and s.id=(auth.jwt()->>'session_id')::uuid and s.created_at>b.queued_at returning b.video into result;
 return result;
end $$;
revoke all on function public.queue_boombox(text),public.claim_boombox() from public,anon;
grant execute on function public.queue_boombox(text),public.claim_boombox() to authenticated;
commit;
