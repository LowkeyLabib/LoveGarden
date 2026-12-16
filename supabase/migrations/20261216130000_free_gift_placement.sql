-- Hide a gift anywhere in the garden, the same way decorations are placed.
-- Additive only: two position columns, a sequence for new hiding-place rows, a shared
-- placement check, and a new hide_gift_at RPC. Gifts in the ten original hiding places
-- keep working, and so does the old hide_gift RPC for app versions that are still cached.
begin;

alter table public.gifts
 add column placement_u double precision,
 add column placement_v double precision,
 add check ((placement_u is null) = (placement_v is null));

-- Like free decorations, each freely placed gift gets its own hiding-place row, so the
-- location column and the one-gift-per-place rule stay as they are.
create sequence private.free_gift_location start 1000 maxvalue 2147483647;

-- New columns appear in the public read view (columns are only added at the end).
create or replace view public.garden_gifts with (security_invoker=true) as
 select * from public.gifts where claimed_at is null or claimed_at>now()-interval '2 minutes';

-- Where an unclaimed gift sits, wherever it was hidden.
create function private.gift_point(g public.gifts) returns table(u double precision,v double precision)
language sql stable set search_path='' as $$
 select coalesce(g.placement_u,p.u),coalesce(g.placement_v,p.v)
 from (select 1) one left join private.decoration_gift_points p on p.location=g.location
$$;

-- One rule for anything placed on the ground: what, if anything, is in the way.
-- p_inventory is the decoration being moved (it never blocks itself).
create function private.placement_blocker(dest_u double precision,dest_v double precision,p_radius double precision,p_inventory uuid)
returns text language plpgsql stable set search_path='' as $$
declare angle double precision;
begin
 if dest_u is null or dest_v is null or dest_u not between -12+p_radius and 32-p_radius or dest_v not between -11+p_radius and 29-p_radius then
  return 'Choose a spot inside the garden';
 end if;
 angle := atan2(dest_v-11.15,dest_u+1.7);
 if least(sqrt(((dest_u-3.1)/(2.25+p_radius))^2+((dest_v-11.2)/(2.9+p_radius))^2),
          sqrt(((dest_u+1.7)/(5.8+p_radius))^2+((dest_v-11.15)/(3.35+p_radius))^2))
     < 1+.035*sin(angle*5)+.02*cos(angle*7) then return 'The pond is in the way'; end if;
 if exists (select 1 from private.decoration_obstacles p where private.footprint_overlaps(dest_u,dest_v,p_radius,p.u,p.v,p.radius)) then
  return 'Scenery is in the way';
 end if;
 if exists (select 1 from private.decoration_flower_points p where
    (p.spot<15 or exists(select 1 from public.seeds s where s.spot=p.spot and s.removed_at is null
       and (s.opened_at is null or s.opened_at>clock_timestamp()-interval '2 minutes')))
    and private.footprint_overlaps(dest_u,dest_v,p_radius,p.u,p.v,case when p.spot<15 then .82 else .58 end)) then
  return 'A flower bed is in the way';
 end if;
 if exists (select 1 from public.gifts present cross join lateral private.gift_point(present) gp
   where present.claimed_at is null and gp.u is not null and private.footprint_overlaps(dest_u,dest_v,p_radius,gp.u,gp.v,.4)) then
  return 'A gift is in the way';
 end if;
 if exists (select 1 from public.decorations d join public.store_catalog c on c.id=d.catalog_id
   left join private.legacy_decoration_points p on p.slot=d.slot
   where d.inventory_id is distinct from p_inventory and private.footprint_overlaps(dest_u,dest_v,p_radius,
       coalesce(d.placement_u,p.u),coalesce(d.placement_v,p.v),private.decoration_radius(c.id,c.placement_size))) then
  return 'Another decoration is in the way';
 end if;
 return null;
end $$;

-- Old app versions still hide gifts in the ten original places: refuse one that would
-- sit on top of a gift hidden there freely.
create or replace function private.check_gift_placement() returns trigger
language plpgsql set search_path='' as $$
begin
 if exists (select 1 from private.decoration_gift_points g
   join public.decorations d on d.placement_u is not null
   join public.store_catalog c on c.id=d.catalog_id
   where g.location=new.location and private.footprint_overlaps(g.u,g.v,.4,d.placement_u,d.placement_v,
         private.decoration_radius(c.id,c.placement_size))) then
  raise exception 'A decoration covers this hiding place';
 end if;
 if new.placement_u is null and exists (select 1 from private.decoration_gift_points g
   join public.gifts present on present.claimed_at is null and present.placement_u is not null
   where g.location=new.location and private.footprint_overlaps(g.u,g.v,.4,present.placement_u,present.placement_v,.4)) then
  raise exception 'A gift is in the way';
 end if;
 return new;
end $$;

-- Decorations now use the shared check, which also sees freely hidden gifts.
create or replace function private.place_decoration_at(p_inventory uuid,p_u numeric,p_v numeric,p_facing integer)
returns void language plpgsql security definer set search_path='' as $$
declare item text; target_slot integer; item_radius double precision; blocker text;
 dest_u double precision := round(p_u,3); dest_v double precision := round(p_v,3);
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
 blocker := private.placement_blocker(dest_u,dest_v,item_radius,p_inventory);
 if blocker is not null then raise exception '%',blocker; end if;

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

create function private.hide_gift_at(p_id uuid,p_u numeric,p_v numeric,p_kind text,p_message text,p_spotify text,p_photo text,p_caption text)
returns uuid language plpgsql security definer set search_path='' as $$
declare blocker text; spot integer;
 dest_u double precision := round(p_u,3); dest_v double precision := round(p_v,3);
begin
 perform private.require_role('GARDENER');
 perform pg_catalog.pg_advisory_xact_lock(20261214,742);
 -- A retried request returns the gift it already hid.
 if exists(select 1 from public.gifts where id=p_id) then return p_id; end if;
 perform private.validate_content(p_message,p_spotify,p_photo,p_caption);
 if not exists(select 1 from public.gift_types where id=p_kind) then raise exception 'Choose a gift'; end if;
 blocker := private.placement_blocker(dest_u,dest_v,.4,null);
 if blocker is not null then raise exception '%',blocker; end if;
 insert into public.gift_locations(id,name) values(nextval('private.free_gift_location'),'Somewhere in the garden')
 returning id into spot;
 insert into public.gifts(id,location,kind,placement_u,placement_v) values(p_id,spot,p_kind,dest_u,dest_v);
 insert into public.gift_content values(p_id,coalesce(p_message,''),p_spotify,p_photo,coalesce(p_caption,''));
 return p_id;
end $$;
create function public.hide_gift_at(p_id uuid,p_u numeric,p_v numeric,p_kind text,p_message text,p_spotify text,p_photo text,p_caption text)
returns uuid language sql security invoker set search_path='' as $$
 select private.hide_gift_at(p_id,p_u,p_v,p_kind,p_message,p_spotify,p_photo,p_caption)
$$;

revoke all on function private.gift_point(public.gifts), private.placement_blocker(double precision,double precision,double precision,uuid)
 from public, anon, authenticated;
revoke all on function private.hide_gift_at(uuid,numeric,numeric,text,text,text,text,text),
 public.hide_gift_at(uuid,numeric,numeric,text,text,text,text,text) from public, anon;
grant execute on function private.hide_gift_at(uuid,numeric,numeric,text,text,text,text,text),
 public.hide_gift_at(uuid,numeric,numeric,text,text,text,text,text) to authenticated;

commit;
