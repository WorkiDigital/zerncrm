-- Etiquetas para leads (tags + lead_tags), com acesso por RLS e atualização ao vivo.
create table public.tags (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(btrim(name)) > 0 and length(name) <= 30),
  color text not null default '#64748b' check (color ~ '^#[0-9a-fA-F]{6}$'),
  created_at timestamptz not null default now()
);
create unique index tags_name_ci_idx on public.tags (lower(btrim(name)));

create table public.lead_tags (
  lead_id uuid not null references public.leads (id) on delete cascade,
  tag_id uuid not null references public.tags (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (lead_id, tag_id)
);
create index lead_tags_tag_idx on public.lead_tags (tag_id);

alter table public.tags enable row level security;
alter table public.lead_tags enable row level security;

create policy tags_select on public.tags for select to authenticated
  using ((select private.is_approved()));
create policy tags_insert on public.tags for insert to authenticated
  with check ((select private.is_approved()));
create policy tags_update on public.tags for update to authenticated
  using ((select private.is_approved())) with check ((select private.is_approved()));
create policy tags_delete on public.tags for delete to authenticated
  using ((select private.is_admin()));

create policy lead_tags_select on public.lead_tags for select to authenticated
  using ((select private.is_approved()));
create policy lead_tags_insert on public.lead_tags for insert to authenticated
  with check ((select private.is_approved()));
create policy lead_tags_delete on public.lead_tags for delete to authenticated
  using ((select private.is_approved()));

alter publication supabase_realtime add table public.tags;
alter publication supabase_realtime add table public.lead_tags;
