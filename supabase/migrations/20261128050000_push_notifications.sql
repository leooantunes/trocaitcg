-- Notificações push de mensagens novas (inclui as automáticas: proposta recebida, troca aceita etc.).
-- O banco envia direto para a API de push da Expo via pg_net (HTTP assíncrono, não atrasa a mensagem).

create extension if not exists pg_net;

-- ---------------------------------------------------------------
-- Tokens de push por aparelho
-- ---------------------------------------------------------------
create table public.push_tokens (
  token      text primary key check (token ~ '^Expo(nent)?PushToken\[.+\]$'),
  user_id    uuid not null references public.profiles (id) on delete cascade,
  platform   text not null check (platform in ('ios', 'android')),
  updated_at timestamptz not null default now()
);
create index push_tokens_user on public.push_tokens (user_id);
-- Sem políticas nem grants: o app só mexe via funções abaixo (o token não é legível por ninguém).
alter table public.push_tokens enable row level security;

/**
 * Liga o token deste aparelho ao usuário atual. Se o aparelho era de outra conta
 * (logout + login com outra pessoa), o token passa para a conta nova.
 */
create or replace function public.register_push_token(p_token text, p_platform text)
returns void language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'não autenticado'; end if;
  insert into push_tokens (token, user_id, platform) values (p_token, auth.uid(), p_platform)
  on conflict (token) do update set user_id = excluded.user_id, platform = excluded.platform, updated_at = now();
end;
$$;

/** Desliga o token deste aparelho (logout). Só apaga se for da conta atual. */
create or replace function public.unregister_push_token(p_token text)
returns void language sql security definer set search_path = public as $$
  delete from push_tokens where token = p_token and user_id = auth.uid();
$$;

revoke execute on function public.register_push_token(text, text) from public, anon;
revoke execute on function public.unregister_push_token(text) from public, anon;
grant execute on function public.register_push_token(text, text) to authenticated;
grant execute on function public.unregister_push_token(text) to authenticated;

-- ---------------------------------------------------------------
-- Disparo: depois de gravar a mensagem, avisa o(s) outro(s) participante(s)
-- ---------------------------------------------------------------
create or replace function public.notify_new_message()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  -- Autor: quem mandou a mensagem; nas automáticas, quem fez a ação (proposta, aceite...).
  v_author uuid := coalesce(new.sender_id, auth.uid());
  v_title  text;
  v_tokens text[];
begin
  select array_agg(pt.token) into v_tokens
  from trades t
  cross join lateral unnest(array[t.proposer_id, t.receiver_id]) as p(user_id)
  join push_tokens pt on pt.user_id = p.user_id
  where t.id = new.trade_id
    and p.user_id is distinct from v_author;

  if v_tokens is null then return new; end if;

  select display_name into v_title from profiles where id = v_author;

  perform net.http_post(
    url := 'https://exp.host/--/api/v2/push/send',
    headers := '{"Content-Type": "application/json", "Accept": "application/json"}'::jsonb,
    body := jsonb_build_object(
      'to', to_jsonb(v_tokens[1:100]),
      'title', coalesce(v_title, 'TrocaíTcg'),
      'body', left(new.body, 180),
      'data', jsonb_build_object('url', '/trade/' || new.trade_id),
      'sound', 'default',
      'channelId', 'messages',
      'priority', 'high'
    )
  );
  return new;
exception when others then
  -- Push é um extra: nunca pode impedir a mensagem de ser gravada.
  raise warning 'notify_new_message: %', sqlerrm;
  return new;
end;
$$;
revoke execute on function public.notify_new_message() from public, anon, authenticated;

create trigger messages_notify after insert on public.messages
  for each row execute function public.notify_new_message();
