begin;
-- Insert/update payloads are filtered by the subscriber's existing SELECT policies.
do $$
begin
 if exists(select 1 from pg_publication where pubname='supabase_realtime') then
  alter publication supabase_realtime add table public.wallets,public.inventory,public.fashion_ownership;
 end if;
end $$;
commit;
