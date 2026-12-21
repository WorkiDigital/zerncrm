-- Lead excluído não volta: o banco ignora a criação de lead cujo telefone está na lista de bloqueio,
-- por qualquer caminho (sincronização de conversas, formulário da Meta), sem precisar pausar a sincronização.

-- Mesma regra de phoneKey() em src/lib/meta-capi.ts: DDD + últimos 8 dígitos; tira o 55 do país.
create or replace function private.phone_key(p_raw text)
returns text
language sql
immutable
set search_path = ''
as $$
  select case
    when length(d) in (10, 11) then left(d, 2) || right(d, 8)
    when length(d) in (12, 13) and left(d, 2) = '55' then left(substr(d, 3), 2) || right(d, 8)
    else null
  end
  from (select regexp_replace(coalesce(p_raw, ''), '\D', '', 'g') as d) t
$$;

create or replace function private.leads_block_deleted()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  k text := private.phone_key(new.phone);
begin
  -- Retornar nulo pula só esta linha: o resto do lote entra normalmente e nada dá erro.
  if k is not null and exists (select 1 from public.lead_blocklist b where b.phone_key = k) then
    return null;
  end if;
  return new;
end
$$;

revoke execute on function private.phone_key(text) from public, anon, authenticated;
revoke execute on function private.leads_block_deleted() from public, anon, authenticated;

-- O nome começa com 00 para disparar antes das automações (que também rodam antes de gravar).
create trigger leads_00_blocklist
  before insert on public.leads
  for each row execute function private.leads_block_deleted();
