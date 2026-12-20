-- Resultados: "Em negociação" = soma do valor dos leads em etapas em andamento (foto de agora,
-- não depende do período). A função de métricas existente vira a base e a nova a envolve,
-- só acrescentando duas chaves em kpis.
alter function private.crm_metrics(timestamptz, timestamptz, text) rename to crm_metrics_base;

create function private.crm_metrics(p_from timestamptz, p_to timestamptz, p_bucket text default 'day')
returns jsonb
language sql
stable
set search_path = public
as $$
  select jsonb_set(
    jsonb_set(b.m, '{kpis,open_value}', to_jsonb(coalesce(o.total, 0))),
    '{kpis,open_with_value}', to_jsonb(coalesce(o.n, 0))
  )
  from (select private.crm_metrics_base(p_from, p_to, p_bucket) as m) b,
  (
    select sum(l.deal_value) as total, count(*) filter (where l.deal_value > 0) as n
    from leads l join pipeline_stages s on s.id = l.stage_id
    where s.kind = 'open'
  ) o;
$$;

revoke all on function private.crm_metrics_base(timestamptz, timestamptz, text) from public, anon;
revoke all on function private.crm_metrics(timestamptz, timestamptz, text) from public, anon;
grant execute on function private.crm_metrics(timestamptz, timestamptz, text) to authenticated, service_role;
