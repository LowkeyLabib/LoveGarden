-- Brings back the "song waiting" notice to Mehezad (as in 20261216120000_web_push.sql).
begin;

create or replace function private.push_on_song() returns trigger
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

commit;
