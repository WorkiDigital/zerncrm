-- Metas livres: cada meta ganha um nome (ex.: Agendamentos, Pacientes) e a etapa do funil que conta.
-- stage_id nulo = o comportamento antigo (leads fechados em qualquer etapa de ganho no mês).
-- Com etapa escolhida, conta quem entrou nela no mês, mesmo que tenha avançado depois.

alter table public.crm_goals
  add column name text check (name is null or char_length(btrim(name)) between 1 and 40),
  add column stage_id uuid references public.pipeline_stages (id) on delete cascade;

alter table public.crm_goals alter column created_by set default auth.uid();

-- Uma meta por mês, medida, dono e etapa (nulo conta como um valor só).
create unique index crm_goals_scope_idx on public.crm_goals (
  month,
  kind,
  coalesce(owner_id, '00000000-0000-0000-0000-000000000000'::uuid),
  coalesce(stage_id, '00000000-0000-0000-0000-000000000000'::uuid)
);

-- Realizado do período. Mantém as chaves antigas (won, won_value, open_*, by_owner) e acrescenta by_stage:
-- por etapa e responsável, quantos leads entraram na etapa no período e o valor deles hoje.
-- A 1ª etapa do funil também conta os leads criados no período (eles nascem nela, sem evento de troca).
create or replace function public.crm_goal_progress(p_from timestamptz, p_to timestamptz)
returns jsonb
language plpgsql
stable
security invoker
set search_path = ''
as $$
begin
  if not (select private.member_allows('results')) then
    raise exception 'Você não tem permissão para ver o Dashboard.' using errcode = '42501';
  end if;
  return (
    with won as (
      select l.owner_id, l.deal_value
      from public.leads l join public.pipeline_stages s on s.id = l.stage_id
      where s.kind = 'won' and l.stage_changed_at >= p_from and l.stage_changed_at < p_to
    ),
    open_leads as (
      select l.owner_id, l.deal_value
      from public.leads l join public.pipeline_stages s on s.id = l.stage_id
      where s.kind = 'open'
    ),
    owners as (
      select owner_id from won union select owner_id from open_leads
    ),
    entered as (
      select e.lead_id, e.to_stage_id as stage_id
      from public.lead_events e
      where e.kind = 'stage_change' and e.to_stage_id is not null
        and e.created_at >= p_from and e.created_at < p_to
      union
      select l.id, (select s.id from public.pipeline_stages s order by s.position limit 1)
      from public.leads l
      where l.created_at >= p_from and l.created_at < p_to
    ),
    by_stage as (
      select en.stage_id, l.owner_id, count(*) as n, coalesce(sum(l.deal_value), 0) as v
      from entered en join public.leads l on l.id = en.lead_id
      group by en.stage_id, l.owner_id
    )
    select jsonb_build_object(
      'won', (select count(*) from won),
      'won_value', (select coalesce(sum(deal_value), 0) from won),
      'open_count', (select count(*) from open_leads),
      'open_value', (select coalesce(sum(deal_value), 0) from open_leads),
      'by_owner', coalesce((
        select jsonb_agg(jsonb_build_object(
          'owner_id', o.owner_id,
          'won', (select count(*) from won w where w.owner_id is not distinct from o.owner_id),
          'won_value', (select coalesce(sum(w.deal_value), 0) from won w where w.owner_id is not distinct from o.owner_id),
          'open_value', (select coalesce(sum(p.deal_value), 0) from open_leads p where p.owner_id is not distinct from o.owner_id)
        ))
        from owners o
      ), '[]'::jsonb),
      'by_stage', coalesce((
        select jsonb_agg(jsonb_build_object('stage_id', b.stage_id, 'owner_id', b.owner_id, 'count', b.n, 'value', b.v))
        from by_stage b
      ), '[]'::jsonb)
    )
  );
end;
$$;
revoke execute on function public.crm_goal_progress(timestamptz, timestamptz) from public, anon;
grant execute on function public.crm_goal_progress(timestamptz, timestamptz) to authenticated;
