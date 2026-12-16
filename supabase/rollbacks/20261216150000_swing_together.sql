-- Rollback of supabase/migrations/20261216150000_swing_together.sql. Run only to undo it: the
-- garden then hides the "Swing together" button again (the swing still sways on its own).
begin;
do $$ begin
 if exists(select 1 from pg_publication_tables where pubname='supabase_realtime' and schemaname='public' and tablename='swing_scene') then
  alter publication supabase_realtime drop table public.swing_scene;
 end if;
end $$;
drop function if exists public.swing_together(uuid);
drop function if exists private.swing_together(uuid);
drop table if exists public.swing_scene;
commit;
