-- find_matches passa a incluir quem tem cartas que eu procuro, mesmo que essa
-- pessoa não procure nenhuma das minhas repetidas ("match de mão única").
-- give_cards vem como [] nesses casos. Matches duplos continuam primeiro.
-- `create or replace` mantém os GRANTs já concedidos à função.

create or replace function public.find_matches(p_scope text default 'city')
returns table (
  user_id      uuid,
  display_name text,
  neighborhood text,
  store        text,
  get_cards    jsonb,
  give_cards   jsonb,
  get_count    int,
  give_count   int
)
language sql stable security invoker set search_path = public as $$
  with me as (
    select * from profiles where id = auth.uid()
  ),
  they_have as (   -- cartas que eu procuro e outros têm repetidas
    select o.user_id, o.card_id
    from user_cards w
    join user_cards o on o.card_id = w.card_id and o.kind = 'have' and o.user_id <> w.user_id
    where w.user_id = auth.uid() and w.kind = 'want'
  ),
  they_want as (   -- cartas que eu tenho repetidas e outros procuram
    select o.user_id, o.card_id
    from user_cards h
    join user_cards o on o.card_id = h.card_id and o.kind = 'want' and o.user_id <> h.user_id
    where h.user_id = auth.uid() and h.kind = 'have'
  ),
  agg as (
    select p.id, p.display_name, p.neighborhood, p.store,
      (select jsonb_agg(jsonb_build_object('id', c.id, 'name', c.name, 'set_name', c.set_name, 'types', c.types, 'image_url', c.image_url))
         from they_have th join cards c on c.id = th.card_id where th.user_id = p.id) as get_cards,
      coalesce(
        (select jsonb_agg(jsonb_build_object('id', c.id, 'name', c.name, 'set_name', c.set_name, 'types', c.types, 'image_url', c.image_url))
           from they_want tw join cards c on c.id = tw.card_id where tw.user_id = p.id),
        '[]'::jsonb) as give_cards
    from profiles p, me
    where p.id <> me.id
      and lower(p.city) = lower(me.city)
      and (p_scope <> 'store' or (me.store is not null and lower(p.store) = lower(me.store)))
  )
  select id, display_name, neighborhood, store, get_cards, give_cards,
         jsonb_array_length(get_cards), jsonb_array_length(give_cards)
  from agg
  where get_cards is not null
  order by (jsonb_array_length(give_cards) > 0) desc,
           least(jsonb_array_length(get_cards), jsonb_array_length(give_cards)) desc,
           jsonb_array_length(get_cards) + jsonb_array_length(give_cards) desc
  limit 50;
$$;
