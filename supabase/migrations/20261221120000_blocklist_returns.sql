-- Lead excluído volta quando a pessoa escrever de novo.
-- Antes: o telefone na lista de bloqueio nunca mais virava lead. Agora o bloqueio vale só para a atividade
-- ANTERIOR à exclusão: se o lead novo traz atividade depois do momento em que o telefone entrou na lista
-- (última mensagem da conversa, ou a hora do formulário nos cards só de formulário), o lead é criado e o
-- telefone sai da lista. Se a pessoa for excluída de novo, entra na lista com a data nova.
create or replace function private.leads_block_deleted()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  k text := private.phone_key(new.phone);
  blocked_at timestamptz;
  activity_at timestamptz;
begin
  if k is null then
    return new;
  end if;

  select b.created_at into blocked_at from public.lead_blocklist b where b.phone_key = k;
  if not found then
    return new;
  end if;

  activity_at := coalesce(new.last_message_at, new.created_at);
  if activity_at > blocked_at then
    delete from public.lead_blocklist where phone_key = k;
    return new;
  end if;

  -- Retornar nulo pula só esta linha: o resto do lote entra normalmente e nada dá erro.
  return null;
end
$$;

revoke execute on function private.leads_block_deleted() from public, anon, authenticated;
