-- Permissões de tabela e função.
-- Projetos Supabase novos não concedem privilégios automáticos aos papéis da API
-- em tabelas criadas no schema public. Sem estes GRANTs, as consultas falham com
-- 42501 (permission denied) antes mesmo de as políticas de RLS serem avaliadas.
-- O app só acessa dados logado, então `anon` não recebe nada.

grant usage on schema public to authenticated, service_role;

-- Usuários logados: o que cada um pode ver/alterar é limitado pelas políticas de RLS.
grant select                         on public.profiles    to authenticated;
grant insert, update                 on public.profiles    to authenticated;
grant select                         on public.cards       to authenticated;
grant select, insert, update, delete on public.user_cards  to authenticated;
grant select, update                 on public.trades      to authenticated;
grant select                         on public.trade_items to authenticated;
grant select, insert                 on public.messages    to authenticated;

grant execute on function public.is_trade_participant(uuid)          to authenticated;
grant execute on function public.find_matches(text)                  to authenticated;
grant execute on function public.create_trade(uuid, text[], text[])  to authenticated;

-- Backend (server/sync): usa a service_role para importar o catálogo de cartas.
grant all on all tables    in schema public to service_role;
grant all on all sequences in schema public to service_role;
grant execute on all functions in schema public to service_role;
