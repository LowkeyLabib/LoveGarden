begin;

-- Append bays so ownership, historical flowers and existing placements keep their IDs.
insert into public.decoration_slots(id,capacity) values (28,3),(29,3),(30,3),(31,3);

-- Reserve the same three aquatic anchors other large bays provide for a Koi Pond.
insert into public.planting_spots(id,x,y,habitat,pond_slot)
select 1000+b.slot*3+p.i, 320+(b.u-b.v)*16+p.dx, 64+(b.u+b.v)*8+p.dy, 'water', b.slot
from (values (28,7,-5),(29,25,6),(30,8,22),(31,-5,2)) b(slot,u,v)
cross join (values (0,-15,1),(1,0,-8),(2,15,2)) p(i,dx,dy);

create function private.retire_outer_plot() returns trigger language plpgsql set search_path='' as $$
begin
 raise exception 'Plant new land flowers in the central garden';
end $$;
create trigger retire_outer_plot before insert on public.seeds
for each row when (new.spot between 15 and 38) execute function private.retire_outer_plot();

create function private.keep_outer_flowers() returns trigger language plpgsql set search_path='' as $$
declare first_spot integer := 15 + 6*(new.slot-28);
begin
 if exists (select 1 from public.seeds where spot between first_spot and first_spot+5
    and removed_at is null and (opened_at is null or opened_at>clock_timestamp()-interval '2 minutes')) then
  raise exception 'This clearing still has a flower. Choose another clearing until it is free.';
 end if;
 return new;
end $$;
create trigger keep_outer_flowers before insert or update of slot on public.decorations
for each row when (new.slot between 28 and 31) execute function private.keep_outer_flowers();

commit;
