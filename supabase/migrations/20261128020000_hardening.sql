-- Endurecimento de permissões e índices (auditoria de 2026-11-27).

-- 1) Trocas: o app só altera status e local do encontro. Sem isto, um participante
--    conseguia reescrever created_at/updated_at da troca.
revoke update on public.trades from authenticated;
grant update (status, meeting_place) on public.trades to authenticated;

-- 2) Mensagens: o app só envia trade_id, sender_id e body. Sem isto, dava para
--    inserir mensagem com created_at no passado e bagunçar a ordem da conversa.
revoke insert on public.messages from authenticated;
grant insert (trade_id, sender_id, body) on public.messages to authenticated;

-- 3) Funções: nenhuma é para visitante deslogado. Por padrão o Postgres dá EXECUTE
--    a PUBLIC; tiramos e deixamos só para quem está logado.
revoke execute on function public.create_trade(uuid, text[], text[]) from public, anon;
revoke execute on function public.find_matches(text) from public, anon;
revoke execute on function public.is_trade_participant(uuid) from public, anon;
revoke execute on function public.on_trade_status() from public, anon, authenticated;
grant execute on function public.create_trade(uuid, text[], text[]) to authenticated;
grant execute on function public.find_matches(text) to authenticated;
grant execute on function public.is_trade_participant(uuid) to authenticated;

-- 4) Índices nas consultas quentes que ainda faziam varredura completa:
--    lista de trocas (RLS por proposer/receiver), itens da troca e is_trade_participant.
create index if not exists trades_proposer on public.trades (proposer_id);
create index if not exists trades_receiver on public.trades (receiver_id);
create index if not exists trade_items_trade on public.trade_items (trade_id);
