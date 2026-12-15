-- Web Push: phone and desktop notifications when the other person does something.
-- Garden events queue a row in private.push_outbox for the partner. pg_net wakes the
-- send-push Edge Function, which claims due rows, sends them and reports back.
-- Additive only: new tables, functions and triggers.
begin;

-- Kinds a person can receive. 'test' is the "Send a test" button and is always on.
create function private.push_kinds() returns text[] language sql immutable set search_path='' as $$
 select array['planted','watered','bloom_ready','bloom_opened','gift_hidden','gift_found',
  'song_waiting','song_played','wish','purchase']
$$;
-- Everything starts on except purchases.
create function private.default_push_kinds() returns text[] language sql immutable set search_path='' as $$
 select array_remove(private.push_kinds(),'purchase')
$$;

create table private.push_subscriptions (
 id uuid primary key default gen_random_uuid(),
 user_id uuid not null references public.profiles(id) on delete cascade,
 endpoint text not null unique check (endpoint ~ '^https://' and length(endpoint)<=1000),
 p256dh text not null check (p256dh ~ '^[A-Za-z0-9_-]{80,100}=*$'),
 auth text not null check (auth ~ '^[A-Za-z0-9_-]{16,32}=*$'),
 user_agent text check (length(user_agent)<=300),
 created_at timestamptz not null default now(),
 last_success_at timestamptz
);
create index push_subscriptions_user on private.push_subscriptions(user_id);

create table private.push_preferences (
 user_id uuid primary key references public.profiles(id) on delete cascade,
 enabled_kinds text[] not null default private.default_push_kinds()
  check (enabled_kinds <@ private.push_kinds()),
 updated_at timestamptz not null default now()
);

create table private.push_outbox (
 id bigint generated always as identity primary key,
 recipient_id uuid not null references public.profiles(id) on delete cascade,
 kind text not null check (kind = any(private.push_kinds()) or kind='test'),
 -- The garden row behind the notice, so one event never sends twice.
 source_id text not null,
 -- Catalog names only (flower, gift, item). Never memory text, wishes or song titles:
 -- payloads pass through Apple, Google and Mozilla push servers.
 payload jsonb not null default '{}'::jsonb,
 created_at timestamptz not null default now(),
 deliver_after timestamptz not null default now(),
 claimed_at timestamptz,
 attempts smallint not null default 0,
 sent_at timestamptz,
 cancelled_at timestamptz,
 error text check (length(error)<=500),
 unique (recipient_id,kind,source_id)
);
create index push_outbox_due on private.push_outbox(deliver_after) where sent_at is null and cancelled_at is null;

alter table private.push_subscriptions enable row level security;
alter table private.push_preferences enable row level security;
alter table private.push_outbox enable row level security;
revoke all on private.push_subscriptions, private.push_preferences, private.push_outbox from public, anon, authenticated;

create function private.push_kind_enabled(p_user uuid,p_kind text) returns boolean
language sql stable security definer set search_path='' as $$
 select p_kind='test' or p_kind = any(coalesce(
  (select p.enabled_kinds from private.push_preferences p where p.user_id=p_user),
  private.default_push_kinds()))
$$;

-- Queue a notice for whoever holds a role. Skipped when they have no device signed up
-- or have switched that kind off, so the outbox only holds notices someone will get.
create function private.queue_push(p_role text,p_kind text,p_source text,p_payload jsonb,p_after timestamptz default null)
returns void language plpgsql security definer set search_path='' as $$
declare recipient uuid;
begin
 select p.id into recipient from public.profiles p where p.role=p_role;
 if recipient is null
  or not exists(select 1 from private.push_subscriptions s where s.user_id=recipient)
  or not private.push_kind_enabled(recipient,p_kind) then
  return;
 end if;
 insert into private.push_outbox(recipient_id,kind,source_id,payload,deliver_after)
 values(recipient,p_kind,p_source,coalesce(p_payload,'{}'::jsonb),coalesce(p_after,clock_timestamp()))
 on conflict (recipient_id,kind,source_id) do nothing;
end $$;

-- The first moment a flower watered at p_watered has had five minutes of daylight,
-- matching private.daylight() and the check in private.open_memory().
create function private.bloom_ready_at(p_watered timestamptz) returns timestamptz
language sql stable set search_path='' as $$
 with target as (select private.daylight(p_watered)+300 as d),
 parts as (select floor(d/600) as cycle, d-floor(d/600)*600 as into_day from target)
 select c.epoch + make_interval(secs => (case
   when into_day=0 then cycle*1200-600   -- the end of the previous day
   else cycle*1200+into_day end)::double precision)
 from parts, public.game_clock c
$$;

-- Garden triggers. Each action belongs to one person, so the notice goes to the other.
create function private.push_on_seed() returns trigger
language plpgsql security definer set search_path='' as $$
declare flower text;
begin
 select t.name into flower from public.flower_types t where t.id=new.flower_type;
 if tg_op='INSERT' then
  perform private.queue_push('CARETAKER','planted',new.id::text,jsonb_build_object('flower',flower,'seed',new.id));
  return null;
 end if;
 if old.watered_at is null and new.watered_at is not null and new.opened_at is null then
  perform private.queue_push('GARDENER','watered',new.id::text,jsonb_build_object('flower',flower,'seed',new.id));
  perform private.queue_push('CARETAKER','bloom_ready',new.id::text,jsonb_build_object('flower',flower,'seed',new.id),
   private.bloom_ready_at(new.watered_at));
 end if;
 if old.opened_at is null and new.opened_at is not null then
  perform private.queue_push('GARDENER','bloom_opened',new.id::text,jsonb_build_object('flower',flower,'seed',new.id));
 end if;
 return null;
end $$;
create trigger push_on_seed_planted after insert on public.seeds
 for each row execute function private.push_on_seed();
create trigger push_on_seed_tended after update of watered_at,opened_at on public.seeds
 for each row execute function private.push_on_seed();

create function private.push_on_gift() returns trigger
language plpgsql security definer set search_path='' as $$
declare gift text;
begin
 select t.name into gift from public.gift_types t where t.id=new.kind;
 if tg_op='INSERT' then
  perform private.queue_push('CARETAKER','gift_hidden',new.id::text,jsonb_build_object('gift_id',new.id));
 elsif old.claimed_at is null and new.claimed_at is not null then
  perform private.queue_push('GARDENER','gift_found',new.id::text,jsonb_build_object('gift',gift,'gift_id',new.id));
 end if;
 return null;
end $$;
create trigger push_on_gift_hidden after insert on public.gifts
 for each row execute function private.push_on_gift();
create trigger push_on_gift_found after update of claimed_at on public.gifts
 for each row execute function private.push_on_gift();

-- Songs live in private.boombox_history: a waiting row is queued, played_at marks a play.
create function private.push_on_song() returns trigger
language plpgsql security definer set search_path='' as $$
begin
 if tg_op='INSERT' and new.waiting then
  perform private.queue_push('CARETAKER','song_waiting',new.dedication_id::text,'{}'::jsonb);
 end if;
 if new.played_at is not null and (tg_op='INSERT' or old.played_at is null) then
  perform private.queue_push('GARDENER','song_played',new.dedication_id::text,'{}'::jsonb);
 end if;
 return null;
end $$;
create trigger push_on_song_queued after insert on private.boombox_history
 for each row execute function private.push_on_song();
create trigger push_on_song_played after update of played_at on private.boombox_history
 for each row execute function private.push_on_song();

create function private.push_on_wish() returns trigger
language plpgsql security definer set search_path='' as $$
begin
 perform private.queue_push(case new.wished_by when 'GARDENER' then 'CARETAKER' else 'GARDENER' end,
  'wish',new.id::text,jsonb_build_object('by',new.wished_by));
 return null;
end $$;
create trigger push_on_wish after insert on public.wishes
 for each row execute function private.push_on_wish();

create function private.push_on_purchase() returns trigger
language plpgsql security definer set search_path='' as $$
declare item text;
begin
 if new.amount>=0 or new.reason not in ('purchase','fashion_purchase') then return null; end if;
 select s.name into item from public.store_catalog s
  where s.id=coalesce(
   (select i.catalog_id from public.inventory i where i.id=new.source_id),
   (select f.catalog_id from public.fashion_ownership f where f.id=new.source_id));
 perform private.queue_push('GARDENER','purchase',new.id::text,jsonb_build_object('item',item));
 return null;
end $$;
create trigger push_on_purchase after insert on public.point_transactions
 for each row execute function private.push_on_purchase();

revoke all on function private.push_kinds(), private.default_push_kinds(), private.push_kind_enabled(uuid,text),
 private.queue_push(text,text,text,jsonb,timestamptz), private.bloom_ready_at(timestamptz),
 private.push_on_seed(), private.push_on_gift(), private.push_on_song(), private.push_on_wish(), private.push_on_purchase()
 from public, anon, authenticated;

-- A notice is due when its time has come and no sender holds it. A sender that stalls
-- loses its claim after two minutes; a notice gives up after five tries.
create function private.push_due(o private.push_outbox) returns boolean
language sql stable set search_path='' as $$
 select o.sent_at is null and o.cancelled_at is null and o.deliver_after<=clock_timestamp() and o.attempts<5
  and (o.claimed_at is null or o.claimed_at<clock_timestamp()-interval '2 minutes')
$$;
revoke all on function private.push_due(private.push_outbox) from public, anon, authenticated;

-- Members' RPCs.
create function private.save_push_subscription(p_endpoint text,p_p256dh text,p_auth text,p_user_agent text)
returns void language plpgsql security definer set search_path='' as $$
begin
 if auth.uid() is null or private.my_role() is null then
  raise exception 'Only Labib and Mehezad can turn on notifications' using errcode='42501';
 end if;
 insert into private.push_subscriptions(user_id,endpoint,p256dh,auth,user_agent)
 values(auth.uid(),p_endpoint,p_p256dh,p_auth,left(p_user_agent,300))
 on conflict (endpoint) do update set user_id=excluded.user_id,p256dh=excluded.p256dh,auth=excluded.auth,
  user_agent=excluded.user_agent;
 -- Keep the ten newest devices per person.
 delete from private.push_subscriptions where id in (
  select id from private.push_subscriptions where user_id=auth.uid() order by created_at desc offset 10);
end $$;
create function public.save_push_subscription(p_endpoint text,p_p256dh text,p_auth text,p_user_agent text)
returns void language sql security invoker set search_path='' as $$
 select private.save_push_subscription(p_endpoint,p_p256dh,p_auth,p_user_agent)
$$;

create function private.delete_push_subscription(p_endpoint text) returns void
language plpgsql security definer set search_path='' as $$
begin
 if auth.uid() is null then raise exception 'Please sign in again' using errcode='42501'; end if;
 delete from private.push_subscriptions where endpoint=p_endpoint and user_id=auth.uid();
end $$;
create function public.delete_push_subscription(p_endpoint text) returns void
language sql security invoker set search_path='' as $$select private.delete_push_subscription(p_endpoint)$$;

create function private.push_settings() returns jsonb
language plpgsql stable security definer set search_path='' as $$
begin
 if auth.uid() is null or private.my_role() is null then
  raise exception 'Only Labib and Mehezad have notification settings' using errcode='42501';
 end if;
 return jsonb_build_object('enabled_kinds',to_jsonb(coalesce(
  (select p.enabled_kinds from private.push_preferences p where p.user_id=auth.uid()),private.default_push_kinds())));
end $$;
create function public.push_settings() returns jsonb
language sql stable security invoker set search_path='' as $$select private.push_settings()$$;

create function private.set_push_preferences(p_enabled_kinds text[]) returns jsonb
language plpgsql security definer set search_path='' as $$
declare kinds text[];
begin
 if auth.uid() is null or private.my_role() is null then
  raise exception 'Only Labib and Mehezad have notification settings' using errcode='42501';
 end if;
 if p_enabled_kinds is null or not p_enabled_kinds <@ private.push_kinds() then
  raise exception 'Unknown notification kind' using errcode='22023';
 end if;
 select coalesce(array_agg(k order by k),'{}') into kinds from (select distinct unnest(p_enabled_kinds) k) d;
 insert into private.push_preferences(user_id,enabled_kinds) values(auth.uid(),kinds)
 on conflict (user_id) do update set enabled_kinds=excluded.enabled_kinds,updated_at=now();
 return private.push_settings();
end $$;
create function public.set_push_preferences(p_enabled_kinds text[]) returns jsonb
language sql security invoker set search_path='' as $$select private.set_push_preferences(p_enabled_kinds)$$;

-- "Send a test": one a minute, to your own devices.
create function private.send_test_push() returns boolean
language plpgsql security definer set search_path='' as $$
declare queued bigint;
begin
 if auth.uid() is null or private.my_role() is null then
  raise exception 'Only Labib and Mehezad can send a test' using errcode='42501';
 end if;
 if not exists(select 1 from private.push_subscriptions where user_id=auth.uid()) then
  raise exception 'Turn on notifications on this device first' using errcode='22023';
 end if;
 insert into private.push_outbox(recipient_id,kind,source_id)
 values(auth.uid(),'test',to_char(date_trunc('minute',clock_timestamp()) at time zone 'UTC','YYYYMMDDHH24MI'))
 on conflict (recipient_id,kind,source_id) do nothing returning id into queued;
 return queued is not null;
end $$;
create function public.send_test_push() returns boolean
language sql security invoker set search_path='' as $$select private.send_test_push()$$;

revoke all on function private.save_push_subscription(text,text,text,text), public.save_push_subscription(text,text,text,text),
 private.delete_push_subscription(text), public.delete_push_subscription(text),
 private.push_settings(), public.push_settings(),
 private.set_push_preferences(text[]), public.set_push_preferences(text[]),
 private.send_test_push(), public.send_test_push()
 from public, anon;
grant execute on function private.save_push_subscription(text,text,text,text), public.save_push_subscription(text,text,text,text),
 private.delete_push_subscription(text), public.delete_push_subscription(text),
 private.push_settings(), public.push_settings(),
 private.set_push_preferences(text[]), public.set_push_preferences(text[]),
 private.send_test_push(), public.send_test_push()
 to authenticated;

-- The sender's RPCs (service role only).
create function private.claim_push_batch() returns jsonb
language plpgsql security definer set search_path='' as $$
declare batch jsonb;
begin
 -- A bloom that was opened or removed before it was ready needs no reminder.
 update private.push_outbox o set cancelled_at=clock_timestamp(),error='The bloom was already opened or removed'
  where o.kind='bloom_ready' and private.push_due(o) and not exists(
   select 1 from public.seeds s where s.id::text=o.source_id and s.opened_at is null and s.removed_at is null);
 -- Respect a kind switched off, or the last device signed out, after the notice was queued.
 update private.push_outbox o set cancelled_at=clock_timestamp(),error='Switched off or no device'
  where private.push_due(o) and (not private.push_kind_enabled(o.recipient_id,o.kind)
   or not exists(select 1 from private.push_subscriptions s where s.user_id=o.recipient_id));
 with picked as (
  select o.id from private.push_outbox o where private.push_due(o) order by o.id limit 50 for update skip locked
 ), claimed as (
  update private.push_outbox o set claimed_at=clock_timestamp(),attempts=o.attempts+1
  from picked where o.id=picked.id returning o.id,o.recipient_id,o.kind,o.payload
 )
 select coalesce(jsonb_agg(jsonb_build_object('id',c.id,'kind',c.kind,'payload',c.payload,
  'subscriptions',(select coalesce(jsonb_agg(jsonb_build_object('id',s.id,'endpoint',s.endpoint,'p256dh',s.p256dh,'auth',s.auth)),'[]'::jsonb)
   from private.push_subscriptions s where s.user_id=c.recipient_id)) order by c.id),'[]'::jsonb)
 into batch from claimed c;
 return batch;
end $$;
create function public.claim_push_batch() returns jsonb
language sql security invoker set search_path='' as $$select private.claim_push_batch()$$;

-- p_results: [{id, sent, error, delivered:[subscription id], gone:[subscription id]}]
create function private.finish_push_batch(p_results jsonb) returns void
language plpgsql security definer set search_path='' as $$
declare r jsonb;
begin
 for r in select * from jsonb_array_elements(coalesce(p_results,'[]'::jsonb)) loop
  if coalesce((r->>'sent')::boolean,false) then
   update private.push_outbox set sent_at=clock_timestamp(),error=null where id=(r->>'id')::bigint;
  else
   update private.push_outbox set claimed_at=null,error=left(coalesce(r->>'error','Not delivered'),500)
    where id=(r->>'id')::bigint and sent_at is null;
  end if;
  update private.push_subscriptions set last_success_at=clock_timestamp()
   where id in (select value::uuid from jsonb_array_elements_text(coalesce(r->'delivered','[]'::jsonb)));
  -- The push service says these devices are gone (404/410).
  delete from private.push_subscriptions
   where id in (select value::uuid from jsonb_array_elements_text(coalesce(r->'gone','[]'::jsonb)));
 end loop;
end $$;
create function public.finish_push_batch(p_results jsonb) returns void
language sql security invoker set search_path='' as $$select private.finish_push_batch(p_results)$$;

revoke all on function private.claim_push_batch(), public.claim_push_batch(),
 private.finish_push_batch(jsonb), public.finish_push_batch(jsonb) from public, anon, authenticated;
grant usage on schema private to service_role;
grant execute on function private.claim_push_batch(), public.claim_push_batch(),
 private.finish_push_batch(jsonb), public.finish_push_batch(jsonb) to service_role;

-- Waking the sender. pg_net posts to the Edge Function after the transaction commits.
-- The function URL and shared secret live in Supabase Vault ('push_function_url',
-- 'push_webhook_secret'); until both exist, or where pg_net is missing, this does nothing.
create function private.wake_push_sender() returns void
language plpgsql security definer set search_path='' as $$
declare target text; secret text;
begin
 if to_regclass('vault.decrypted_secrets') is null or to_regnamespace('net') is null then return; end if;
 if not exists(select 1 from private.push_outbox o where private.push_due(o)) then return; end if;
 execute $q$select (select decrypted_secret from vault.decrypted_secrets where name='push_function_url'),
  (select decrypted_secret from vault.decrypted_secrets where name='push_webhook_secret')$q$ into target,secret;
 if target is null or secret is null then return; end if;
 execute 'select net.http_post(url:=$1,body:=$2,headers:=$3,timeout_milliseconds:=10000)'
  using target,'{}'::jsonb,jsonb_build_object('Content-Type','application/json','x-push-secret',secret);
end $$;
create function private.wake_push_sender_trigger() returns trigger
language plpgsql security definer set search_path='' as $$
begin
 perform private.wake_push_sender();
 return null;
end $$;
create trigger wake_push_sender after insert on private.push_outbox
 for each statement execute function private.wake_push_sender_trigger();
revoke all on function private.wake_push_sender(), private.wake_push_sender_trigger() from public, anon, authenticated;

-- Every minute: send bloom reminders that came due and retry failed sends.
-- Every night: forget notices older than a month.
do $$ begin
 if exists(select 1 from pg_available_extensions where name='pg_net') then
  create extension if not exists pg_net with schema extensions;
 end if;
 if exists(select 1 from pg_available_extensions where name='pg_cron') then
  create extension if not exists pg_cron;
  perform cron.schedule('lovegarden-push-wake','* * * * *','select private.wake_push_sender()');
  perform cron.schedule('lovegarden-push-tidy','17 3 * * *',
   $c$delete from private.push_outbox where created_at<now()-interval '30 days'$c$);
 end if;
end $$;

commit;
