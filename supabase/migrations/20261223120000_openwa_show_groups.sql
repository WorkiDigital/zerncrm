-- Cada instância do WhatsApp Business (OpenWA) escolhe se os grupos aparecem nas conversas.
-- Padrão: aparecem, como hoje. Quem altera: as políticas de UPDATE já existentes (só administrador).
alter table public.openwa_instances
  add column if not exists show_groups boolean not null default true;
