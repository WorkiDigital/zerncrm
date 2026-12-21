-- Texto da tela de entrada (título e frase abaixo dele), editável pelo administrador.
-- Uma linha só. A tela de entrada é vista antes do login, então a leitura é pública (anon);
-- são só dois textos curtos, sem dado de ninguém. Só administrador altera.
create table public.brand_settings (
  id boolean primary key default true check (id),
  login_title text not null default 'Zerncrm'
    check (char_length(btrim(login_title)) between 1 and 40),
  login_subtitle text not null default 'Entre para ver os leads e as conversas.'
    check (char_length(login_subtitle) <= 120),
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users (id) on delete set null
);
insert into public.brand_settings default values;

create index brand_settings_updated_by_idx on public.brand_settings (updated_by);

alter table public.brand_settings enable row level security;

revoke all on public.brand_settings from anon, authenticated, public;
-- Linha fixa: ninguém cria, apaga nem esvazia pela API.
grant select on public.brand_settings to anon, authenticated;
grant update (login_title, login_subtitle, updated_at, updated_by) on public.brand_settings to authenticated;

create policy brand_settings_select on public.brand_settings for select to anon, authenticated
  using (true);
create policy brand_settings_update on public.brand_settings for update to authenticated
  using ((select private.is_admin())) with check ((select private.is_admin()));
