-- Wishes made on the shooting star, kept in the shared memory book.
begin;

create table public.wishes (
 id uuid primary key default gen_random_uuid(),
 wished_by text not null check (wished_by in ('GARDENER','CARETAKER')),
 wish text not null check (length(wish) between 1 and 200 and wish=btrim(wish)),
 made_at timestamptz not null default now()
);
create index wishes_made_at on public.wishes(made_at);
alter table public.wishes enable row level security;
revoke all on public.wishes from public, anon, authenticated;
grant select on public.wishes to authenticated;
create policy two_members_only on public.wishes for select to authenticated
 using ((select private.my_role()) is not null);

create function private.make_wish(p_wish text) returns uuid
language plpgsql security definer set search_path='' as $$
declare
 mine text:=private.my_role();
 wished text:=btrim(coalesce(p_wish,''));
 made uuid;
begin
 if auth.uid() is null or mine is null then
  raise exception 'Only Labib and Mehezad can wish on the star' using errcode='42501';
 end if;
 if length(wished) not between 1 and 200 then
  raise exception 'A wish needs between 1 and 200 characters' using errcode='22023';
 end if;
 insert into public.wishes(wished_by,wish) values(mine,wished) returning id into made;
 return made;
end $$;
create function public.make_wish(p_wish text) returns uuid
language sql security invoker set search_path='' as $$select private.make_wish(p_wish)$$;
revoke all on function private.make_wish(text), public.make_wish(text) from public, anon;
grant execute on function private.make_wish(text), public.make_wish(text) to authenticated;

do $$ begin
 if exists(select 1 from pg_publication where pubname='supabase_realtime') then
  alter publication supabase_realtime add table public.wishes;
 end if;
end $$;

commit;
