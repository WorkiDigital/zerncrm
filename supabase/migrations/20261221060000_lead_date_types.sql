-- Tipos de data do lead: a data que antes era sempre "call" passa a ter um tipo (Call, Reunião, Evento, ...).
-- Só administrador cria, renomeia e apaga tipos; qualquer pessoa aprovada escolhe o tipo de cada lead.
-- Tipo em uso não pode ser apagado (restrict), para nenhum lead ficar sem saber o que a data significa.

create table public.lead_date_types (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(btrim(name)) between 1 and 30),
  -- true = só o dia (evento de 16 de janeiro); false = dia e hora (call às 15h)
  date_only boolean not null default false,
  position integer not null default 0,
  created_at timestamptz not null default now()
);
create unique index lead_date_types_name_ci_idx on public.lead_date_types (lower(btrim(name)));

alter table public.lead_date_types enable row level security;

create policy lead_date_types_select on public.lead_date_types for select to authenticated
  using ((select private.is_approved()));
create policy lead_date_types_insert on public.lead_date_types for insert to authenticated
  with check ((select private.is_admin()));
create policy lead_date_types_update on public.lead_date_types for update to authenticated
  using ((select private.is_admin())) with check ((select private.is_admin()));
create policy lead_date_types_delete on public.lead_date_types for delete to authenticated
  using ((select private.is_admin()));

insert into public.lead_date_types (name, date_only, position) values
  ('Call', false, 1),
  ('Reunião', false, 2),
  ('Evento', true, 3),
  ('Outro', false, 4);

alter table public.leads
  add column date_type_id uuid references public.lead_date_types (id) on delete restrict;
create index leads_date_type_idx on public.leads (date_type_id) where date_type_id is not null;

-- Leads que já tinham data marcada eram todos "call".
update public.leads
   set date_type_id = (select id from public.lead_date_types where name = 'Call')
 where call_at is not null and date_type_id is null;

alter publication supabase_realtime add table public.lead_date_types;
