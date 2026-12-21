-- O webhook de notificações não tem sessão: pergunta ao banco, com o token, se o telefone está bloqueado.
create or replace function public.push_webhook_is_blocked(p_token text, p_key text)
returns boolean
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
  return exists (select 1 from public.lead_blocklist b where b.phone_key = p_key);
end;
$$;

revoke execute on function public.push_webhook_is_blocked(text, text) from public;
grant execute on function public.push_webhook_is_blocked(text, text) to anon, authenticated;
