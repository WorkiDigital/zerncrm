-- 1) Respostas do fluxo no card. 2) Conferência antes de mandar modelo. 3) Rascunhos de modelos do WhatsApp.
-- Aplicar ANTES do deploy do código. Não muda nem apaga dado existente.

-- 1) O bloco de lead leva as respostas para o card, junto do que ele já tinha.
do $$
declare
  v_def text := pg_get_functiondef('public.flow_make_lead(text, uuid, jsonb)'::regprocedure);
  v_new text;
begin
  v_new := replace(v_def, 'source = l.source || v_source,',
    'source = l.source || v_source,
      form_answers = l.form_answers || v_answers,');
  v_new := replace(v_new, 'username, stage_id, owner_id, source)', 'username, stage_id, owner_id, source, form_answers)');
  v_new := replace(v_new, 'p.username, v_stage, v_owner, v_source)', 'p.username, v_stage, v_owner, v_source, v_answers)');
  v_new := replace(v_new, 'v_lead uuid;',
    'v_lead uuid;
  v_answers jsonb := case when jsonb_typeof(p_data -> ''answers'') = ''object'' then p_data -> ''answers'' else ''{}''::jsonb end;');
  -- Se a função no banco não for a que este arquivo espera, para aqui em vez de gravar pela metade.
  if (length(v_new) - length(replace(v_new, 'v_answers', ''))) / length('v_answers') <> 3 then
    raise exception 'flow_make_lead mudou: revise esta migration';
  end if;
  execute v_new;
end;
$$;

-- 2) ok | opted_out | blocked. Vale para o telefone, em qualquer canal em que a pessoa pediu para sair.
create or replace function public.flow_may_message(p_token text, p_phone text)
returns text language plpgsql stable security definer set search_path = '' as $$
declare
  k text := private.phone_key(p_phone);
begin
  perform private.flow_token_ok(p_token);
  if k is null then
    return 'blocked';
  end if;
  if exists (select 1 from public.flow_people p where p.opted_out_at is not null and private.phone_key(p.phone) = k) then
    return 'opted_out';
  end if;
  if exists (select 1 from public.lead_blocklist b where b.phone_key = k) then
    return 'blocked';
  end if;
  return 'ok';
end;
$$;
revoke execute on function public.flow_may_message(text, text) from public, authenticated;
grant execute on function public.flow_may_message(text, text) to anon;

-- 3) Rascunhos: só o administrador. A situação (em análise, aprovado, recusado) vem sempre da Meta.
create table public.whatsapp_template_drafts (
  id uuid primary key default gen_random_uuid(),
  data jsonb not null check (jsonb_typeof(data) = 'object' and pg_column_size(data) < 20000),
  created_by uuid default auth.uid(),
  updated_at timestamptz not null default now()
);
alter table public.whatsapp_template_drafts enable row level security;
revoke all on public.whatsapp_template_drafts from anon, authenticated;
grant select, insert, update, delete on public.whatsapp_template_drafts to authenticated;
create policy whatsapp_template_drafts_admin on public.whatsapp_template_drafts
  for all to authenticated using ((select private.is_admin())) with check ((select private.is_admin()));
