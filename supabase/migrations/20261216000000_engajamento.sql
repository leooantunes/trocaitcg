-- Pacote de melhorias (2026-12-16):
--   1. push de "novo match perto de você"
--   2. concluir a troca atualiza as listas dos dois lados
--   3. sugestão de lojas da cidade (nomes já usados por outros jogadores)
--   4. reputação: avaliação depois da troca
--   5. foto da carta real (Storage)
--   6. data e hora do encontro (lembrete local no app)
--   7. contraproposta
--   9. agenda das lojas: "vou estar na loja tal dia"
--  11. preço de referência (Cardmarket, via TCGdex)

-- ---------------------------------------------------------------
-- 11. Preço de referência no catálogo (preenchido por server/ npm run sync:prices)
-- ---------------------------------------------------------------
alter table public.cards
  add column if not exists price_eur numeric(10, 2),
  add column if not exists price_updated_at timestamptz;

-- ---------------------------------------------------------------
-- 6 e 7. Trocas: horário do encontro e de quem é a vez de responder
-- ---------------------------------------------------------------
alter table public.trades
  add column if not exists meeting_at timestamptz,
  -- quem precisa aceitar/recusar agora; null = o destinatário original (receiver_id)
  add column if not exists responder_id uuid references public.profiles (id) on delete cascade;

grant update (status, meeting_place, meeting_at) on public.trades to authenticated;

-- Mesmas regras de antes, com três mudanças:
--   * quem aceita é o "da vez" (responder_id), por causa da contraproposta;
--   * a mensagem de encontro não repete o horário (o app mostra no fuso de cada um);
--   * ao concluir, tira as cartas das listas: quem deu perde uma repetida, quem recebeu
--     tira a carta da procura. Sem isso, a pessoa seguia dando match com carta que já trocou.
create or replace function public.on_trade_status()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if (new.proposer_id, new.receiver_id) is distinct from (old.proposer_id, old.receiver_id) then
    raise exception 'participantes não podem mudar';
  end if;
  if new.status is distinct from old.status and not (
       (old.status = 'proposed'  and new.status = 'accepted'
          and auth.uid() = coalesce(old.responder_id, old.receiver_id))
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
        when 'completed' then 'Troca concluída. Boas coleções! As cartas já saíram das listas de vocês.'
        when 'cancelled' then 'Troca cancelada.'
        else 'Status atualizado.'
      end);

    if new.status = 'completed' then
      -- Primeiro apaga quem só tinha uma; depois desconta de quem tinha mais.
      -- (Na ordem inversa, a de 2 viraria 1 e seria apagada em seguida.)
      delete from user_cards uc
        using trade_items ti
        where ti.trade_id = new.id and uc.user_id = ti.from_user and uc.card_id = ti.card_id
          and uc.kind = 'have' and uc.quantity <= 1;
      update user_cards uc set quantity = uc.quantity - 1
        from trade_items ti
        where ti.trade_id = new.id and uc.user_id = ti.from_user and uc.card_id = ti.card_id
          and uc.kind = 'have' and uc.quantity > 1;
      delete from user_cards uc
        using trade_items ti
        where ti.trade_id = new.id and uc.user_id = ti.to_user and uc.card_id = ti.card_id
          and uc.kind = 'want';
    end if;
  end if;
  return new;
end;
$$;
revoke execute on function public.on_trade_status() from public, anon, authenticated;

-- ---------------------------------------------------------------
-- 7. Contraproposta: quem está "da vez" troca as cartas e devolve a vez
-- ---------------------------------------------------------------
create or replace function public.counter_trade(p_trade uuid, p_get text[], p_give text[])
returns void language plpgsql security definer set search_path = public as $$
declare
  v_me    uuid := auth.uid();
  v_t     trades;
  v_other uuid;
  v_get   text[] := coalesce(p_get, '{}');
  v_give  text[] := coalesce(p_give, '{}');
  v_name  text;
begin
  if v_me is null then raise exception 'não autenticado'; end if;
  select * into v_t from trades where id = p_trade for update;
  if not found or v_me not in (v_t.proposer_id, v_t.receiver_id) then
    raise exception 'troca não encontrada';
  end if;
  if v_t.status <> 'proposed' then
    raise exception 'Só dá para contrapropor enquanto a proposta está em aberto.';
  end if;
  if v_me <> coalesce(v_t.responder_id, v_t.receiver_id) then
    raise exception 'Agora é a vez da outra pessoa responder.';
  end if;
  v_other := case when v_me = v_t.proposer_id then v_t.receiver_id else v_t.proposer_id end;
  if public.is_blocked_with(v_other) then raise exception 'Não é possível negociar com essa pessoa.'; end if;
  if coalesce(array_length(v_get, 1), 0) + coalesce(array_length(v_give, 1), 0) = 0 then
    raise exception 'A contraproposta precisa ter pelo menos uma carta.';
  end if;
  if coalesce(array_length(v_get, 1), 0) > 30 or coalesce(array_length(v_give, 1), 0) > 30 then
    raise exception 'Muitas cartas numa troca só (máximo 30 de cada lado).';
  end if;
  if exists (select 1 from unnest(v_get) c where not exists (
      select 1 from user_cards where user_id = v_other and card_id = c and kind = 'have')) then
    raise exception 'carta indisponível';
  end if;
  if exists (select 1 from unnest(v_give) c where not exists (
      select 1 from user_cards where user_id = v_me and card_id = c and kind = 'have')) then
    raise exception 'você não tem essa carta na lista';
  end if;

  delete from trade_items where trade_id = p_trade;
  insert into trade_items (trade_id, card_id, from_user, to_user)
    select p_trade, c, v_other, v_me from (select distinct unnest(v_get) as c) g
    union all
    select p_trade, c, v_me, v_other from (select distinct unnest(v_give) as c) d;
  update trades set responder_id = v_other, updated_at = now() where id = p_trade;

  select display_name into v_name from profiles where id = v_me;
  insert into messages (trade_id, sender_id, body) values (p_trade, null,
    coalesce(v_name, 'A outra pessoa') || ' fez uma contraproposta. Confira as cartas acima e responda.');
end;
$$;
revoke execute on function public.counter_trade(uuid, text[], text[]) from public, anon;
grant execute on function public.counter_trade(uuid, text[], text[]) to authenticated;

-- ---------------------------------------------------------------
-- 4. Reputação
-- ---------------------------------------------------------------
create table if not exists public.trade_reviews (
  trade_id    uuid not null references public.trades (id) on delete cascade,
  reviewer_id uuid not null references public.profiles (id) on delete cascade,
  reviewed_id uuid not null references public.profiles (id) on delete cascade,
  positive    boolean not null,
  tags        text[] not null default '{}',
  created_at  timestamptz not null default now(),
  primary key (trade_id, reviewer_id)
);
create index if not exists trade_reviews_reviewed on public.trade_reviews (reviewed_id);
alter table public.trade_reviews enable row level security;
-- Cada um vê só as avaliações que fez; os outros veem apenas os totais (função reputation).
create policy "vê as próprias avaliações" on public.trade_reviews
  for select to authenticated using (reviewer_id = (select auth.uid()));
grant select on public.trade_reviews to authenticated;

create or replace function public.review_trade(p_trade uuid, p_positive boolean, p_tags text[] default '{}')
returns void language plpgsql security definer set search_path = public as $$
declare
  v_me   uuid := auth.uid();
  v_t    trades;
  v_tags text[];
begin
  if v_me is null then raise exception 'não autenticado'; end if;
  select * into v_t from trades where id = p_trade;
  if not found or v_me not in (v_t.proposer_id, v_t.receiver_id) then raise exception 'troca não encontrada'; end if;
  if v_t.status <> 'completed' then raise exception 'Só dá para avaliar depois que a troca for concluída.'; end if;
  -- só as etiquetas que o app oferece
  select coalesce(array_agg(distinct t), '{}') into v_tags
    from unnest(coalesce(p_tags, '{}')) t
    where t in ('pontual', 'carta_como_descrita', 'gente_boa', 'negociacao_justa');
  insert into trade_reviews (trade_id, reviewer_id, reviewed_id, positive, tags)
    values (p_trade, v_me, case when v_me = v_t.proposer_id then v_t.receiver_id else v_t.proposer_id end,
            p_positive, v_tags)
    on conflict (trade_id, reviewer_id) do update
      set positive = excluded.positive, tags = excluded.tags, created_at = now();
end;
$$;
revoke execute on function public.review_trade(uuid, boolean, text[]) from public, anon;
grant execute on function public.review_trade(uuid, boolean, text[]) to authenticated;

-- Totais públicos (para quem está logado): trocas concluídas, avaliações e as etiquetas mais citadas.
create or replace function public.reputation(p_users uuid[])
returns table (user_id uuid, completed int, positive int, reviews int, top_tags text[])
language sql stable security definer set search_path = public as $$
  select u.id,
    (select count(*)::int from trades t
       where t.status = 'completed' and u.id in (t.proposer_id, t.receiver_id)),
    (select count(*)::int from trade_reviews r where r.reviewed_id = u.id and r.positive),
    (select count(*)::int from trade_reviews r where r.reviewed_id = u.id),
    coalesce((select array_agg(tag order by n desc, tag) from (
        select tag, count(*) as n from trade_reviews r, unnest(r.tags) as tag
        where r.reviewed_id = u.id and r.positive group by tag order by n desc, tag limit 3) x), '{}')
  from (select distinct unnest(p_users[1:100]) as id) u;
$$;
revoke execute on function public.reputation(uuid[]) from public, anon;
grant execute on function public.reputation(uuid[]) to authenticated;

-- ---------------------------------------------------------------
-- 3. Lojas da cidade: nomes já usados, do mais comum ao menos
-- ---------------------------------------------------------------
create or replace function public.stores_in_city(p_city text)
returns table (store text, players int)
language sql stable security invoker set search_path = public as $$
  -- Para cada loja (sem diferenciar maiúsculas), a grafia que mais gente usa.
  select mode() within group (order by trim(p.store) collate "C"), count(*)::int
  from profiles p
  where lower(trim(p.city)) = lower(trim(p_city))
    and p.store is not null and char_length(trim(p.store)) >= 2
  group by lower(trim(p.store))
  order by count(*) desc, 1
  limit 20;
$$;
revoke execute on function public.stores_in_city(text) from public, anon;
grant execute on function public.stores_in_city(text) to authenticated;

-- ---------------------------------------------------------------
-- 9. Agenda das lojas: quem vai estar em qual loja e quando
-- ---------------------------------------------------------------
create table if not exists public.store_visits (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  city       text not null,
  store      text not null check (char_length(store) between 2 and 60),
  visit_date date not null,
  note       text check (note is null or char_length(note) <= 120),
  created_at timestamptz not null default now()
);
create unique index if not exists store_visits_unique on public.store_visits (user_id, lower(store), visit_date);
create index if not exists store_visits_city_date on public.store_visits (lower(city), visit_date);
alter table public.store_visits enable row level security;
-- Leitura só pela função store_agenda (filtra cidade e bloqueios). Direto, cada um vê as próprias.
create policy "vê as próprias visitas" on public.store_visits
  for select to authenticated using (user_id = (select auth.uid()));
create policy "apaga as próprias visitas" on public.store_visits
  for delete to authenticated using (user_id = (select auth.uid()));
grant select, delete on public.store_visits to authenticated;

create or replace function public.plan_store_visit(p_store text, p_date date, p_note text default null)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  v_me   uuid := auth.uid();
  v_city text;
  v_id   uuid;
begin
  if v_me is null then raise exception 'não autenticado'; end if;
  select city into v_city from profiles where id = v_me;
  if v_city is null then raise exception 'complete seu perfil primeiro'; end if;
  if p_date < current_date - 1 or p_date > current_date + 30 then
    raise exception 'Escolha uma data nos próximos 30 dias.';
  end if;
  if (select count(*) from store_visits where user_id = v_me and visit_date >= current_date - 1) >= 10 then
    raise exception 'Você já tem 10 visitas marcadas. Apague alguma antes de marcar outra.';
  end if;
  insert into store_visits (user_id, city, store, visit_date, note)
    values (v_me, v_city, trim(p_store), p_date, nullif(trim(coalesce(p_note, '')), ''))
    on conflict (user_id, lower(store), visit_date) do update set note = excluded.note
    returning id into v_id;
  return v_id;
end;
$$;
revoke execute on function public.plan_store_visit(text, date, text) from public, anon;
grant execute on function public.plan_store_visit(text, date, text) to authenticated;

-- Próximos 14 dias na minha cidade, sem quem eu bloqueei ou me bloqueou.
create or replace function public.store_agenda()
returns table (id uuid, user_id uuid, display_name text, store text, visit_date date, note text)
language sql stable security definer set search_path = public as $$
  select v.id, v.user_id, p.display_name, v.store, v.visit_date, v.note
  from store_visits v
  join profiles p on p.id = v.user_id
  join profiles me on me.id = auth.uid()
  where lower(trim(v.city)) = lower(trim(me.city))
    and v.visit_date between current_date - 1 and current_date + 14
    and (v.user_id = me.id or not public.is_blocked_with(v.user_id))
  order by v.visit_date, lower(v.store), p.display_name
  limit 200;
$$;
revoke execute on function public.store_agenda() from public, anon;
grant execute on function public.store_agenda() to authenticated;

-- ---------------------------------------------------------------
-- 5. Foto da carta real
-- ---------------------------------------------------------------
alter table public.user_cards add column if not exists photo_path text;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('card-photos', 'card-photos', false, 5242880, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do nothing;

-- Quem está logado vê (precisa para avaliar a carta antes de trocar); cada um só mexe na própria pasta.
create policy "fotos de cartas: logados veem" on storage.objects
  for select to authenticated using (bucket_id = 'card-photos');
create policy "fotos de cartas: envia na própria pasta" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'card-photos' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "fotos de cartas: apaga as próprias" on storage.objects
  for delete to authenticated
  using (bucket_id = 'card-photos' and (storage.foldername(name))[1] = (select auth.uid())::text);

-- ---------------------------------------------------------------
-- 1. Push "novo match perto de você"
-- Quando alguém adiciona uma repetida, avisa quem procura essa carta na mesma cidade.
-- No máximo um aviso desses a cada 6 horas por pessoa, para não virar spam.
-- ---------------------------------------------------------------
create table if not exists public.match_push_log (
  user_id      uuid primary key references public.profiles (id) on delete cascade,
  last_sent_at timestamptz not null
);
alter table public.match_push_log enable row level security; -- sem políticas: só o gatilho mexe

create or replace function public.notify_new_have()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_owner profiles;
  v_card  text;
  r       record;
begin
  if new.kind <> 'have' then return new; end if;
  select * into v_owner from profiles where id = new.user_id;
  select name into v_card from cards where id = new.card_id;
  if v_owner.id is null or v_card is null then return new; end if;

  for r in
    select w.user_id, array_agg(pt.token) as tokens
    from user_cards w
    join profiles p on p.id = w.user_id
    join push_tokens pt on pt.user_id = w.user_id
    left join match_push_log l on l.user_id = w.user_id
    where w.card_id = new.card_id and w.kind = 'want' and w.user_id <> new.user_id
      and lower(trim(p.city)) = lower(trim(v_owner.city))
      and (l.last_sent_at is null or l.last_sent_at < now() - interval '6 hours')
      and not exists (
        select 1 from blocks b
        where (b.blocker_id = w.user_id and b.blocked_id = new.user_id)
           or (b.blocker_id = new.user_id and b.blocked_id = w.user_id))
    group by w.user_id
    limit 200
  loop
    perform net.http_post(
      url := 'https://exp.host/--/api/v2/push/send',
      headers := '{"Content-Type": "application/json", "Accept": "application/json"}'::jsonb,
      body := jsonb_build_object(
        'to', to_jsonb(r.tokens[1:100]),
        'title', 'Novo match perto de você',
        'body', v_owner.display_name || ' tem ' || v_card || ', que está na sua lista de procura.',
        'data', jsonb_build_object('url', '/match/' || new.user_id),
        'sound', 'default',
        'channelId', 'matches'
      )
    );
    insert into match_push_log (user_id, last_sent_at) values (r.user_id, now())
      on conflict (user_id) do update set last_sent_at = excluded.last_sent_at;
  end loop;
  return new;
exception when others then
  -- Push é um extra: nunca pode impedir a carta de ser adicionada.
  raise warning 'notify_new_have: %', sqlerrm;
  return new;
end;
$$;
revoke execute on function public.notify_new_have() from public, anon, authenticated;

drop trigger if exists user_cards_notify_match on public.user_cards;
create trigger user_cards_notify_match after insert on public.user_cards
  for each row execute function public.notify_new_have();
