-- Notificações push (celular e navegador): uma linha por aparelho/navegador que ligou as notificações.
-- O endpoint é o endereço do serviço de push do aparelho; p256dh e auth são as chaves públicas dele.
-- Nenhum texto de conversa é guardado aqui.

create table public.push_subscriptions (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  endpoint text not null unique check (length(endpoint) between 20 and 2000),
  p256dh text not null check (length(p256dh) between 20 and 200),
  auth text not null check (length(auth) between 8 and 100),
  user_agent text check (user_agent is null or length(user_agent) <= 300),
  created_at timestamptz not null default now(),
  last_ok_at timestamptz
);
create index push_subscriptions_user_idx on public.push_subscriptions (user_id);

alter table public.push_subscriptions enable row level security;

-- Cada pessoa aprovada vê e mexe só nos próprios aparelhos.
create policy push_subscriptions_select on public.push_subscriptions for select to authenticated
  using (user_id = (select auth.uid()) and (select private.is_approved()));
create policy push_subscriptions_insert on public.push_subscriptions for insert to authenticated
  with check (user_id = (select auth.uid()) and (select private.is_approved()));
create policy push_subscriptions_update on public.push_subscriptions for update to authenticated
  using (user_id = (select auth.uid()) and (select private.is_approved()))
  with check (user_id = (select auth.uid()) and (select private.is_approved()));
create policy push_subscriptions_delete on public.push_subscriptions for delete to authenticated
  using (user_id = (select auth.uid()) and (select private.is_approved()));

-- O webhook da Zernio não tem sessão de usuário. Ele chama as duas funções abaixo com um segredo
-- que só o servidor conhece; no banco fica só o hash dele.
create table private.push_webhook_secret (
  id boolean primary key default true check (id),
  token_hash text not null
);
revoke all on private.push_webhook_secret from public, anon, authenticated;

create or replace function public.push_webhook_targets(p_token text)
returns table (endpoint text, p256dh text, auth text)
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not exists (
    select 1 from private.push_webhook_secret s
     where s.token_hash = encode(extensions.digest(coalesce(p_token, ''), 'sha256'), 'hex')
  ) then
    raise exception 'unauthorized' using errcode = '42501';
  end if;
  return query
    select ps.endpoint, ps.p256dh, ps.auth
      from public.push_subscriptions ps
      join public.team_members tm on tm.user_id = ps.user_id and tm.approved;
end;
$$;

create or replace function public.push_webhook_prune(p_token text, p_endpoints text[])
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  n integer;
begin
  if not exists (
    select 1 from private.push_webhook_secret s
     where s.token_hash = encode(extensions.digest(coalesce(p_token, ''), 'sha256'), 'hex')
  ) then
    raise exception 'unauthorized' using errcode = '42501';
  end if;
  delete from public.push_subscriptions where endpoint = any (p_endpoints);
  get diagnostics n = row_count;
  return n;
end;
$$;

revoke execute on function public.push_webhook_targets(text) from public;
revoke execute on function public.push_webhook_prune(text, text[]) from public;
grant execute on function public.push_webhook_targets(text) to anon, authenticated;
grant execute on function public.push_webhook_prune(text, text[]) to anon, authenticated;
