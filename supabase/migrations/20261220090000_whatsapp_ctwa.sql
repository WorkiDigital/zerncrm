-- Meta pelo WhatsApp (Click-to-WhatsApp): eventos de conversa enviados com o ctwa_clid pela Zernio
-- (POST /v1/whatsapp/conversions). Convive com o caminho do formulário (Lead ID). Tudo nasce DESLIGADO.
--
-- O ctwa_clid em si fica na Zernio, que o repete em cada envio. O CRM guarda só a data da captura.

-- Lead que chegou por clique em anúncio de WhatsApp (nulo = sem clique registrado).
alter table public.leads
  add column if not exists ctwa_captured_at timestamptz;

-- Uma etapa também pode enviar "início de checkout" (só pelo caminho do WhatsApp).
alter table public.pipeline_stages drop constraint if exists pipeline_stages_meta_event_check;
alter table public.pipeline_stages
  add constraint pipeline_stages_meta_event_check
  check (meta_event is null or meta_event in ('QualifiedLead', 'InitiateCheckout', 'Purchase'));

-- Fila: agora por canal (formulário ou WhatsApp) e com o estado "ignorado".
alter table public.meta_events
  add column if not exists channel text not null default 'lead_form'
  check (channel in ('lead_form', 'whatsapp'));

alter table public.meta_events drop constraint if exists meta_events_event_name_check;
alter table public.meta_events
  add constraint meta_events_event_name_check
  check (event_name in ('QualifiedLead', 'InitiateCheckout', 'Purchase'));

alter table public.meta_events drop constraint if exists meta_events_status_check;
alter table public.meta_events
  add constraint meta_events_status_check
  check (status in ('pending', 'sent', 'failed', 'expired', 'skipped'));

alter table public.meta_events drop constraint if exists meta_events_lead_id_event_name_is_test_key;
alter table public.meta_events
  add constraint meta_events_lead_event_test_channel_key
  unique (lead_id, event_name, is_test, channel);

-- Configuração do caminho do WhatsApp. O código de teste é do conjunto de dados do WhatsApp
-- (cada conjunto de dados tem o seu), por isso é separado do código do formulário.
alter table public.meta_settings
  add column if not exists whatsapp_enabled boolean not null default false,
  add column if not exists whatsapp_test_code text
    check (whatsapp_test_code is null or length(btrim(whatsapp_test_code)) between 1 and 40),
  add column if not exists whatsapp_dataset_id text;

-- Conjunto de dados de WhatsApp criado pela Zernio para a WABA (só para mostrar na tela).
update public.meta_settings set whatsapp_dataset_id = '2366779307501625' where id and whatsapp_dataset_id is null;

-- Painel de saúde: agora com o canal e a cobertura de cliques de WhatsApp.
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
         and (coalesce(l.source ->> 'adId', '') <> '' or coalesce(l.source ->> 'campaignName', '') <> ''
              or l.ctwa_captured_at is not null)
    ),
    'matched', (
      select count(*) from public.leads l
       where l.created_at >= now() - interval '30 days'
         and l.meta_lead_id is not null
    ),
    'ctwa', (
      select count(*) from public.leads l
       where l.created_at >= now() - interval '30 days'
         and l.ctwa_captured_at is not null
    ),
    'events', coalesce((
      select jsonb_agg(jsonb_build_object('event', event_name, 'test', is_test, 'status', status, 'channel', channel, 'n', n))
        from (
          select event_name, is_test, status, channel, count(*) as n
            from public.meta_events group by 1, 2, 3, 4
        ) t
    ), '[]'::jsonb),
    'last_sent_at', (select max(sent_at) from public.meta_events where status = 'sent' and not is_test),
    'purchases_without_value', (
      select count(*) from public.meta_events where event_name = 'Purchase' and value is null and not is_test
    ),
    'recent_errors', coalesce((
      select jsonb_agg(jsonb_build_object('event', event_name, 'error', error, 'at', updated_at, 'test', is_test, 'channel', channel))
        from (
          select event_name, error, updated_at, is_test, channel
            from public.meta_events where status = 'failed' order by updated_at desc limit 5
        ) e
    ), '[]'::jsonb),
    'last_match_at', (select last_match_at from public.meta_settings where id)
  );
$$;
revoke execute on function public.meta_overview() from public, anon;
grant execute on function public.meta_overview() to authenticated;
