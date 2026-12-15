begin;

insert into public.store_catalog (id, name, description, price, category, placement_size) values
 ('wind-chimes', 'Wind Chimes', 'Brass chimes and a little heart sail on a wooden post.', 50, 'DECORATION', 1),
 ('clay-pots', 'Clay Pots', 'Two terracotta pots of trailing ivy and pink blooms.', 40, 'DECORATION', 1)
on conflict (id) do nothing;

with sets(id, name, description, price, rarity) as (
 values
  ('winter-shawl-set', 'Winter Shawl Set', 'A knit sweater and a green kameez, each with a maroon embroidered shawl.', 500, 'epic'),
  ('matching-knit-sweaters', 'Matching Knit Sweaters', 'Red and cream knits with a heart over each chest.', 400, 'rare'),
  ('gothic-velvet-set', 'Gothic Velvet Set', 'An all-black punk jacket and a black velvet gown with lace.', 600, 'epic')
), store_items as (
 insert into public.store_catalog (id, name, description, price, category)
 select id, name, description, price, 'FASHION' from sets
 on conflict (id) do nothing
 returning id
), fashion_items as (
 insert into public.fashion_catalog (catalog_id, slot, rarity, ownership_target, matching_set_id)
 select s.id, 'outfit', s.rarity, 'BOTH', s.id from sets s join store_items using (id)
 returning catalog_id
)
insert into public.fashion_variants (catalog_id, character, slot, sprite_ref)
select f.catalog_id, wearer.character, 'outfit', 'fashion/' || lower(wearer.character) || '/' || f.catalog_id
from fashion_items f cross join (values ('LABIB'), ('MEHEZAD')) as wearer(character);

commit;
