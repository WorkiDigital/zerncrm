-- Formulário nativo da Meta vira card no pipeline mesmo sem conversa.
-- O card usa uma conversa provisória (conversation_id = 'form:<leadgenId>'), trocada pela real
-- quando a pessoa escrever. Aqui: quando o CRM leu os formulários pela última vez, a função que
-- limita essa leitura e o contador do painel Meta contando também os cards de formulário.

alter table public.meta_settings
  add column if not exists last_form_import_at timestamptz;

create or replace function public.form_import_claim(p_min_seconds integer default 60)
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
       set last_form_import_at = now()
     where id and (last_form_import_at is null or last_form_import_at < now() - make_interval(secs => greatest(p_min_seconds, 0)))
    returning 1
  )
  select exists (select 1 from u) into claimed;
  return claimed;
end;
$$;

revoke all on function public.form_import_claim(integer) from public, anon;
grant execute on function public.form_import_claim(integer) to authenticated;

create or replace function public.meta_overview()
returns jsonb
language sql
stable
set search_path = ''
as $$
  select jsonb_build_object(
    'ad_leads', (
      select count(*) from public.leads l
       where l.created_at >= now() - interval '30 days'
         and (coalesce(l.source ->> 'adId', '') <> ''
              or coalesce(l.source ->> 'campaignName', '') <> ''
              or coalesce(l.source ->> 'formId', '') <> '')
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
