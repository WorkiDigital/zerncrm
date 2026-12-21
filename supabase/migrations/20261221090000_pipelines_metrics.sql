-- Resultados por pipeline: o funil, o tempo por etapa e os números passam a olhar um pipeline por vez
-- (sem dizer qual, o padrão). Misturar etapas de pipelines diferentes no mesmo funil daria números sem sentido.
-- A função base é longa; em vez de repeti-la, a migration copia a definição atual e troca só os dois trechos.

do $m$
declare
  d text;
begin
  d := pg_get_functiondef('private.crm_metrics_base(timestamptz,timestamptz,text)'::regprocedure);
  d := replace(d, $$p_bucket text DEFAULT 'day'::text)$$, $$p_bucket text DEFAULT 'day'::text, p_pipeline uuid DEFAULT NULL::uuid)$$);
  d := replace(
    d,
    'select id, slug, name, position, kind, color from pipeline_stages',
    'select id, slug, name, position, kind, color from pipeline_stages where pipeline_id = coalesce(p_pipeline, (select id from pipelines where is_default))'
  );
  if position('p_pipeline uuid' in d) = 0 or position('where pipeline_id = coalesce' in d) = 0 then
    raise exception 'A definição de crm_metrics_base mudou; ajuste a migration.';
  end if;
  execute d;
end
$m$;

create or replace function private.crm_metrics(
  p_from timestamptz, p_to timestamptz, p_bucket text default 'day', p_pipeline uuid default null
)
returns jsonb
language sql
stable
set search_path to 'public'
as $$
  select jsonb_set(
    jsonb_set(b.m, '{kpis,open_value}', to_jsonb(coalesce(o.total, 0))),
    '{kpis,open_with_value}', to_jsonb(coalesce(o.n, 0))
  )
  from (select private.crm_metrics_base(p_from, p_to, p_bucket, p_pipeline) as m) b,
  (
    select sum(l.deal_value) as total, count(*) filter (where l.deal_value > 0) as n
    from leads l join pipeline_stages s on s.id = l.stage_id
    where s.kind = 'open'
      and s.pipeline_id = coalesce(p_pipeline, (select id from pipelines where is_default))
  ) o;
$$;

create or replace function public.crm_metrics(
  p_from timestamptz, p_to timestamptz, p_bucket text default 'day', p_pipeline uuid default null
)
returns jsonb
language plpgsql
stable
set search_path to ''
as $$
begin
  if not (select private.member_allows('results')) then
    raise exception 'Você não tem permissão para ver Resultados.' using errcode = '42501';
  end if;
  return private.crm_metrics(p_from, p_to, p_bucket, p_pipeline);
end;
$$;

drop function public.crm_metrics(timestamptz, timestamptz, text);
drop function private.crm_metrics(timestamptz, timestamptz, text);
drop function private.crm_metrics_base(timestamptz, timestamptz, text);

revoke execute on function public.crm_metrics(timestamptz, timestamptz, text, uuid) from public, anon;
revoke execute on function private.crm_metrics(timestamptz, timestamptz, text, uuid) from public, anon;
revoke execute on function private.crm_metrics_base(timestamptz, timestamptz, text, uuid) from public, anon;
grant execute on function public.crm_metrics(timestamptz, timestamptz, text, uuid) to authenticated;
grant execute on function private.crm_metrics(timestamptz, timestamptz, text, uuid) to authenticated;
grant execute on function private.crm_metrics_base(timestamptz, timestamptz, text, uuid) to authenticated;

-- Metas: leads novos entram na primeira etapa do pipeline padrão (antes, a primeira etapa de todas).
do $g$
declare
  d text;
begin
  d := pg_get_functiondef('public.crm_goal_progress(timestamptz,timestamptz)'::regprocedure);
  d := replace(
    d,
    '(select s.id from public.pipeline_stages s order by s.position limit 1)',
    '(select s.id from public.pipeline_stages s join public.pipelines pl on pl.id = s.pipeline_id where pl.is_default order by s.position limit 1)'
  );
  if position('pl.is_default' in d) = 0 then
    raise exception 'A definição de crm_goal_progress mudou; ajuste a migration.';
  end if;
  execute d;
end
$g$;
