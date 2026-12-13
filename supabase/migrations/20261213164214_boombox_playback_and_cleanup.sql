begin;

alter table private.boombox_history
 add column dedication_id uuid not null default gen_random_uuid() unique,
 add column path text unique,
 add column start_token uuid,
 add column start_session uuid,
 add column authorized_at timestamptz,
 add column protected_until timestamptz,
 add column finished_at timestamptz,
 add column waiting boolean not null default false;
create unique index one_waiting_dedication on private.boombox_history(waiting) where waiting;

-- An old client that obtained a lease could have started before sending its receipt.
-- Keep its receipt match and avoid authorizing a second automatic start.
insert into private.boombox_history(title,queued_at,path,waiting,authorized_at,protected_until,replaced_lease,replaced_path)
select title,queued_at,path,lease is null,
 case when lease is not null then clock_timestamp() end,
 case when lease is not null then clock_timestamp()+interval '2 hours' end,
 lease,case when lease is not null then path end
from private.mp3_dedication;
drop trigger archive_replaced_mp3 on private.mp3_dedication;
drop function private.archive_replaced_mp3();

-- Keep cached clients from reserving a new song under the old protocol.
create or replace function private.reserve_mp3(p_token uuid) returns jsonb
language plpgsql security definer set search_path='' as $$
begin
 perform private.require_role('CARETAKER');
 return null;
end $$;

create or replace function private.ack_mp3(p_token uuid,p_path text) returns void
language plpgsql security definer set search_path='' as $$
begin
 perform private.require_role('CARETAKER');
 update private.boombox_history set played_at=coalesce(played_at,clock_timestamp())
 where replaced_lease=p_token and replaced_path=p_path;
end $$;
drop table private.mp3_dedication;

create table private.dedication_cleanup_claims(path text primary key);
alter table private.dedication_cleanup_claims enable row level security;
revoke all on private.dedication_cleanup_claims from public,anon,authenticated;

-- Allow the last signed URLs from the old player to expire before the first sweep.
create table private.dedication_cleanup_window(ready_at timestamptz not null);
alter table private.dedication_cleanup_window enable row level security;
revoke all on private.dedication_cleanup_window from public,anon,authenticated;
insert into private.dedication_cleanup_window values(clock_timestamp()+interval '2 hours');

create or replace function private.queue_mp3(p_path text,p_title text) returns void
language plpgsql security definer set search_path='' as $$
begin
 perform private.require_role('GARDENER');
 perform pg_advisory_xact_lock(58124,1);
 -- The object key is also the request identity, including when a response was lost.
 if exists(select 1 from private.boombox_history where path=p_path) then return; end if;
 if exists(select 1 from private.dedication_cleanup_claims where path=p_path)
    or not exists(select 1 from storage.objects where bucket_id='dedications' and name=p_path)
 then raise exception 'Upload missing'; end if;
 if p_title is null or length(trim(p_title)) not between 1 and 120 then raise exception 'Enter a song name'; end if;
 update private.boombox_history set waiting=false,finished_at=clock_timestamp() where waiting;
 insert into private.boombox_history(title,queued_at,path,waiting) values(trim(p_title),clock_timestamp(),p_path,true);
end $$;

create function private.dedication_offer() returns jsonb
language plpgsql stable security definer set search_path='' as $$
begin
 perform private.require_role('CARETAKER');
 return (
  select jsonb_build_object('id',h.dedication_id,'title',h.title,'path',h.path)
  from private.boombox_history h join auth.sessions s on s.user_id=auth.uid()
   and s.id=nullif(auth.jwt()->>'session_id','')::uuid and s.created_at>h.queued_at
  where h.waiting
 );
end $$;

create function private.authorize_dedication(p_id uuid,p_token uuid) returns boolean
language plpgsql security definer set search_path='' as $$
declare entry private.boombox_history%rowtype; session_id uuid;
begin
 perform private.require_role('CARETAKER');
 session_id:=nullif(auth.jwt()->>'session_id','')::uuid;
 if p_token is null or session_id is null then return false; end if;
 perform pg_advisory_xact_lock(58124,1);
 select * into entry from private.boombox_history where dedication_id=p_id for update;
 if not found then return false; end if;
 if entry.start_token=p_token and entry.start_session=session_id then
  return entry.finished_at is null and entry.protected_until>clock_timestamp();
 end if;
 if not entry.waiting or not exists (
  select 1 from auth.sessions s where s.id=session_id and s.user_id=auth.uid() and s.created_at>entry.queued_at
 ) then return false; end if;
 update private.boombox_history
 set waiting=false,start_token=p_token,start_session=session_id,
     authorized_at=clock_timestamp(),protected_until=clock_timestamp()+interval '2 hours'
 where id=entry.id;
 return true;
end $$;

create function private.dedication_receipt(p_id uuid,p_token uuid,p_action text) returns void
language plpgsql security definer set search_path='' as $$
begin
 perform private.require_role('CARETAKER');
 if p_action='confirm' then
  update private.boombox_history set played_at=coalesce(played_at,clock_timestamp())
  where dedication_id=p_id and start_token=p_token;
 elsif p_action='finish' then
  update private.boombox_history set finished_at=coalesce(finished_at,clock_timestamp())
  where dedication_id=p_id and start_token=p_token;
 elsif p_action='keep' then
  perform pg_advisory_xact_lock(58124,1);
  update private.boombox_history set protected_until=clock_timestamp()+interval '2 hours'
  where dedication_id=p_id and start_token=p_token and finished_at is null
   and not exists (select 1 from private.dedication_cleanup_claims c where c.path=boombox_history.path);
 else raise exception 'Unknown playback receipt'; end if;
end $$;

create or replace function private.boombox_history_page(p_before bigint)
returns table(id bigint,title text,queued_at timestamptz,played_at timestamptz,status text)
language plpgsql stable security definer set search_path='' as $$
begin
 perform private.require_role('GARDENER');
 return query
 select (case when h.waiting then null else h.id end),h.title,h.queued_at,h.played_at,
  case when h.waiting then 'queued' when h.played_at is not null then 'played'
       when h.authorized_at is not null or (h.replaced_lease is not null and h.finished_at is null)
       then 'unconfirmed' else 'replaced' end::text
 from private.boombox_history h
 where p_before is null or (not h.waiting and h.id<p_before)
 order by 1 desc nulls first limit 26;
end $$;

create function public.dedication_offer() returns jsonb language sql security invoker set search_path='' as
 'select private.dedication_offer()';
create function public.authorize_dedication(p_id uuid,p_token uuid) returns boolean language sql security invoker set search_path='' as
 'select private.authorize_dedication(p_id,p_token)';
create function public.dedication_receipt(p_id uuid,p_token uuid,p_action text) returns void language sql security invoker set search_path='' as
 'select private.dedication_receipt(p_id,p_token,p_action)';
revoke all on function public.dedication_offer(),public.authorize_dedication(uuid,uuid),public.dedication_receipt(uuid,uuid,text),
 private.dedication_offer(),private.authorize_dedication(uuid,uuid),private.dedication_receipt(uuid,uuid,text) from public,anon;
grant execute on function public.dedication_offer(),public.authorize_dedication(uuid,uuid),public.dedication_receipt(uuid,uuid,text),
 private.dedication_offer(),private.authorize_dedication(uuid,uuid),private.dedication_receipt(uuid,uuid,text) to authenticated;

-- Dry-run and apply use the same age and protection checks. An apply claims
-- paths before calling Storage so a concurrent queue cannot reference them.
create function private.dedication_cleanup_candidates(p_apply boolean)
returns table(path text) language plpgsql security definer set search_path='' as $$
declare cutoff timestamptz:=clock_timestamp()-interval '7 days';
begin
 if exists (select 1 from private.dedication_cleanup_window where ready_at>clock_timestamp()) then return; end if;
 if p_apply then perform pg_advisory_xact_lock(58124,1); end if;
 return query
 with candidates as materialized (
  select o.name from storage.objects o
  left join private.boombox_history h on h.path=o.name
  where o.bucket_id='dedications' and o.name ~ '^[a-f0-9-]{36}\.mp3$'
   and o.created_at<cutoff and not coalesce(h.waiting,false)
   and coalesce(h.finished_at,h.protected_until,h.queued_at,'-infinity')<cutoff
  order by o.created_at,o.name limit 100
 ), claimed as (
  insert into private.dedication_cleanup_claims(path) select name from candidates where p_apply
  on conflict on constraint dedication_cleanup_claims_pkey do nothing
 )
 select name from candidates;
end $$;

create function public.dedication_cleanup_candidates(p_apply boolean default false)
returns table(path text) language sql security invoker set search_path='' as
 'select * from private.dedication_cleanup_candidates(p_apply)';
revoke all on function public.dedication_cleanup_candidates(boolean),private.dedication_cleanup_candidates(boolean) from public,anon,authenticated;
grant usage on schema private to service_role;
grant execute on function public.dedication_cleanup_candidates(boolean),private.dedication_cleanup_candidates(boolean) to service_role;
commit;
