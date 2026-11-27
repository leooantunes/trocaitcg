-- create_trade não exige mais oferecer cartas: quem propõe pode só pedir cartas
-- e combinar no chat a compra (valor) ou outra contrapartida. A proposta ainda
-- precisa pedir pelo menos uma carta.
-- `create or replace` mantém os GRANTs já concedidos à função.

create or replace function public.create_trade(p_receiver uuid, p_get text[], p_give text[])
returns uuid language plpgsql security definer set search_path = public as $$
declare
  v_trade uuid;
  v_me uuid := auth.uid();
  v_give text[] := coalesce(p_give, '{}');
begin
  if v_me is null then raise exception 'não autenticado'; end if;
  if v_me = p_receiver then raise exception 'não dá para trocar com você mesmo'; end if;
  if coalesce(array_length(p_get, 1), 0) = 0 then
    raise exception 'escolha pelo menos uma carta para receber';
  end if;

  -- garante que as cartas estão mesmo nas listas certas
  if exists (select 1 from unnest(p_get) c where not exists (
      select 1 from user_cards where user_id = p_receiver and card_id = c and kind = 'have')) then
    raise exception 'carta indisponível';
  end if;
  if exists (select 1 from unnest(v_give) c where not exists (
      select 1 from user_cards where user_id = v_me and card_id = c and kind = 'have')) then
    raise exception 'você não tem essa carta na lista';
  end if;

  insert into trades (proposer_id, receiver_id) values (v_me, p_receiver) returning id into v_trade;
  insert into trade_items (trade_id, card_id, from_user, to_user)
    select v_trade, c, p_receiver, v_me from unnest(p_get) c
    union all
    select v_trade, c, v_me, p_receiver from unnest(v_give) c;
  insert into messages (trade_id, sender_id, body)
    values (v_trade, null,
      case when coalesce(array_length(v_give, 1), 0) = 0
        then 'Proposta enviada sem cartas em troca. Combinem aqui o valor da compra (ou outra contrapartida) e o ponto de encontro.'
        else 'Proposta enviada. Combinem aqui o ponto de encontro.'
      end);
  return v_trade;
end;
$$;
