begin;
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values ('dedications','dedications',false,26214400,array['audio/mpeg']);
create policy dedication_upload on storage.objects for insert to authenticated with check(bucket_id='dedications' and (select private.my_role())='GARDENER' and name ~ '^[a-f0-9-]{36}\.mp3$');
create policy dedication_read on storage.objects for select to authenticated using(bucket_id='dedications' and (select private.my_role()) in ('CARETAKER','GARDENER'));
create table private.mp3_dedication(slot boolean primary key check(slot),path text not null,title text not null check(length(title) between 1 and 120),queued_at timestamptz not null);
alter table private.mp3_dedication enable row level security;
revoke all on private.mp3_dedication from public,anon,authenticated;
create function public.queue_mp3(p_path text,p_title text) returns void language plpgsql security definer set search_path='' as $$
begin
 perform private.require_role('GARDENER');
 if not exists(select 1 from storage.objects where bucket_id='dedications' and name=p_path) then raise exception 'Upload missing'; end if;
 insert into private.mp3_dedication values(true,p_path,trim(p_title),clock_timestamp()) on conflict(slot) do update set path=excluded.path,title=excluded.title,queued_at=excluded.queued_at;
end $$;
create function public.claim_mp3() returns jsonb language plpgsql security definer set search_path='' as $$
declare result jsonb;
begin
 perform private.require_role('CARETAKER');
 delete from private.mp3_dedication d using auth.sessions s where s.user_id=auth.uid() and s.id=(auth.jwt()->>'session_id')::uuid and s.created_at>d.queued_at returning jsonb_build_object('path',d.path,'title',d.title) into result;
 return result;
end $$;
revoke all on function public.queue_mp3(text,text),public.claim_mp3() from public,anon;
grant execute on function public.queue_mp3(text,text),public.claim_mp3() to authenticated;
commit;
