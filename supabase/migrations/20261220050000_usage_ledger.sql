-- Consumo de mensagens: livro-caixa (somente metadados, sem o texto), configuração e ajustes manuais.

-- Uma linha por mensagem. O id da mensagem (wamid da Meta) é único: o CRM e a sincronização
-- podem gravar a mesma mensagem sem contar duas vezes.
create table public.message_ledger (
  id bigint generated always as identity primary key,
  message_id text not null unique,
  account_id text,
  conversation_id text not null,
  direction text not null check (direction in ('incoming', 'outgoing')),
  kind text not null default 'text' check (kind in ('text', 'media', 'template', 'interactive', 'other')),
  occurred_at timestamptz not null,
  -- crm = enviada por aqui; sync = lida da Zernio depois (recebidas e envios feitos fora do CRM).
  source text not null check (source in ('crm', 'sync')),
  -- Como a Zernio diz que foi enviada (api, dashboard, automação...). Só para saber a origem.
  sent_via text,
  created_at timestamptz not null default now()
);
create index message_ledger_time_idx on public.message_ledger (occurred_at);
create index message_ledger_conversation_idx on public.message_ledger (conversation_id, occurred_at);

-- Configuração única do consumo (uma linha só).
create table public.usage_settings (
  id boolean primary key default true check (id),
  -- Sem cartão na Zernio, o envio é bloqueado ao chegar no limite; com cartão, o excedente é cobrado.
  has_card boolean not null default false,
  monthly_allowance integer not null default 10000 check (monthly_allowance > 0),
  warn_pct integer not null default 75 check (warn_pct between 1 and 100),
  critical_pct integer not null default 90 check (critical_pct between 1 and 100),
  overage_usd_per_message numeric not null default 0.0001 check (overage_usd_per_message >= 0),
  updated_at timestamptz not null default now(),
  check (warn_pct <= critical_pct)
);
insert into public.usage_settings default values;

-- Ajuste manual do mês (para acertar o número com o e-mail ou a fatura da Zernio).
create table public.usage_adjustments (
  month date primary key check (month = date_trunc('month', month)::date),
  delta integer not null,
  note text,
  updated_at timestamptz not null default now()
);

-- Por lead: até quando o livro-caixa já leu as mensagens dele.
alter table public.leads add column if not exists ledger_synced_at timestamptz;

alter table public.message_ledger enable row level security;
alter table public.usage_settings enable row level security;
alter table public.usage_adjustments enable row level security;

create policy ledger_select on public.message_ledger for select to authenticated
  using ((select private.is_approved()));
create policy ledger_insert on public.message_ledger for insert to authenticated
  with check ((select private.is_approved()));
create policy ledger_delete on public.message_ledger for delete to authenticated
  using ((select private.is_admin()));

create policy usage_settings_select on public.usage_settings for select to authenticated
  using ((select private.is_approved()));
create policy usage_settings_update on public.usage_settings for update to authenticated
  using ((select private.is_admin())) with check ((select private.is_admin()));

create policy usage_adjustments_select on public.usage_adjustments for select to authenticated
  using ((select private.is_approved()));
create policy usage_adjustments_insert on public.usage_adjustments for insert to authenticated
  with check ((select private.is_admin()));
create policy usage_adjustments_update on public.usage_adjustments for update to authenticated
  using ((select private.is_admin())) with check ((select private.is_admin()));
create policy usage_adjustments_delete on public.usage_adjustments for delete to authenticated
  using ((select private.is_admin()));

-- Consumo do mês (mês de calendário em UTC; os dias do gráfico seguem o horário de Fortaleza).
create or replace function public.usage_month(p_month date default null)
returns jsonb
language sql
stable
security invoker
set search_path = public
as $$
with
b as (
  select
    d::date as month_date,
    (d at time zone 'UTC') as from_ts,
    ((d + interval '1 month') at time zone 'UTC') as to_ts
  from (
    select date_trunc('month', coalesce(p_month::timestamp, (now() at time zone 'UTC'))) as d
  ) x
),
msgs as (
  select l.direction, l.conversation_id,
    (l.occurred_at at time zone 'America/Fortaleza')::date as day
  from message_ledger l, b
  where l.occurred_at >= b.from_ts and l.occurred_at < b.to_ts
),
days as (
  select day,
    count(*) filter (where direction = 'outgoing') as out_n,
    count(*) filter (where direction = 'incoming') as in_n
  from msgs
  group by day
)
select jsonb_build_object(
  'month', (select month_date from b),
  'sent', (select count(*) from msgs where direction = 'outgoing'),
  'received', (select count(*) from msgs where direction = 'incoming'),
  'leads_messaged', (select count(distinct conversation_id) from msgs where direction = 'outgoing'),
  'adjust', coalesce((select a.delta from usage_adjustments a, b where a.month = b.month_date), 0),
  'adjust_note', (select a.note from usage_adjustments a, b where a.month = b.month_date),
  'by_day', coalesce(
    (select jsonb_agg(jsonb_build_object('day', day, 'out', out_n, 'in', in_n) order by day) from days),
    '[]'::jsonb
  ),
  'recording_since', (select min(occurred_at) from message_ledger),
  'synced_at', (select max(ledger_synced_at) from leads),
  'settings', (select to_jsonb(s) - 'id' - 'updated_at' from usage_settings s limit 1)
);
$$;

grant execute on function public.usage_month(date) to authenticated;
revoke execute on function public.usage_month(date) from anon, public;
