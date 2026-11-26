-- Algumas cartas de exemplo para testar sem rodar o sync do catálogo.
-- O catálogo real é importado por /server (npm run sync).
insert into public.cards (id, name, set_id, set_name, local_id, rarity, types) values
  ('seed-001', 'Charizard ex',  'seed', 'Coleção de teste', '001', 'Double Rare', '{Fire}'),
  ('seed-002', 'Greninja',      'seed', 'Coleção de teste', '002', 'Rare',        '{Water}'),
  ('seed-003', 'Gardevoir ex',  'seed', 'Coleção de teste', '003', 'Double Rare', '{Psychic}'),
  ('seed-004', 'Pikachu ex',    'seed', 'Coleção de teste', '004', 'Double Rare', '{Lightning}'),
  ('seed-005', 'Umbreon ex',    'seed', 'Coleção de teste', '005', 'Double Rare', '{Darkness}'),
  ('seed-006', 'Sceptile',      'seed', 'Coleção de teste', '006', 'Rare',        '{Grass}'),
  ('seed-007', 'Mewtwo ex',     'seed', 'Coleção de teste', '007', 'Double Rare', '{Psychic}'),
  ('seed-008', 'Lugia V',       'seed', 'Coleção de teste', '008', 'Ultra Rare',  '{Colorless}')
on conflict (id) do nothing;
