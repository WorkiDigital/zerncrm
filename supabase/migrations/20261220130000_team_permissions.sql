-- Equipe: nome, função e permissões por pessoa, convites e regras no banco.
-- Quem é admin ignora as permissões. As regras valem mesmo fora da tela.

alter table public.team_members
  add column full_name text check (full_name is null or length(full_name) <= 80),
  add column job_title text check (job_title is null or length(job_title) <= 60),
  add column only_own_leads boolean not null default false,
  add column can_send_messages boolean not null default true,
  add column can_move_leads boolean not null default true,
  add column can_view_results boolean not null default true;

-- Convites: o admin cadastra a pessoa; quando ela se cadastra e CONFIRMA o e-mail, já entra aprovada.
create table public.team_invites (
  email text primary key check (email = lower(email) and length(email) between 5 and 254),
  full_name text check (full_name is null or length(full_name) <= 80),
  job_title text check (job_title is null or length(job_title) <= 60),
  role text not null default 'member' check (role in ('admin', 'member')),
  only_own_leads boolean not null default false,
  can_send_messages boolean not null default true,
  can_move_leads boolean not null default true,
  can_view_results boolean not null default true,
  invited_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now()
);
create index team_invites_invited_by_idx on public.team_invites (invited_by);
alter table public.team_invites enable row level security;
create policy team_invites_admin on public.team_invites for all to authenticated
  using ((select private.is_admin())) with check ((select private.is_admin()));

-- Perguntas de permissão (rodam com o usuário da sessão).
create or replace function private.member_allows(perm text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((
    select m.approved and (
      m.role = 'admin' or case perm
        when 'send' then m.can_send_messages
        when 'move' then m.can_move_leads
        when 'results' then m.can_view_results
        else false
      end)
    from public.team_members m
    where m.user_id = (select auth.uid())
  ), false);
$$;

create or replace function private.sees_all_leads()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((
    select m.approved and (m.role = 'admin' or not m.only_own_leads)
    from public.team_members m
    where m.user_id = (select auth.uid())
  ), false);
$$;

revoke execute on function private.member_allows(text) from public, anon;
revoke execute on function private.sees_all_leads() from public, anon;
grant execute on function private.member_allows(text) to authenticated;
grant execute on function private.sees_all_leads() to authenticated;

-- Aplica o convite a quem já tem linha em team_members.
create or replace function private.apply_invite(p_user uuid, p_email text)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  inv public.team_invites;
begin
  select * into inv from public.team_invites where email = lower(p_email);
  if not found then
    return false;
  end if;
  update public.team_members
     set approved = true,
         role = inv.role,
         full_name = inv.full_name,
         job_title = inv.job_title,
         only_own_leads = inv.only_own_leads,
         can_send_messages = inv.can_send_messages,
         can_move_leads = inv.can_move_leads,
         can_view_results = inv.can_view_results
   where user_id = p_user;
  delete from public.team_invites where email = inv.email;
  return true;
end;
$$;
revoke execute on function private.apply_invite(uuid, text) from public, anon, authenticated;

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  first_user boolean;
begin
  first_user := not exists (select 1 from public.team_members);
  insert into public.team_members (user_id, email, role, approved)
  values (new.id, coalesce(new.email, ''), case when first_user then 'admin' else 'member' end, first_user);
  -- Só vale convite para e-mail já confirmado: quem não é dono do e-mail não ganha acesso.
  if new.email_confirmed_at is not null and not first_user then
    perform private.apply_invite(new.id, coalesce(new.email, ''));
  end if;
  return new;
end;
$$;

create or replace function public.handle_user_confirmed()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if old.email_confirmed_at is null and new.email_confirmed_at is not null then
    perform private.apply_invite(new.id, coalesce(new.email, ''));
  end if;
  return new;
end;
$$;
revoke execute on function public.handle_user_confirmed() from public, anon, authenticated;

create trigger on_auth_user_confirmed
  after update of email_confirmed_at on auth.users
  for each row execute function public.handle_user_confirmed();

-- Convidar (só admin). Se a pessoa já se cadastrou e confirmou o e-mail, entra na hora.
create or replace function public.team_invite(
  p_email text,
  p_full_name text,
  p_job_title text,
  p_role text,
  p_only_own_leads boolean,
  p_can_send_messages boolean,
  p_can_move_leads boolean,
  p_can_view_results boolean
)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_email text := lower(trim(coalesce(p_email, '')));
  v_user uuid;
  v_confirmed boolean;
  v_approved boolean;
begin
  if not (select private.is_admin()) then
    raise exception 'Só administradores podem convidar.' using errcode = '42501';
  end if;
  if v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then
    raise exception 'E-mail inválido.';
  end if;
  if p_role not in ('admin', 'member') then
    raise exception 'Função inválida.';
  end if;

  select m.user_id, m.approved into v_user, v_approved from public.team_members m where lower(m.email) = v_email;
  if v_user is not null and v_approved then
    raise exception 'Essa pessoa já está na equipe.';
  end if;

  insert into public.team_invites
    (email, full_name, job_title, role, only_own_leads, can_send_messages, can_move_leads, can_view_results, invited_by)
  values
    (v_email, nullif(trim(p_full_name), ''), nullif(trim(p_job_title), ''), p_role,
     coalesce(p_only_own_leads, false), coalesce(p_can_send_messages, true),
     coalesce(p_can_move_leads, true), coalesce(p_can_view_results, true), (select auth.uid()))
  on conflict (email) do update set
    full_name = excluded.full_name, job_title = excluded.job_title, role = excluded.role,
    only_own_leads = excluded.only_own_leads, can_send_messages = excluded.can_send_messages,
    can_move_leads = excluded.can_move_leads, can_view_results = excluded.can_view_results,
    invited_by = excluded.invited_by;

  if v_user is not null then
    select (u.email_confirmed_at is not null) into v_confirmed from auth.users u where u.id = v_user;
    if v_confirmed then
      perform private.apply_invite(v_user, v_email);
      return 'applied';
    end if;
  end if;
  return 'invited';
end;
$$;
revoke execute on function public.team_invite(text, text, text, text, boolean, boolean, boolean, boolean) from public, anon;
grant execute on function public.team_invite(text, text, text, text, boolean, boolean, boolean, boolean) to authenticated;

-- Leads: quem só vê os próprios enxerga apenas os leads em que é o responsável.
drop policy leads_select on public.leads;
create policy leads_select on public.leads for select to authenticated
  using (
    (select private.is_approved())
    and ((select private.sees_all_leads()) or owner_id = (select auth.uid()))
  );
drop policy leads_update on public.leads;
create policy leads_update on public.leads for update to authenticated
  using (
    (select private.is_approved())
    and ((select private.sees_all_leads()) or owner_id = (select auth.uid()))
  )
  with check ((select private.is_approved()));

-- O que pende de um lead segue a visibilidade do lead (a regra de leads vale dentro da consulta).
drop policy events_select on public.lead_events;
create policy events_select on public.lead_events for select to authenticated
  using ((select private.is_approved()) and exists (select 1 from public.leads l where l.id = lead_id));

drop policy notes_select on public.lead_notes;
create policy notes_select on public.lead_notes for select to authenticated
  using ((select private.is_approved()) and exists (select 1 from public.leads l where l.id = lead_id));
drop policy notes_insert on public.lead_notes;
create policy notes_insert on public.lead_notes for insert to authenticated
  with check (
    (select private.is_approved()) and author_id = (select auth.uid())
    and exists (select 1 from public.leads l where l.id = lead_id)
  );

drop policy lead_tags_select on public.lead_tags;
create policy lead_tags_select on public.lead_tags for select to authenticated
  using ((select private.is_approved()) and exists (select 1 from public.leads l where l.id = lead_id));
drop policy lead_tags_insert on public.lead_tags;
create policy lead_tags_insert on public.lead_tags for insert to authenticated
  with check ((select private.is_approved()) and exists (select 1 from public.leads l where l.id = lead_id));
drop policy lead_tags_delete on public.lead_tags;
create policy lead_tags_delete on public.lead_tags for delete to authenticated
  using ((select private.is_approved()) and exists (select 1 from public.leads l where l.id = lead_id));

-- Mover lead de etapa (inclui ganho e perda) exige a permissão. Contas internas (sem usuário) passam.
create or replace function public.leads_before_update()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  new_kind text;
begin
  new.updated_at := now();

  if new.stage_id is distinct from old.stage_id then
    if (select auth.uid()) is not null and not (select private.member_allows('move')) then
      raise exception 'Você não tem permissão para mover leads de etapa.' using errcode = '42501';
    end if;
    new.stage_changed_at := now();
    select kind into new_kind from public.pipeline_stages where id = new.stage_id;
    if new_kind = 'open' then
      new.closed_reason := null;
    end if;
    insert into public.lead_events (lead_id, user_id, kind, from_stage_id, to_stage_id, reason, value)
    values (
      new.id,
      (select auth.uid()),
      'stage_change',
      old.stage_id,
      new.stage_id,
      case when new_kind <> 'open' then new.closed_reason end,
      case when new_kind = 'won' then new.deal_value end
    );
  end if;

  if new.next_action is distinct from old.next_action
     or new.next_action_at is distinct from old.next_action_at then
    if new.next_action is not null then
      insert into public.lead_events (lead_id, user_id, kind, reason)
      values (new.id, (select auth.uid()), 'next_action', new.next_action);
    elsif old.next_action is not null then
      insert into public.lead_events (lead_id, user_id, kind, reason)
      values (new.id, (select auth.uid()), 'next_action_done', old.next_action);
    end if;
  end if;

  return new;
end;
$$;

-- Resultados: a função de métricas passa a exigir a permissão (a original foi para o schema private).
alter function public.crm_metrics(timestamptz, timestamptz, text) set schema private;
create or replace function public.crm_metrics(p_from timestamptz, p_to timestamptz, p_bucket text default 'day')
returns jsonb
language plpgsql
stable
security invoker
set search_path = ''
as $$
begin
  if not (select private.member_allows('results')) then
    raise exception 'Você não tem permissão para ver Resultados.' using errcode = '42501';
  end if;
  return private.crm_metrics(p_from, p_to, p_bucket);
end;
$$;
revoke execute on function public.crm_metrics(timestamptz, timestamptz, text) from public, anon;
grant execute on function public.crm_metrics(timestamptz, timestamptz, text) to authenticated;
