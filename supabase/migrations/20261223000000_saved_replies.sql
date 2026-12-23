-- Respostas salvas: atalhos de texto reaproveitáveis no composer, disparados por "/".
create table public.saved_replies (
  id uuid primary key default gen_random_uuid(),
  title text not null check (length(btrim(title)) > 0 and length(title) <= 60),
  content text not null check (length(btrim(content)) > 0 and length(content) <= 4000),
  shortcut text check (shortcut is null or shortcut ~ '^[a-z0-9_-]{1,30}$'),
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index saved_replies_shortcut_ci_idx on public.saved_replies (lower(shortcut)) where shortcut is not null;

alter table public.saved_replies enable row level security;

create policy saved_replies_select on public.saved_replies for select to authenticated
  using ((select private.is_approved()));
create policy saved_replies_insert on public.saved_replies for insert to authenticated
  with check ((select private.is_approved()));
create policy saved_replies_update on public.saved_replies for update to authenticated
  using ((select private.is_approved())) with check ((select private.is_approved()));
create policy saved_replies_delete on public.saved_replies for delete to authenticated
  using ((select private.is_approved()));

alter publication supabase_realtime add table public.saved_replies;
