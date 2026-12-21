-- Meta do mês: o alvo (em R$ ou em matrículas) da empresa e de cada pessoa, por mês.
-- Só administrador grava. Lê quem pode ver o Dashboard; quem vê só os próprios leads lê apenas a meta dele.

create table public.crm_goals (
  id uuid primary key default gen_random_uuid(),
  -- 1º dia do mês (a regra abaixo impede "15/12" e duas metas do mesmo mês).
  month date not null check (month = date_trunc('month', month)::date),
  kind text not null check (kind in ('revenue', 'enrollments')),
  -- nulo = meta da empresa inteira
  owner_id uuid references auth.users (id) on delete cascade,
  target numeric not null check (target > 0),
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index crm_goals_company_idx on public.crm_goals (month, kind) where owner_id is null;
create unique index crm_goals_owner_idx on public.crm_goals (month, kind, owner_id) where owner_id is not null;

alter table public.crm_goals enable row level security;

create policy crm_goals_select on public.crm_goals for select to authenticated
  using (
    (select private.is_approved())
    and (select private.member_allows('results'))
    and ((select private.sees_all_leads()) or owner_id = (select auth.uid()))
  );
create policy crm_goals_insert on public.crm_goals for insert to authenticated
  with check ((select private.is_admin()));
create policy crm_goals_update on public.crm_goals for update to authenticated
  using ((select private.is_admin())) with check ((select private.is_admin()));
create policy crm_goals_delete on public.crm_goals for delete to authenticated
  using ((select private.is_admin()));

-- Grava, troca ou apaga (alvo vazio ou zero) uma meta. Só administrador.
create or replace function public.crm_set_goal(p_month date, p_kind text, p_owner uuid, p_target numeric)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
begin
  if not (select private.is_admin()) then
    raise exception 'Só administradores definem a meta.' using errcode = '42501';
  end if;
  if p_kind not in ('revenue', 'enrollments') then
    raise exception 'Tipo de meta inválido.';
  end if;
  if p_month is null or p_month <> date_trunc('month', p_month)::date then
    raise exception 'O mês da meta precisa ser o primeiro dia do mês.';
  end if;

  if p_target is null or p_target <= 0 then
    delete from public.crm_goals
     where month = p_month and kind = p_kind and owner_id is not distinct from p_owner;
    return;
  end if;

  update public.crm_goals
     set target = p_target, updated_at = now(), created_by = (select auth.uid())
   where month = p_month and kind = p_kind and owner_id is not distinct from p_owner;
  if not found then
    insert into public.crm_goals (month, kind, owner_id, target, created_by)
    values (p_month, p_kind, p_owner, p_target, (select auth.uid()));
  end if;
end;
$$;
revoke execute on function public.crm_set_goal(date, text, uuid, numeric) from public, anon;
grant execute on function public.crm_set_goal(date, text, uuid, numeric) to authenticated;

-- Realizado do período: matriculados (leads hoje em etapa de ganho cuja data de fechamento cai no período),
-- o valor deles e o que está em negociação agora, no total e por responsável.
-- Roda com as permissões de quem chama, então quem vê só os próprios leads recebe só os números dele.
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
      ), '[]'::jsonb)
    )
  );
end;
$$;
revoke execute on function public.crm_goal_progress(timestamptz, timestamptz) from public, anon;
grant execute on function public.crm_goal_progress(timestamptz, timestamptz) to authenticated;
