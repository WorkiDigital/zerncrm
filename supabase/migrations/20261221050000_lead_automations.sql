-- Automações por origem: quando um lead nasce no pipeline por um canal, aplica etiquetas e/ou define o responsável.
-- Só administrador cria e muda as regras. O gatilho roda na criação do lead, qualquer que seja o caminho
-- (conversa de WhatsApp, formulário da Meta, Instagram sob demanda).

create table public.lead_automations (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(btrim(name)) between 1 and 60),
  -- whatsapp_ad = WhatsApp com campanha, anúncio ou link de origem; whatsapp_organic = WhatsApp sem nada disso;
  -- form = formulário da Meta (card sem conversa); instagram = Direct enviado para o pipeline.
  origin text not null check (origin in ('whatsapp_ad', 'whatsapp_organic', 'form', 'instagram')),
  -- só para origin = form: um formulário específico (nulo = qualquer formulário)
  form_id text check (form_id is null or origin = 'form'),
  tag_ids uuid[] not null default '{}',
  owner_id uuid references auth.users (id) on delete set null,
  enabled boolean not null default true,
  created_by uuid default auth.uid() references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.lead_automations enable row level security;

create policy lead_automations_select on public.lead_automations for select to authenticated
  using ((select private.is_admin()));
create policy lead_automations_insert on public.lead_automations for insert to authenticated
  with check ((select private.is_admin()));
create policy lead_automations_update on public.lead_automations for update to authenticated
  using ((select private.is_admin())) with check ((select private.is_admin()));
create policy lead_automations_delete on public.lead_automations for delete to authenticated
  using ((select private.is_admin()));

-- De onde o lead veio, pelo que ele já traz ao nascer.
create or replace function private.lead_origin(p_platform text, p_source jsonb, p_conversation_id text)
returns text
language sql
immutable
set search_path = ''
as $$
  select case
    when p_platform = 'instagram' then 'instagram'
    when coalesce(p_source ? 'formId', false) or coalesce(p_conversation_id, '') like 'form:%' then 'form'
    when coalesce(p_source ->> 'campaignName', '') <> ''
      or coalesce(p_source ->> 'adId', '') <> ''
      or coalesce(p_source ->> 'sourceUrl', '') <> '' then 'whatsapp_ad'
    else 'whatsapp_organic'
  end
$$;

-- Antes de gravar: define o responsável (a primeira regra ligada, a mais antiga) se o lead nasce sem um.
-- Quem vê só os próprios leads não passa por aqui, para o lead não sumir da tela de quem o criou.
create or replace function private.automation_set_owner()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_owner uuid;
begin
  if new.owner_id is not null then
    return new;
  end if;
  if (select auth.uid()) is not null and not (select private.sees_all_leads()) then
    return new;
  end if;
  select a.owner_id into v_owner
  from public.lead_automations a
  where a.enabled
    and a.owner_id is not null
    and a.origin = private.lead_origin(new.platform, new.source, new.conversation_id)
    and (a.form_id is null or a.form_id = new.source ->> 'formId')
  order by a.created_at, a.id
  limit 1;
  if v_owner is not null then
    new.owner_id := v_owner;
  end if;
  return new;
end;
$$;

-- Depois de gravar: aplica as etiquetas de todas as regras ligadas que casam.
create or replace function private.automation_add_tags()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.lead_tags (lead_id, tag_id)
  select distinct new.id, t.id
  from public.lead_automations a
  cross join lateral unnest(a.tag_ids) as x (tag_id)
  join public.tags t on t.id = x.tag_id
  where a.enabled
    and a.origin = private.lead_origin(new.platform, new.source, new.conversation_id)
    and (a.form_id is null or a.form_id = new.source ->> 'formId')
  on conflict do nothing;
  return new;
end;
$$;

create trigger leads_automation_owner before insert on public.leads
  for each row execute function private.automation_set_owner();
create trigger leads_automation_tags after insert on public.leads
  for each row execute function private.automation_add_tags();

-- Aplica uma regra aos leads que já existem: etiquetas para todos os que casam e responsável só onde está vazio.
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

  return jsonb_build_object('tags_added', v_tags, 'owners_set', v_owner);
end;
$$;
revoke execute on function public.automation_apply_existing(uuid) from public, anon;
grant execute on function public.automation_apply_existing(uuid) to authenticated;
