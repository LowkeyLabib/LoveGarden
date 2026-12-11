begin;

-- The existing single-slot queue remains the source of truth for pending songs.
create table private.boombox_history (
 id bigint generated always as identity primary key,
 title text not null,
 queued_at timestamptz not null,
 played_at timestamptz,
 replaced_lease uuid,
 replaced_path text
);
alter table private.boombox_history enable row level security;
revoke all on private.boombox_history from public, anon, authenticated;
create index boombox_history_pending_receipt on private.boombox_history(replaced_lease,replaced_path)
 where replaced_lease is not null;

create function private.archive_replaced_mp3() returns trigger
language plpgsql security invoker set search_path='' as $$
begin
 insert into private.boombox_history(title,queued_at,replaced_lease,replaced_path)
 values(old.title,old.queued_at,old.lease,case when old.lease is not null then old.path end);
 return null;
end $$;
revoke all on function private.archive_replaced_mp3() from public,anon,authenticated;
create trigger archive_replaced_mp3 after update of queued_at on private.mp3_dedication
 for each row execute function private.archive_replaced_mp3();

create or replace function private.ack_mp3(p_token uuid,p_path text) returns void
language plpgsql security definer set search_path='' as $$
begin
 perform private.require_role('CARETAKER');
 with consumed as (
  delete from private.mp3_dedication where slot and lease=p_token and path=p_path returning title,queued_at
 )
 insert into private.boombox_history(title,queued_at,played_at)
 select title,queued_at,clock_timestamp() from consumed;
 if not found then
  -- A playing receipt may arrive after Labib queues another song.
  update private.boombox_history set played_at=clock_timestamp(),replaced_lease=null,replaced_path=null
   where replaced_lease=p_token and replaced_path=p_path;
 end if;
end $$;

create function private.boombox_history_page(p_before bigint)
returns table(id bigint,title text,queued_at timestamptz,played_at timestamptz,status text)
language plpgsql stable security definer set search_path='' as $$
begin
 perform private.require_role('GARDENER');
 return query
 select null::bigint,q.title,q.queued_at,null::timestamptz,'queued'::text
 from private.mp3_dedication q where p_before is null
 union all
 select h.id,h.title,h.queued_at,h.played_at,case when h.played_at is null then 'replaced' else 'played' end
 from private.boombox_history h where p_before is null or h.id<p_before
 order by 1 desc nulls first limit 26;
end $$;
create function public.boombox_history_page(p_before bigint default null)
returns table(id bigint,title text,queued_at timestamptz,played_at timestamptz,status text)
language sql stable security invoker set search_path='' as
 'select * from private.boombox_history_page(p_before) order by id desc nulls first';
revoke all on function private.boombox_history_page(bigint),public.boombox_history_page(bigint) from public,anon;
grant execute on function private.boombox_history_page(bigint),public.boombox_history_page(bigint) to authenticated;

commit;
