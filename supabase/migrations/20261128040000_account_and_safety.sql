-- Exigências da App Store:
--   5.1.1(v) excluir a conta pelo próprio app;
--   1.2      bloquear usuários e denunciar conteúdo (app com chat e perfis públicos).

-- ---------------------------------------------------------------
-- Bloqueios
-- ---------------------------------------------------------------
create table public.blocks (
  blocker_id uuid not null references public.profiles (id) on delete cascade,
  blocked_id uuid not null references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (blocker_id, blocked_id),
  check (blocker_id <> blocked_id)
);
create index blocks_blocked on public.blocks (blocked_id);
alter table public.blocks enable row level security;

create policy "vê os próprios bloqueios" on public.blocks
  for select to authenticated using (blocker_id = (select auth.uid()));
create policy "bloqueia" on public.blocks
  for insert to authenticated with check (blocker_id = (select auth.uid()));
create policy "desbloqueia" on public.blocks
  for delete to authenticated using (blocker_id = (select auth.uid()));

grant select, delete on public.blocks to authenticated;
grant insert (blocker_id, blocked_id) on public.blocks to authenticated;

/** Há bloqueio entre o usuário atual e `p_other`, em qualquer sentido? */
create or replace function public.is_blocked_with(p_other uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from blocks
    where (blocker_id = auth.uid() and blocked_id = p_other)
       or (blocker_id = p_other and blocked_id = auth.uid())
  );
$$;

/** A troca envolve alguém com quem há bloqueio? */
create or replace function public.trade_is_blocked(p_trade uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from trades t join blocks b
      on (b.blocker_id = t.proposer_id and b.blocked_id = t.receiver_id)
      or (b.blocker_id = t.receiver_id and b.blocked_id = t.proposer_id)
    where t.id = p_trade
  );
$$;

-- ---------------------------------------------------------------
-- Denúncias (revisadas pelo time no painel do Supabase)
-- ---------------------------------------------------------------
create table public.reports (
  id          uuid primary key default gen_random_uuid(),
  reporter_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  reported_id uuid not null references public.profiles (id) on delete cascade,
  trade_id    uuid references public.trades (id) on delete set null,
  reason      text not null check (reason in ('ofensivo', 'golpe', 'spam', 'improprio', 'outro')),
  details     text check (char_length(details) <= 500),
  status      text not null default 'aberta' check (status in ('aberta', 'resolvida')),
  created_at  timestamptz not null default now(),
  check (reporter_id <> reported_id)
);
create index reports_open on public.reports (created_at) where status = 'aberta';
alter table public.reports enable row level security;
-- O usuário só registra denúncias; ler e resolver é tarefa do time (service_role / painel).
create policy "denuncia" on public.reports
  for insert to authenticated with check (reporter_id = (select auth.uid()));
grant insert (reported_id, trade_id, reason, details) on public.reports to authenticated;

/** Denuncia e já bloqueia a pessoa, numa operação só. */
create or replace function public.report_user(p_reported uuid, p_reason text, p_details text default null, p_trade uuid default null)
returns void language plpgsql security invoker set search_path = public as $$
begin
  insert into reports (reported_id, trade_id, reason, details)
    values (p_reported, p_trade, p_reason, nullif(trim(p_details), ''));
  insert into blocks (blocker_id, blocked_id) values (auth.uid(), p_reported)
    on conflict do nothing;
end;
$$;

-- ---------------------------------------------------------------
-- Bloqueio vale em matches, propostas e mensagens
-- ---------------------------------------------------------------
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
  they_have as (
    select o.user_id, o.card_id
    from user_cards w
    join user_cards o on o.card_id = w.card_id and o.kind = 'have' and o.user_id <> w.user_id
    where w.user_id = auth.uid() and w.kind = 'want'
  ),
  they_want as (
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
      and not public.is_blocked_with(p.id)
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
  if public.is_blocked_with(p_receiver) then raise exception 'Não é possível propor troca para essa pessoa.'; end if;
  if coalesce(array_length(p_get, 1), 0) = 0 then
    raise exception 'escolha pelo menos uma carta para receber';
  end if;

  perform pg_advisory_xact_lock(hashtextextended('create_trade:' || v_me::text, 0));
  if (select count(*) from trades
      where proposer_id = v_me and created_at > now() - interval '24 hours') >= v_daily_limit then
    raise exception 'Você chegou ao limite de % propostas em 24 horas. Tente de novo mais tarde.', v_daily_limit
      using errcode = 'P0001', hint = 'daily_trade_limit';
  end if;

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

drop policy "participantes enviam mensagens" on public.messages;
create policy "participantes enviam mensagens" on public.messages
  for insert to authenticated
  with check (sender_id = (select auth.uid()) and public.is_trade_participant(trade_id) and not public.trade_is_blocked(trade_id));

-- ---------------------------------------------------------------
-- Excluir a própria conta (apaga tudo: trocas, conversas, listas, perfil e login)
-- ---------------------------------------------------------------
create or replace function public.delete_my_account()
returns void language plpgsql security definer set search_path = public as $$
declare
  v_me uuid := auth.uid();
begin
  if v_me is null then raise exception 'não autenticado'; end if;
  -- trocas em que participa (itens e mensagens vão junto por cascade)
  delete from trades where proposer_id = v_me or receiver_id = v_me;
  -- o login; o perfil, as listas, bloqueios e denúncias caem por cascade
  delete from auth.users where id = v_me;
end;
$$;

-- ---------------------------------------------------------------
-- Permissões das funções novas: só para quem está logado
-- ---------------------------------------------------------------
revoke execute on function public.is_blocked_with(uuid) from public, anon;
revoke execute on function public.trade_is_blocked(uuid) from public, anon;
revoke execute on function public.report_user(uuid, text, text, uuid) from public, anon;
revoke execute on function public.delete_my_account() from public, anon;
grant execute on function public.is_blocked_with(uuid) to authenticated;
grant execute on function public.trade_is_blocked(uuid) to authenticated;
grant execute on function public.report_user(uuid, text, text, uuid) to authenticated;
grant execute on function public.delete_my_account() to authenticated;
