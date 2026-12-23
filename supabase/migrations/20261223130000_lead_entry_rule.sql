-- 1) Conversa comum de WhatsApp não vira lead sozinha: só entra quem vem de anúncio, de formulário
--    ou foi enviado à mão. Vale para todos os caminhos (tela, sincronização e webhook).
--    Leads que já existem não mudam: a regra só olha o que está sendo criado.
create or replace function private.lead_entry_rule()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.platform = 'whatsapp'
     and private.lead_origin(new.platform, new.source, new.conversation_id) = 'whatsapp_organic'
     and new.ctwa_captured_at is null
     and coalesce(new.form_answers, '{}'::jsonb) = '{}'::jsonb
     and not coalesce(new.source ? 'manual', false) then
    return null;
  end if;
  -- Respostas de formulário que chegaram pelo WhatsApp contam como origem "formulário" nas automações.
  -- formId vazio casa só com as regras de "qualquer formulário".
  if new.platform = 'whatsapp'
     and private.lead_origin(new.platform, new.source, new.conversation_id) = 'whatsapp_organic'
     and coalesce(new.form_answers, '{}'::jsonb) <> '{}'::jsonb then
    new.source := coalesce(new.source, '{}'::jsonb) || '{"formId": ""}'::jsonb;
  end if;
  return new;
end;
$$;

drop trigger if exists leads_0_entry_rule on public.leads;
create trigger leads_0_entry_rule before insert on public.leads
  for each row execute function private.lead_entry_rule();

-- 2) Automação também escolhe o pipeline: move o lead novo para a etapa da regra.
alter table public.lead_automations
  add column if not exists stage_id uuid references public.pipeline_stages (id) on delete set null;

-- Só mexe em quem nasce na etapa de entrada; vale a primeira regra ligada (a mais antiga) com etapa.
create or replace function private.automation_set_stage()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_stage uuid;
begin
  if new.stage_id is distinct from (select s.id from public.pipeline_stages s where s.slug = 'novo-lead') then
    return new;
  end if;
  select a.stage_id into v_stage
  from public.lead_automations a
  where a.enabled
    and a.stage_id is not null
    and a.origin = private.lead_origin(new.platform, new.source, new.conversation_id)
    and (a.form_id is null or a.form_id = new.source ->> 'formId')
  order by a.created_at, a.id
  limit 1;
  if v_stage is not null then
    new.stage_id := v_stage;
  end if;
  return new;
end;
$$;

drop trigger if exists leads_automation_stage on public.leads;
create trigger leads_automation_stage before insert on public.leads
  for each row execute function private.automation_set_stage();

-- "Aplicar aos leads atuais" também move quem ainda está parado na etapa de entrada.
create or replace function public.automation_apply_existing(p_rule uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  a public.lead_automations;
  v_tags integer := 0;
  v_owner integer := 0;
  v_moved integer := 0;
begin
  if not (select private.is_admin()) then
    raise exception 'Só administradores aplicam automações.' using errcode = '42501';
  end if;
  select * into a from public.lead_automations where id = p_rule;
  if not found then
    raise exception 'Regra não encontrada.';
  end if;

  with ins as (
    insert into public.lead_tags (lead_id, tag_id)
    select l.id, t.id
    from public.leads l
    cross join lateral unnest(a.tag_ids) as x (tag_id)
    join public.tags t on t.id = x.tag_id
    where private.lead_origin(l.platform, l.source, l.conversation_id) = a.origin
      and (a.form_id is null or a.form_id = l.source ->> 'formId')
    on conflict do nothing
    returning 1
  )
  select count(*) into v_tags from ins;

  if a.owner_id is not null then
    with upd as (
      update public.leads l set owner_id = a.owner_id
      where l.owner_id is null
        and private.lead_origin(l.platform, l.source, l.conversation_id) = a.origin
        and (a.form_id is null or a.form_id = l.source ->> 'formId')
      returning 1
    )
    select count(*) into v_owner from upd;
  end if;

  if a.stage_id is not null then
    with upd as (
      update public.leads l set stage_id = a.stage_id
      where l.stage_id = (select s.id from public.pipeline_stages s where s.slug = 'novo-lead')
        and l.stage_id <> a.stage_id
        and private.lead_origin(l.platform, l.source, l.conversation_id) = a.origin
        and (a.form_id is null or a.form_id = l.source ->> 'formId')
      returning 1
    )
    select count(*) into v_moved from upd;
  end if;

  return jsonb_build_object('tags_added', v_tags, 'owners_set', v_owner, 'moved', v_moved);
end;
$$;
