-- Zerncrm: equipe, etapas do funil, leads, notas e historico (com RLS).
-- Estado final das migrations aplicadas no projeto Supabase.

create schema if not exists private;
grant usage on schema private to authenticated;

-- Equipe: o primeiro usuario cadastrado vira admin aprovado; os demais ficam pendentes ate um admin aprovar.
create table public.team_members (
  user_id uuid primary key references auth.users (id) on delete cascade,
  email text not null,
  role text not null default 'member' check (role in ('admin', 'member')),
  approved boolean not null default false,
  created_at timestamptz not null default now()
);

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
  return new;
end;
$$;

revoke execute on function public.handle_new_user() from public, anon, authenticated;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

create or replace function private.is_approved()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.team_members
    where user_id = (select auth.uid()) and approved
  );
$$;

create or replace function private.is_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.team_members
    where user_id = (select auth.uid()) and approved and role = 'admin'
  );
$$;

revoke execute on function private.is_approved() from public, anon;
revoke execute on function private.is_admin() from public, anon;
grant execute on function private.is_approved() to authenticated;
grant execute on function private.is_admin() to authenticated;

-- Etapas do funil
create table public.pipeline_stages (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique,
  name text not null,
  position integer not null,
  color text not null default '#64748b',
  created_at timestamptz not null default now()
);

insert into public.pipeline_stages (slug, name, position, color) values
  ('novo-lead', 'Novo lead', 1, '#3b82f6'),
  ('call-agendada', 'Call agendada', 2, '#f59e0b'),
  ('call-feita', 'Call feita', 3, '#8b5cf6'),
  ('matriculado', 'Matriculado', 4, '#22c55e'),
  ('perdido', 'Perdido', 5, '#ef4444');

-- Leads (uma conversa de WhatsApp = um lead)
create table public.leads (
  id uuid primary key default gen_random_uuid(),
  account_id text not null,
  conversation_id text not null,
  platform text not null default 'whatsapp',
  name text,
  phone text,
  username text,
  stage_id uuid not null references public.pipeline_stages (id),
  owner_id uuid references auth.users (id) on delete set null,
  source jsonb not null default '{}'::jsonb,
  form_answers jsonb not null default '{}'::jsonb,
  last_message text,
  last_message_at timestamptz,
  stage_changed_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (account_id, conversation_id)
);

create index leads_stage_id_idx on public.leads (stage_id);
create index leads_owner_id_idx on public.leads (owner_id);
create index leads_last_message_at_idx on public.leads (last_message_at desc nulls last);

create table public.lead_notes (
  id uuid primary key default gen_random_uuid(),
  lead_id uuid not null references public.leads (id) on delete cascade,
  author_id uuid references auth.users (id) on delete set null,
  body text not null check (length(trim(body)) > 0),
  created_at timestamptz not null default now()
);

create index lead_notes_lead_id_idx on public.lead_notes (lead_id, created_at desc);
create index lead_notes_author_id_idx on public.lead_notes (author_id);

create table public.lead_events (
  id uuid primary key default gen_random_uuid(),
  lead_id uuid not null references public.leads (id) on delete cascade,
  user_id uuid references auth.users (id) on delete set null,
  kind text not null default 'stage_change',
  from_stage_id uuid references public.pipeline_stages (id) on delete set null,
  to_stage_id uuid references public.pipeline_stages (id) on delete set null,
  created_at timestamptz not null default now()
);

create index lead_events_lead_id_idx on public.lead_events (lead_id, created_at desc);
create index lead_events_user_id_idx on public.lead_events (user_id);
create index lead_events_from_stage_idx on public.lead_events (from_stage_id);
create index lead_events_to_stage_idx on public.lead_events (to_stage_id);

create or replace function public.leads_before_update()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  new.updated_at := now();
  if new.stage_id is distinct from old.stage_id then
    new.stage_changed_at := now();
    insert into public.lead_events (lead_id, user_id, kind, from_stage_id, to_stage_id)
    values (new.id, (select auth.uid()), 'stage_change', old.stage_id, new.stage_id);
  end if;
  return new;
end;
$$;

revoke execute on function public.leads_before_update() from public, anon, authenticated;

create trigger leads_before_update
  before update on public.leads
  for each row execute function public.leads_before_update();

-- RLS
alter table public.team_members enable row level security;
alter table public.pipeline_stages enable row level security;
alter table public.leads enable row level security;
alter table public.lead_notes enable row level security;
alter table public.lead_events enable row level security;

create policy team_members_select on public.team_members for select to authenticated
  using (
    user_id = (select auth.uid())
    or (select private.is_admin())
    or (approved and (select private.is_approved()))
  );
create policy team_members_update on public.team_members for update to authenticated
  using ((select private.is_admin())) with check ((select private.is_admin()));
create policy team_members_delete on public.team_members for delete to authenticated
  using ((select private.is_admin()) and user_id <> (select auth.uid()));

create policy stages_select on public.pipeline_stages for select to authenticated
  using ((select private.is_approved()));
create policy stages_admin_write on public.pipeline_stages for all to authenticated
  using ((select private.is_admin())) with check ((select private.is_admin()));

create policy leads_select on public.leads for select to authenticated
  using ((select private.is_approved()));
create policy leads_insert on public.leads for insert to authenticated
  with check ((select private.is_approved()));
create policy leads_update on public.leads for update to authenticated
  using ((select private.is_approved())) with check ((select private.is_approved()));
create policy leads_delete on public.leads for delete to authenticated
  using ((select private.is_admin()));

create policy notes_select on public.lead_notes for select to authenticated
  using ((select private.is_approved()));
create policy notes_insert on public.lead_notes for insert to authenticated
  with check ((select private.is_approved()) and author_id = (select auth.uid()));
create policy notes_delete on public.lead_notes for delete to authenticated
  using (author_id = (select auth.uid()) or (select private.is_admin()));

create policy events_select on public.lead_events for select to authenticated
  using ((select private.is_approved()));
