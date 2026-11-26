-- TrocaíTcg — esquema inicial
-- Rode com: supabase db push   (ou cole no SQL Editor do painel)

create extension if not exists pg_trgm;

-- ---------------------------------------------------------------
-- Perfis
-- ---------------------------------------------------------------
create table public.profiles (
  id           uuid primary key references auth.users (id) on delete cascade,
  display_name text not null check (char_length(display_name) between 2 and 40),
  city         text not null,
  neighborhood text,
  store        text,               -- loja onde costuma jogar
  created_at   timestamptz not null default now()
);

-- ---------------------------------------------------------------
-- Catálogo de cartas (preenchido pelo backend em /server)
-- ---------------------------------------------------------------
create table public.cards (
  id         text primary key,      -- id do TCGdex, ex: "sv03.5-006"
  name       text not null,
  set_id     text not null,
  set_name   text not null,
  local_id   text,                  -- número na coleção
  rarity     text,
  types      text[] default '{}',
  image_url  text,                  -- sem extensão; o app adiciona /low.webp
  updated_at timestamptz not null default now()
);
create index cards_name_trgm on public.cards using gin (name gin_trgm_ops);

-- ---------------------------------------------------------------
-- Lista do usuário: "tenho repetidas" e "procuro"
-- ---------------------------------------------------------------
create type public.list_kind as enum ('have', 'want');
create type public.card_condition as enum ('NM', 'LP', 'MP', 'HP', 'DMG');

create table public.user_cards (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null references public.profiles (id) on delete cascade,
  card_id    text not null references public.cards (id),
  kind       public.list_kind not null,
  quantity   int not null default 1 check (quantity between 1 and 99),
  condition  public.card_condition not null default 'NM',
  language   text not null default 'PT',
  created_at timestamptz not null default now(),
  unique (user_id, card_id, kind)
);
create index user_cards_card_kind on public.user_cards (card_id, kind);

-- ---------------------------------------------------------------
-- Trocas, itens e mensagens
-- ---------------------------------------------------------------
create type public.trade_status as enum ('proposed', 'accepted', 'scheduled', 'completed', 'cancelled');

create table public.trades (
  id            uuid primary key default gen_random_uuid(),
  proposer_id   uuid not null references public.profiles (id),
  receiver_id   uuid not null references public.profiles (id),
  status        public.trade_status not null default 'proposed',
  meeting_place text,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  check (proposer_id <> receiver_id)
);

create table public.trade_items (
  id        uuid primary key default gen_random_uuid(),
  trade_id  uuid not null references public.trades (id) on delete cascade,
  card_id   text not null references public.cards (id),
  from_user uuid not null references public.profiles (id),
  to_user   uuid not null references public.profiles (id)
);

create table public.messages (
  id         uuid primary key default gen_random_uuid(),
  trade_id   uuid not null references public.trades (id) on delete cascade,
  sender_id  uuid references public.profiles (id), -- null = mensagem do sistema
  body       text not null check (char_length(body) between 1 and 1000),
  created_at timestamptz not null default now()
);
create index messages_trade on public.messages (trade_id, created_at);

-- ---------------------------------------------------------------
-- RLS
-- ---------------------------------------------------------------
alter table public.profiles    enable row level security;
alter table public.cards       enable row level security;
alter table public.user_cards  enable row level security;
alter table public.trades      enable row level security;
alter table public.trade_items enable row level security;
alter table public.messages    enable row level security;

create policy "perfis visíveis para logados" on public.profiles
  for select to authenticated using (true);
create policy "cria o próprio perfil" on public.profiles
  for insert to authenticated with check (id = auth.uid());
create policy "edita o próprio perfil" on public.profiles
  for update to authenticated using (id = auth.uid());

create policy "catálogo público" on public.cards
  for select to authenticated using (true);

-- As listas precisam ser legíveis para o cruzamento de matches.
create policy "listas visíveis para logados" on public.user_cards
  for select to authenticated using (true);
create policy "gerencia a própria lista" on public.user_cards
  for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());

create or replace function public.is_trade_participant(p_trade uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from trades t
    where t.id = p_trade and auth.uid() in (t.proposer_id, t.receiver_id)
  );
$$;

create policy "participantes veem a troca" on public.trades
  for select to authenticated using (auth.uid() in (proposer_id, receiver_id));
create policy "participantes atualizam a troca" on public.trades
  for update to authenticated using (auth.uid() in (proposer_id, receiver_id));

create policy "participantes veem os itens" on public.trade_items
  for select to authenticated using (public.is_trade_participant(trade_id));

create policy "participantes veem mensagens" on public.messages
  for select to authenticated using (public.is_trade_participant(trade_id));
create policy "participantes enviam mensagens" on public.messages
  for insert to authenticated
  with check (sender_id = auth.uid() and public.is_trade_participant(trade_id));

-- ---------------------------------------------------------------
-- RPC: matches duplos (eles têm o que eu procuro E procuram o que eu tenho)
-- p_scope: 'city' | 'store'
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
      (select jsonb_agg(jsonb_build_object('id', c.id, 'name', c.name, 'set_name', c.set_name, 'types', c.types, 'image_url', c.image_url))
         from they_want tw join cards c on c.id = tw.card_id where tw.user_id = p.id) as give_cards
    from profiles p, me
    where p.id <> me.id
      and lower(p.city) = lower(me.city)
      and (p_scope <> 'store' or (me.store is not null and lower(p.store) = lower(me.store)))
  )
  select id, display_name, neighborhood, store, get_cards, give_cards,
         jsonb_array_length(get_cards), jsonb_array_length(give_cards)
  from agg
  where get_cards is not null and give_cards is not null
  order by least(jsonb_array_length(get_cards), jsonb_array_length(give_cards)) desc,
           jsonb_array_length(get_cards) + jsonb_array_length(give_cards) desc
  limit 50;
$$;

-- ---------------------------------------------------------------
-- RPC: cria a proposta de troca de forma atômica
-- ---------------------------------------------------------------
create or replace function public.create_trade(p_receiver uuid, p_get text[], p_give text[])
returns uuid language plpgsql security definer set search_path = public as $$
declare
  v_trade uuid;
  v_me uuid := auth.uid();
begin
  if v_me is null then raise exception 'não autenticado'; end if;
  if coalesce(array_length(p_get, 1), 0) = 0 or coalesce(array_length(p_give, 1), 0) = 0 then
    raise exception 'a troca precisa ter cartas dos dois lados';
  end if;

  -- garante que as cartas estão mesmo nas listas certas
  if exists (select 1 from unnest(p_get) c where not exists (
      select 1 from user_cards where user_id = p_receiver and card_id = c and kind = 'have')) then
    raise exception 'carta indisponível';
  end if;
  if exists (select 1 from unnest(p_give) c where not exists (
      select 1 from user_cards where user_id = v_me and card_id = c and kind = 'have')) then
    raise exception 'você não tem essa carta na lista';
  end if;

  insert into trades (proposer_id, receiver_id) values (v_me, p_receiver) returning id into v_trade;
  insert into trade_items (trade_id, card_id, from_user, to_user)
    select v_trade, c, p_receiver, v_me from unnest(p_get) c
    union all
    select v_trade, c, v_me, p_receiver from unnest(p_give) c;
  insert into messages (trade_id, sender_id, body)
    values (v_trade, null, 'Proposta enviada. Combinem aqui o ponto de encontro.');
  return v_trade;
end;
$$;

-- Mensagem automática quando o status muda
create or replace function public.on_trade_status()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  -- só o status e o local podem mudar, e em transições válidas
  if (new.proposer_id, new.receiver_id) is distinct from (old.proposer_id, old.receiver_id) then
    raise exception 'participantes não podem mudar';
  end if;
  if new.status is distinct from old.status and not (
       (old.status = 'proposed'  and new.status = 'accepted'  and auth.uid() = old.receiver_id)
    or (old.status = 'proposed'  and new.status = 'cancelled')
    or (old.status = 'accepted'  and new.status in ('scheduled', 'cancelled'))
    or (old.status = 'scheduled' and new.status in ('completed', 'cancelled'))
  ) then
    raise exception 'mudança de status inválida: % → %', old.status, new.status;
  end if;
  if new.status is distinct from old.status then
    new.updated_at := now();
    insert into messages (trade_id, sender_id, body) values (new.id, null,
      case new.status
        when 'accepted'  then 'Troca aceita!'
        when 'scheduled' then 'Encontro marcado' || coalesce(': ' || new.meeting_place, '.')
        when 'completed' then 'Troca concluída. Boas coleções!'
        when 'cancelled' then 'Troca cancelada.'
        else 'Status atualizado.'
      end);
  end if;
  return new;
end;
$$;
create trigger trades_status before update on public.trades
  for each row execute function public.on_trade_status();

-- Realtime
alter publication supabase_realtime add table public.messages;
alter publication supabase_realtime add table public.trades;
