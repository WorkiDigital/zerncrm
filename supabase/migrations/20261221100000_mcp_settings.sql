-- Servidor MCP (/api/mcp): o que o assistente conectado pode fazer além de ler.
-- Uma linha só. Todos os aprovados leem (o painel mostra o estado); só administrador muda.
-- As ferramentas do MCP gravam como a própria pessoa (RLS), então estas chaves não dão poder a
-- ninguém: só limitam o assistente. Enviar mensagem nasce desligado.
-- `enabled` é a chave geral: desligada, nenhuma ferramenta responde, nem as de leitura.
create table public.mcp_settings (
  id boolean primary key default true check (id),
  enabled boolean not null default true,
  allow_write boolean not null default true,
  allow_send boolean not null default false,
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users (id) on delete set null
);
insert into public.mcp_settings default values;

create index mcp_settings_updated_by_idx on public.mcp_settings (updated_by);

alter table public.mcp_settings enable row level security;

revoke all on public.mcp_settings from anon, public;
-- A tabela tem uma linha fixa: ninguém cria, apaga nem esvazia pela API.
revoke all on public.mcp_settings from authenticated;
grant select, update on public.mcp_settings to authenticated;

create policy mcp_settings_select on public.mcp_settings for select to authenticated
  using ((select private.is_approved()));
create policy mcp_settings_update on public.mcp_settings for update to authenticated
  using ((select private.is_admin())) with check ((select private.is_admin()));
