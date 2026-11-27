-- Limite de 20 propostas por usuário nas últimas 24 horas (janela móvel, sem
-- depender de fuso horário). Evita que alguém encha a caixa de mensagens dos outros.
-- Mantém todas as regras de 20261128010000_trade_one_sided.sql.
-- `create or replace` mantém os GRANTs já concedidos à função.

create index if not exists trades_proposer_created on public.trades (proposer_id, created_at);
drop index if exists public.trades_proposer; -- coberto pelo índice acima

create or replace function public.create_trade(p_receiver uuid, p_get text[], p_give text[])
returns uuid language plpgsql security definer set search_path = public as $$
declare
  v_trade uuid;
  v_me uuid := auth.uid();
  v_give text[] := coalesce(p_give, '{}');
  v_daily_limit constant int := 20;
begin
  if v_me is null then raise exception 'não autenticado'; end if;
  if v_me = p_receiver then raise exception 'não dá para trocar com você mesmo'; end if;
  if coalesce(array_length(p_get, 1), 0) = 0 then
    raise exception 'escolha pelo menos uma carta para receber';
  end if;

  -- Uma proposta por vez por usuário: sem isto, duas chamadas simultâneas
  -- contariam 19 cada uma e passariam do limite.
  perform pg_advisory_xact_lock(hashtextextended('create_trade:' || v_me::text, 0));
  if (select count(*) from trades
      where proposer_id = v_me and created_at > now() - interval '24 hours') >= v_daily_limit then
    raise exception 'Você chegou ao limite de % propostas em 24 horas. Tente de novo mais tarde.', v_daily_limit
      using errcode = 'P0001', hint = 'daily_trade_limit';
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
