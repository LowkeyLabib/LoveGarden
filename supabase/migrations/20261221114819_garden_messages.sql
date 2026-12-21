-- Direct garden messages use the existing subscription, preference and delivery checks.
begin;

create or replace function private.push_kinds() returns text[]
language sql immutable set search_path='' as $$
 select array['planted','watered','bloom_ready','bloom_opened','gift_hidden','gift_found',
  'song_waiting','song_played','wish','purchase','garden_message']
$$;

create function private.send_garden_message(p_request_id uuid, p_title text, p_body text)
returns boolean language plpgsql security definer set search_path='' as $$
declare
 recipient uuid;
 queued bigint;
begin
 if auth.uid() is null or private.my_role() is distinct from 'GARDENER' then
  raise exception 'Only Labib can send a garden message' using errcode='42501';
 end if;
 p_title := btrim(p_title);
 p_body := btrim(p_body);
 if p_request_id is null or coalesce(length(p_title),0) not between 1 and 60
    or coalesce(length(p_body),0) not between 1 and 240
    or p_title ~ '[[:cntrl:]]' or p_body ~ '[[:cntrl:]]' then
  raise exception 'Use a title of 1–60 characters and a message of 1–240 characters' using errcode='22023';
 end if;

 -- Serialize sends for the same recipient so simultaneous taps cannot race the cooldown.
 select id into recipient from public.profiles where role='CARETAKER' for update;
 if recipient is null or not private.push_kind_enabled(recipient,'garden_message')
    or not exists(select 1 from private.push_subscriptions where user_id=recipient) then
  return false;
 end if;
 if exists(select 1 from private.push_outbox where recipient_id=recipient
           and kind='garden_message' and created_at > clock_timestamp()-interval '1 minute') then
  return false;
 end if;
 insert into private.push_outbox(recipient_id,kind,source_id,payload)
 values(recipient,'garden_message',p_request_id::text,jsonb_build_object('title',p_title,'body',p_body))
 on conflict (recipient_id,kind,source_id) do nothing returning id into queued;
 return queued is not null;
end $$;

create function public.send_garden_message(p_request_id uuid, p_title text, p_body text)
returns boolean language sql security invoker set search_path='' as $$
 select private.send_garden_message(p_request_id,p_title,p_body)
$$;
revoke all on function public.send_garden_message(uuid,text,text),
 private.send_garden_message(uuid,text,text) from public,anon,authenticated;
grant execute on function public.send_garden_message(uuid,text,text),
 private.send_garden_message(uuid,text,text) to authenticated;

-- Retain the receipt for deduplication without keeping the message after delivery.
create function private.clear_garden_message() returns trigger
language plpgsql set search_path='' as $$
begin
 new.payload := '{}'::jsonb;
 return new;
end $$;
revoke all on function private.clear_garden_message() from public,anon,authenticated;
create trigger clear_garden_message before update on private.push_outbox
 for each row when (new.kind='garden_message' and
 (new.sent_at is not null or new.cancelled_at is not null or (new.attempts>=5 and new.claimed_at is null)))
 execute function private.clear_garden_message();

commit;
