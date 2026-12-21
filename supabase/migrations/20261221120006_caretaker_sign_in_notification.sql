begin;

create or replace function private.push_kinds() returns text[]
language sql immutable set search_path='' as $$
 select array['planted','watered','bloom_ready','bloom_opened','gift_hidden','gift_found',
  'song_waiting','song_played','wish','purchase','garden_message','caretaker_sign_in']
$$;

-- Called by the login form. Derive the account and fresh session from the signed token.
create function private.notify_garden_sign_in() returns void
language plpgsql security definer set search_path='' as $$
declare
 session_created timestamptz;
begin
 if auth.uid() is null or private.my_role() is distinct from 'CARETAKER' then
  return;
 end if;
 select s.created_at into session_created from auth.sessions s
 where s.id=(auth.jwt()->>'session_id')::uuid and s.user_id=auth.uid()
   and s.created_at >= now()-interval '5 minutes';
 if not found then return; end if;

 -- A repeat call for this session hits the outbox uniqueness constraint.
 -- Keep the session identifier out of both the queue and the phone notification.
 perform private.queue_push('GARDENER','caretaker_sign_in',
   extract(epoch from session_created)::text,'{}'::jsonb);
end $$;

create function public.notify_garden_sign_in() returns void
language sql security invoker set search_path='' as $$
 select private.notify_garden_sign_in()
$$;
revoke all on function public.notify_garden_sign_in(), private.notify_garden_sign_in()
 from public,anon,authenticated;
grant execute on function public.notify_garden_sign_in(), private.notify_garden_sign_in()
 to authenticated;

commit;
