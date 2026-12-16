-- Página de avaliações de cada pessoa: quem está logado vê as avaliações que alguém recebeu,
-- sem o nome de quem avaliou (evita retaliação por avaliação negativa).
-- Quem eu bloqueei ou me bloqueou não aparece (devolve vazio).
create or replace function public.user_reviews(p_user uuid)
returns table (positive boolean, tags text[], created_at timestamptz)
language sql stable security definer set search_path = public as $$
  select r.positive, r.tags, r.created_at
  from trade_reviews r
  where r.reviewed_id = p_user
    and auth.uid() is not null
    and (p_user = auth.uid() or not public.is_blocked_with(p_user))
  order by r.created_at desc
  limit 200;
$$;
revoke execute on function public.user_reviews(uuid) from public, anon;
grant execute on function public.user_reviews(uuid) to authenticated;
