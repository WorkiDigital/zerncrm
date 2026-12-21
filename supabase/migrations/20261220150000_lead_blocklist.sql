-- Lista de bloqueio: telefones de leads excluídos que a sincronização com a Zernio não deve recriar.
-- Chave = DDD + últimos 8 dígitos (a mesma de phoneKey() no código).
create table public.lead_blocklist (
  phone_key text primary key check (phone_key ~ '^[0-9]{10}$'),
  reason text,
  created_at timestamptz not null default now(),
  created_by uuid default auth.uid()
);

alter table public.lead_blocklist enable row level security;

create policy lead_blocklist_select on public.lead_blocklist
  for select to authenticated using ((select private.is_approved()));
create policy lead_blocklist_insert on public.lead_blocklist
  for insert to authenticated with check ((select private.is_admin()));
create policy lead_blocklist_delete on public.lead_blocklist
  for delete to authenticated using ((select private.is_admin()));
