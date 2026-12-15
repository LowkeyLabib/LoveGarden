insert into public.store_catalog (id, name, description, price, category, placement_size)
values ('ferris-wheel', 'Mini Ferris Wheel', 'A little pastel wheel that turns all day and lights up after dark.', 750, 'DECORATION', 3)
on conflict (id) do nothing;
