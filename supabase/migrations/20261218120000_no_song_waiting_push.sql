-- Leaving a song in the boombox no longer sends Mehezad any notice.
-- The "song played" notice to Labib stays. Pending "song waiting" notices are cancelled.
-- Undo with supabase/rollbacks/20261218120000_no_song_waiting_push.sql.
begin;

create or replace function private.push_on_song() returns trigger
language plpgsql security definer set search_path='' as $$
begin
 if new.played_at is not null and (tg_op='INSERT' or old.played_at is null) then
  perform private.queue_push('GARDENER','song_played',new.dedication_id::text,'{}'::jsonb);
 end if;
 return null;
end $$;

update private.push_outbox set cancelled_at=now()
 where kind='song_waiting' and sent_at is null and cancelled_at is null;

commit;
