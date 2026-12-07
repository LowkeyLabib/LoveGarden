insert into public.store_catalog (id, name, description, price, category, placement_size)
values ('cat-house', 'Cat House', 'A sheltered porch with two soft beds for garden naps.', 180, 'DECORATION', 2)
on conflict (id) do nothing;
