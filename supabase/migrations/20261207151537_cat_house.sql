insert into public.store_catalog (id, name, description, price, category, placement_size)
values ('cat-house', 'Moon Nook Cat House', 'A crescent-roofed porch with two soft beds for garden naps.', 180, 'DECORATION', 2)
on conflict (id) do nothing;
