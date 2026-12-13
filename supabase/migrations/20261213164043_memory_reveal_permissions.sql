begin;

-- The one Gardener is the author. For the Caretaker, the source row records
-- whether the same transaction that awarded the points revealed the memory.
drop policy two_members_only on public.flower_content;
create policy flower_content_after_reveal on public.flower_content for select to authenticated using (
 (select private.my_role()) = 'GARDENER' or (
  (select private.my_role()) = 'CARETAKER'
  and exists (select 1 from public.seeds s where s.id=seed_id and s.opened_at is not null)
 )
);

drop policy two_members_only on public.gift_content;
create policy gift_content_after_claim on public.gift_content for select to authenticated using (
 (select private.my_role()) = 'GARDENER' or (
  (select private.my_role()) = 'CARETAKER'
  and exists (select 1 from public.gifts g where g.id=gift_id and g.claimed_at is not null)
 )
);

create index flower_content_photo_path on public.flower_content(photo_path) where photo_path is not null;
create index gift_content_photo_path on public.gift_content(photo_path) where photo_path is not null;

-- Storage uses SELECT for both private downloads and signed URLs. These
-- subqueries run as the requesting user and inherit content RLS.
drop policy memories_read on storage.objects;
create policy memories_read on storage.objects for select to authenticated using (
 bucket_id='memories' and (
  ((select private.my_role())='GARDENER' and split_part(name,'/',1)=(select auth.uid())::text)
  or exists (select 1 from public.flower_content c where c.photo_path=name)
  or exists (select 1 from public.gift_content c where c.photo_path=name)
 )
);

-- A collected bloom remains readable even if clock rules have since changed.
create or replace function private.open_memory(p_id uuid,p_kind text) returns jsonb language plpgsql security definer set search_path='' as $$
declare reward int; already_opened timestamptz; watered timestamptz; removed timestamptz; result jsonb; mine text;
begin
 mine:=private.my_role();
 if auth.uid() is null or mine is null then raise exception 'This memory is private' using errcode='42501'; end if;
 if p_kind='flower' then
   select watered_at,opened_at,removed_at into watered,already_opened,removed from public.seeds where id=p_id for update;
   if not found then raise exception 'Flower not found'; end if;
   if mine='CARETAKER' and already_opened is null and removed is not null then raise exception 'This flower was removed before it was collected'; end if;
   if mine='CARETAKER' and already_opened is null and (watered is null or private.daylight(now())-private.daylight(watered)<300) then raise exception 'This flower is still growing'; end if;
   reward:=10;
   select to_jsonb(c) into result from public.flower_content c where seed_id=p_id;
 elsif p_kind='gift' then
   select g.claimed_at,t.reward into already_opened,reward from public.gifts g join public.gift_types t on t.id=g.kind where g.id=p_id for update of g;
   if not found then raise exception 'Gift not found'; end if;
   select to_jsonb(c) into result from public.gift_content c where gift_id=p_id;
 else raise exception 'Unknown memory type'; end if;
 if mine='CARETAKER' and already_opened is null then
   insert into public.wallets(user_id) values(auth.uid()) on conflict do nothing;
   -- The source lock and unique ledger key prevent duplicate rewards, even across removal.
   insert into public.point_transactions(user_id,amount,reason,source_id) values(auth.uid(),reward,p_kind,p_id);
   update public.wallets set balance=balance+reward where user_id=auth.uid();
   if p_kind='flower' then update public.seeds set opened_at=clock_timestamp() where id=p_id returning opened_at into already_opened;
   else update public.gifts set claimed_at=now() where id=p_id returning claimed_at into already_opened; end if;
   result:=result || jsonb_build_object('awarded',reward);
 else result:=result || jsonb_build_object('awarded',0); end if;
 result:=result || jsonb_build_object('opened_at',already_opened);
 return result;
end $$;

commit;
