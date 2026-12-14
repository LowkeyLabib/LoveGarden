begin;

alter table public.decorations
 add column placement_u double precision,
 add column placement_v double precision,
 add column facing smallint not null default 0 check (facing between 0 and 3),
 add check ((placement_u is null) = (placement_v is null));

-- Bay and scenery coordinates mirror the registration in world.ts.
create table private.legacy_decoration_points (slot integer primary key,u double precision,v double precision);
create table private.decoration_obstacles (u double precision,v double precision,radius double precision);
create table private.decoration_gift_points (location integer primary key,u double precision,v double precision);
create table private.decoration_flower_points (spot integer primary key,u double precision,v double precision);
insert into private.legacy_decoration_points(slot,u,v) values
 (0,7,14),
 (1,10,14),
 (2,13,14),
 (3,16,13),
 (4,3,6),
 (5,11,2),
 (6,18,7),
 (7,18,11),
 (8,9,16),
 (9,14,16),
 (10,-7,-6),
 (11,-2,-6),
 (12,14,-6),
 (13,20,-6),
 (14,26,-6),
 (15,26,-1),
 (16,24,12),
 (17,26,17),
 (18,26,23),
 (19,19,23),
 (20,14,24),
 (21,1,23),
 (22,-5,23),
 (23,-6,18),
 (24,-7,14),
 (25,-8,7),
 (26,-3,-2),
 (27,18,-2),
 (28,7,-5),
 (29,25,6),
 (30,8,22),
 (31,-5,2);
insert into private.decoration_obstacles(u,v,radius) values
 (1,1,0.85),
 (3,1,0.7),
 (1,4,0.85),
 (0.4,7,0.7),
 (18,1,0.85),
 (19,4,0.6),
 (17,17,0.6),
 (1,15,0.85),
 (3,17,0.7),
 (15,2,1.65),
 (8,2,0.75),
 (8,14.5,0.82),
 (5,4,0.25),
 (17,12,0.25),
 (5,15,0.25),
 (3,3,0.6),
 (16,16,0.6),
 (18,15,0.6),
 (2,16,0.6),
 (19,9,0.6),
 (13,1,0.6),
 (4,8,0.45),
 (1,13,0.45),
 (19,12,0.45),
 (2,3,0.3),
 (5,0.5,1),
 (7,0.5,1),
 (9,0.5,1),
 (11,0.5,1),
 (13,0.5,1),
 (15,0.5,1),
 (17,0.5,1),
 (19.5,5,1),
 (19.5,7,1),
 (19.5,9,1),
 (19.5,11,1),
 (19.5,13,1),
 (5,17.5,1),
 (9,17.5,1),
 (11,17.5,1),
 (13,17.5,1),
 (15,17.5,1),
 (-8,11,0.85),
 (-3,14.7,0.45),
 (-8,-8,0.85),
 (-4,-8,0.7),
 (2,-7,0.85),
 (11,-8,0.7),
 (18,-8,0.85),
 (23,-8,0.85),
 (28,-7,0.7),
 (-9,-3,0.7),
 (-6.3,-1.8,0.6),
 (-9,5,0.85),
 (-4.5,5.7,0.45),
 (-8.5,16,0.85),
 (-8,22,0.7),
 (-7,25,0.85),
 (-3,24.8,0.6),
 (-1,26,0.85),
 (-3,16.2,0.82),
 (4,25,0.85),
 (11,25.5,0.85),
 (17,25.5,0.7),
 (23,25,0.85),
 (28,25,0.85),
 (29,-2,0.7),
 (24,2.5,0.6),
 (28.7,3,0.85),
 (28.8,9,0.7),
 (28.5,16,0.85),
 (28,20,0.85),
 (21,20,0.6),
 (19,19.2,0.6),
 (11.5,-4,0.6),
 (0,-5,0.3),
 (28,10,0.3),
 (5,-2,0.25),
 (22,4,0.25),
 (12,21,0.25),
 (-2,15,0.25),
 (-7,16,0.45),
 (25,-3,0.6),
 (-10.8,-9,0.7),
 (-11,-3,0.85),
 (-10.5,21,0.85),
 (-7,27.6,0.7),
 (-0.5,27.5,0.45),
 (5,27.2,0.6),
 (15,27.4,0.85),
 (29,27.8,0.7),
 (30.4,21,0.85),
 (30.7,6,0.7),
 (30.5,-4,0.6),
 (26.5,-9.7,0.85),
 (6,-9.5,0.7);
insert into private.decoration_gift_points(location,u,v) values
 (0,2,6),
 (1,16,15),
 (2,5.8,11.7),
 (3,18,4),
 (4,7,16),
 (5,-7,-1),
 (6,22,1),
 (7,20,19),
 (8,-3,19),
 (9,12,-3);

insert into private.decoration_flower_points(spot,u,v) values
 (0,7,6),
 (1,9,6),
 (2,11,6),
 (3,13,6),
 (4,15,6),
 (5,7,8),
 (6,9,8),
 (7,11,8),
 (8,13,8),
 (9,15,8),
 (10,7,10),
 (11,9,10),
 (12,11,10),
 (13,13,10),
 (14,15,10),
 (15,5,-6),
 (16,7,-6),
 (17,9,-6),
 (18,5,-4),
 (19,7,-4),
 (20,9,-4),
 (21,23,5),
 (22,25,5),
 (23,27,5),
 (24,23,7),
 (25,25,7),
 (26,27,7),
 (27,6,21),
 (28,8,21),
 (29,10,21),
 (30,6,23),
 (31,8,23),
 (32,10,23),
 (33,-7,1),
 (34,-5,1),
 (35,-3,1),
 (36,-7,3),
 (37,-5,3),
 (38,-3,3);

create sequence private.free_decoration_slot start 32 maxvalue 715827547;
alter table public.decoration_slots add column placed_inventory uuid unique references public.inventory(id) on delete set null;

create function private.decoration_radius(item text, catalog_size integer)
returns double precision language sql immutable set search_path='' as $$
 select case coalesce(nullif(catalog_size,0),case
  when item in ('arch','fountain','cottage','tree') then 3
  when item in ('bench','butterfly','seasonal','cat-house') then 2
  else 1 end)
 when 3 then 1.7 when 2 then 1.25 else .65 end
$$;

create function private.footprint_overlaps(u double precision,v double precision,r double precision,
 other_u double precision,other_v double precision,other_r double precision)
returns boolean language sql immutable set search_path='' as $$
 select (u-other_u)^2+(v-other_v)^2<(r+other_r)^2
$$;

-- Acquire a common lock before taking inventory or pond locks. Gift inserts also
-- take it so an unchecked placement cannot win a race against a newly hidden gift.
create function private.lock_garden_placement() returns trigger
language plpgsql set search_path='' as $$
begin
 perform pg_catalog.pg_advisory_xact_lock(20261214,742);
 return null;
end $$;

create function private.check_gift_placement() returns trigger
language plpgsql set search_path='' as $$
begin
 if exists (select 1 from private.decoration_gift_points g
   join public.decorations d on d.placement_u is not null
   join public.store_catalog c on c.id=d.catalog_id
   where g.location=new.location and private.footprint_overlaps(g.u,g.v,.4,d.placement_u,d.placement_v,
         private.decoration_radius(c.id,c.placement_size))) then
  raise exception 'A decoration covers this hiding place';
 end if;
 return new;
end $$;
create trigger lock_garden_gift_placement before insert on public.gifts
for each statement execute function private.lock_garden_placement();
create trigger check_free_decoration_before_gift before insert on public.gifts
for each row execute function private.check_gift_placement();

-- Keep the legacy RPC available to older clients, including its put-away operation.
create or replace function private.place_decoration(p_inventory uuid,p_slot int)
returns void language plpgsql security definer set search_path='' as $$
declare item text; dest_u double precision; dest_v double precision; item_radius double precision;
begin
 perform private.require_role('CARETAKER');
 perform pg_catalog.pg_advisory_xact_lock(20261214,742);
 select catalog_id into item from public.inventory where id=p_inventory and user_id=auth.uid() for update;
 if item is null then raise exception 'This decoration is not in your collection'; end if;
 if p_slot is null then delete from public.decorations where inventory_id=p_inventory; return; end if;
 select p.u,p.v into dest_u,dest_v from private.legacy_decoration_points p where p.slot=p_slot;
 if not found and exists(select 1 from public.decoration_slots where id=p_slot) then
  raise exception 'Use free placement for this decoration slot';
 end if;
 select private.decoration_radius(c.id,c.placement_size) into item_radius from public.store_catalog c where c.id=item;
 if exists (select 1 from public.decorations d join public.store_catalog c on c.id=d.catalog_id
   where d.inventory_id<>p_inventory and d.placement_u is not null and
    private.footprint_overlaps(dest_u,dest_v,item_radius,d.placement_u,d.placement_v,private.decoration_radius(c.id,c.placement_size))) then
  raise exception 'Another decoration is in the way';
 end if;
 if exists (select 1 from public.decorations d join public.planting_spots p on p.pond_slot=d.slot
   join public.seeds s on s.spot=p.id where d.inventory_id=p_inventory and d.slot=p_slot and d.placement_u is not null
   and s.removed_at is null and (s.opened_at is null or s.opened_at>clock_timestamp()-interval '2 minutes')) then
  raise exception 'This pond has active lilies. Move it using the current garden.';
 end if;
 insert into public.decorations(inventory_id,catalog_id,slot) values(p_inventory,item,p_slot)
 on conflict(inventory_id) do update set slot=excluded.slot,placement_u=null,placement_v=null,facing=0;
end $$;

create function private.place_decoration_at(p_inventory uuid,p_u numeric,p_v numeric,p_facing integer)
returns void language plpgsql security definer set search_path='' as $$
declare item text; target_slot integer; item_radius double precision;
 dest_u double precision := round(p_u,3); dest_v double precision := round(p_v,3); angle double precision;
begin
 perform private.require_role('CARETAKER');
 perform pg_catalog.pg_advisory_xact_lock(20261214,742);
 select i.catalog_id,private.decoration_radius(c.id,c.placement_size) into item,item_radius
 from public.inventory i join public.store_catalog c on c.id=i.catalog_id
 where i.id=p_inventory and i.user_id=auth.uid() for update of i;
 if item is null then raise exception 'This decoration is not in your collection'; end if;
 if p_facing is null or p_facing not between 0 and 3 or (item<>'bench' and p_facing<>0) then
  raise exception 'Invalid decoration facing';
 end if;
 if dest_u is null or dest_v is null or dest_u not between -12+item_radius and 32-item_radius or dest_v not between -11+item_radius and 29-item_radius then
  raise exception 'Choose a spot inside the garden';
 end if;
 angle := atan2(dest_v-11.15,dest_u+1.7);
 if least(sqrt(((dest_u-3.1)/(2.25+item_radius))^2+((dest_v-11.2)/(2.9+item_radius))^2),
          sqrt(((dest_u+1.7)/(5.8+item_radius))^2+((dest_v-11.15)/(3.35+item_radius))^2))
     < 1+.035*sin(angle*5)+.02*cos(angle*7) then raise exception 'The pond is in the way'; end if;
 if exists (select 1 from private.decoration_obstacles p where private.footprint_overlaps(dest_u,dest_v,item_radius,p.u,p.v,p.radius)) then
  raise exception 'Scenery is in the way';
 end if;
 if exists (select 1 from private.decoration_flower_points p where
    (p.spot<15 or exists(select 1 from public.seeds s where s.spot=p.spot and s.removed_at is null
       and (s.opened_at is null or s.opened_at>clock_timestamp()-interval '2 minutes')))
    and private.footprint_overlaps(dest_u,dest_v,item_radius,p.u,p.v,case when p.spot<15 then .82 else .58 end)) then
  raise exception 'A flower bed is in the way';
 end if;
 if exists (select 1 from private.decoration_gift_points g join public.gifts present on present.location=g.location
   where present.claimed_at is null and private.footprint_overlaps(dest_u,dest_v,item_radius,g.u,g.v,.4)) then
  raise exception 'A gift is in the way';
 end if;
 if exists (select 1 from public.decorations d join public.store_catalog c on c.id=d.catalog_id
   left join private.legacy_decoration_points p on p.slot=d.slot
   where d.inventory_id<>p_inventory and private.footprint_overlaps(dest_u,dest_v,item_radius,
       coalesce(d.placement_u,p.u),coalesce(d.placement_v,p.v),private.decoration_radius(c.id,c.placement_size))) then
  raise exception 'Another decoration is in the way';
 end if;

 select d.slot into target_slot from public.decorations d where d.inventory_id=p_inventory;
 if found then
  -- Keeping the parent slot also keeps any planted lilies and their saved memories.
  update public.decorations set placement_u=dest_u,placement_v=dest_v,facing=p_facing where inventory_id=p_inventory;
 else
  select id into target_slot from public.decoration_slots where placed_inventory=p_inventory;
  if not found then
   insert into public.decoration_slots(id,capacity,placed_inventory)
   values (nextval('private.free_decoration_slot'),3,p_inventory) returning id into target_slot;
  end if;
  insert into public.decorations(inventory_id,catalog_id,slot,placement_u,placement_v,facing)
  values(p_inventory,item,target_slot,dest_u,dest_v,p_facing);
 end if;

 if item='koi-pond' then
  insert into public.planting_spots(id,x,y,habitat,pond_slot)
  select 1000+target_slot*3+i,round(320+(dest_u-dest_v)*16+dx),round(64+(dest_u+dest_v)*8+dy),'water',target_slot
  from (values (0,-15,1),(1,0,-8),(2,15,2)) as lily(i,dx,dy)
  on conflict(id) do nothing;
 end if;
end $$;

create function public.place_decoration_at(p_inventory uuid,p_u numeric,p_v numeric,p_facing integer)
returns void language sql security invoker set search_path='' as $$
 select private.place_decoration_at(p_inventory,p_u,p_v,p_facing)
$$;

revoke execute on function public.place_decoration_at(uuid,numeric,numeric,integer)
 from public,anon;
revoke execute on function private.place_decoration_at(uuid,numeric,numeric,integer)
 from public,anon;
grant execute on function public.place_decoration_at(uuid,numeric,numeric,integer),
 private.place_decoration_at(uuid,numeric,numeric,integer) to authenticated;

commit;
