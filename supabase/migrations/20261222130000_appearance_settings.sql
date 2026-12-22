-- The organization's default palette and each approved user's optional override.
-- Appearance is cosmetic only; neither table grants new CRM privileges.
create table public.appearance_settings (
  id boolean primary key default true check (id),
  palette text not null default 'gold' check (palette in ('gold','petrol','blue','emerald','violet','graphite','custom')),
  custom_color text,
  check ((palette = 'custom' and custom_color is not null and custom_color ~ '^#[0-9A-Fa-f]{6}$') or
         (palette <> 'custom' and custom_color is null))
);
insert into public.appearance_settings default values;
alter table public.appearance_settings enable row level security;
revoke all on public.appearance_settings from anon, authenticated, public;
grant select on public.appearance_settings to authenticated;
grant update (palette, custom_color) on public.appearance_settings to authenticated;
create policy appearance_org_read on public.appearance_settings for select to authenticated
  using ((select private.is_approved()));
create policy appearance_org_admin on public.appearance_settings for update to authenticated
  using ((select private.is_admin())) with check ((select private.is_admin()));

create table public.user_appearance_settings (
  user_id uuid primary key references auth.users(id) on delete cascade,
  palette text not null check (palette in ('gold','petrol','blue','emerald','violet','graphite','custom')),
  custom_color text,
  check ((palette = 'custom' and custom_color is not null and custom_color ~ '^#[0-9A-Fa-f]{6}$') or
         (palette <> 'custom' and custom_color is null))
);
alter table public.user_appearance_settings enable row level security;
revoke all on public.user_appearance_settings from anon, authenticated, public;
grant select, insert, update, delete on public.user_appearance_settings to authenticated;
create policy own_appearance on public.user_appearance_settings for all to authenticated
  using ((select private.is_approved()) and user_id = (select auth.uid()))
  with check ((select private.is_approved()) and user_id = (select auth.uid()));
