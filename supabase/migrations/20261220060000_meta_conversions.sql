-- Meta: conversão de leads (Conversions API para CRM), enviada pela Zernio.
-- O evento "Lead" bruto já é criado pela Zernio para cada lead de formulário (id meta_lead:<leadgenId>).
-- Aqui o CRM só informa as etapas seguintes (QualifiedLead e Purchase). Tudo nasce DESLIGADO.

-- Qual evento da Meta cada etapa envia (nulo = nenhum).
alter table public.pipeline_stages
  add column if not exists meta_event text
  check (meta_event is null or meta_event in ('QualifiedLead', 'Purchase'));

-- Padrões sugeridos (o administrador muda na tela Integrações).
update public.pipeline_stages set meta_event = 'QualifiedLead' where slug = 'call-agendada' and meta_event is null;
update public.pipeline_stages set meta_event = 'Purchase' where kind = 'won' and meta_event is null;

-- Lead ID da Meta (15 a 17 dígitos) ligado ao lead do CRM, achado pelo telefone nos leads de formulário.
alter table public.leads
  add column if not exists meta_lead_id text check (meta_lead_id is null or meta_lead_id ~ '^[0-9]{15,17}$'),
  add column if not exists meta_lead_created_at timestamptz;
create unique index if not exists leads_meta_lead_id_key on public.leads (meta_lead_id) where meta_lead_id is not null;

-- Configuração única (uma linha só).
create table public.meta_settings (
  id boolean primary key default true check (id),
  enabled boolean not null default false,
  -- Com código de teste preenchido, os eventos vão só para a aba "Eventos de teste" e não contam.
  test_code text check (test_code is null or length(btrim(test_code)) between 1 and 40),
  -- Identificadores (não são segredos) do perfil e da regra de encaminhamento na Zernio.
  profile_id text not null default '6ae88dc2a8bb3c8ced32d5b7',
  account_id text not null default '6b25a92410d293f83d563792',
  destination_id text not null default '1196609802806717',
  lead_event_source text not null default 'Zerncrm' check (length(btrim(lead_event_source)) between 1 and 40),
  currency text not null default 'BRL' check (currency ~ '^[A-Z]{3}$'),
  last_match_at timestamptz,
  updated_at timestamptz not null default now()
);
insert into public.meta_settings default values;

-- Fila e registro dos eventos. Um por lead e por nome de evento (e um à parte para testes).
create table public.meta_events (
  id bigint generated always as identity primary key,
  lead_id uuid not null references public.leads (id) on delete cascade,
  event_name text not null check (event_name in ('QualifiedLead', 'Purchase')),
  event_id text not null,
  event_time timestamptz not null,
  value numeric check (value is null or value >= 0),
  is_test boolean not null default false,
  status text not null check (status in ('pending', 'sent', 'failed', 'expired')),
  attempts integer not null default 0,
  error text,
  sent_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (lead_id, event_name, is_test)
);
create index meta_events_status_idx on public.meta_events (status, updated_at);

alter table public.meta_settings enable row level security;
alter table public.meta_events enable row level security;

create policy meta_settings_select on public.meta_settings for select to authenticated
  using ((select private.is_approved()));
create policy meta_settings_update on public.meta_settings for update to authenticated
  using ((select private.is_admin())) with check ((select private.is_admin()));

create policy meta_events_select on public.meta_events for select to authenticated
  using ((select private.is_approved()));
create policy meta_events_insert on public.meta_events for insert to authenticated
  with check ((select private.is_approved()));
create policy meta_events_update on public.meta_events for update to authenticated
  using ((select private.is_approved())) with check ((select private.is_approved()));
create policy meta_events_delete on public.meta_events for delete to authenticated
  using ((select private.is_admin()));

-- Evita que várias abas façam a busca de Lead IDs ao mesmo tempo: só uma "ganha" a cada intervalo.
create or replace function public.meta_claim_match(p_min_seconds integer default 120)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  claimed boolean;
begin
  if not (select private.is_approved()) then
    return false;
  end if;
  with u as (
    update public.meta_settings
       set last_match_at = now()
     where id and (last_match_at is null or last_match_at < now() - make_interval(secs => greatest(p_min_seconds, 0)))
    returning 1
  )
  select exists (select 1 from u) into claimed;
  return claimed;
end;
$$;
revoke execute on function public.meta_claim_match(integer) from public, anon;
grant execute on function public.meta_claim_match(integer) to authenticated;

-- Painel de saúde: cobertura de Lead ID (a Meta pede pelo menos 60%) e situação dos envios.
create or replace function public.meta_overview()
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  select jsonb_build_object(
    'ad_leads', (
      select count(*) from public.leads l
       where l.created_at >= now() - interval '30 days'
         and (coalesce(l.source ->> 'adId', '') <> '' or coalesce(l.source ->> 'campaignName', '') <> '')
    ),
    'matched', (
      select count(*) from public.leads l
       where l.created_at >= now() - interval '30 days'
         and l.meta_lead_id is not null
    ),
    'events', coalesce((
      select jsonb_agg(jsonb_build_object('event', event_name, 'test', is_test, 'status', status, 'n', n))
        from (
          select event_name, is_test, status, count(*) as n
            from public.meta_events group by 1, 2, 3
        ) t
    ), '[]'::jsonb),
    'last_sent_at', (select max(sent_at) from public.meta_events where status = 'sent' and not is_test),
    'purchases_without_value', (
      select count(*) from public.meta_events where event_name = 'Purchase' and value is null and not is_test
    ),
    'recent_errors', coalesce((
      select jsonb_agg(jsonb_build_object('event', event_name, 'error', error, 'at', updated_at, 'test', is_test))
        from (
          select event_name, error, updated_at, is_test
            from public.meta_events where status = 'failed' order by updated_at desc limit 5
        ) e
    ), '[]'::jsonb),
    'last_match_at', (select last_match_at from public.meta_settings where id)
  );
$$;
revoke execute on function public.meta_overview() from public, anon;
grant execute on function public.meta_overview() to authenticated;
