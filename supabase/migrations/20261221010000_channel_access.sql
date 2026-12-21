-- Canais por pessoa: o admin escolhe se cada pessoa vê o WhatsApp e/ou o Instagram.
-- Admin vê tudo. A regra vale no banco (leads e o que pende deles) e nas rotas de conversa.

alter table public.team_members
  add column can_see_whatsapp boolean not null default true,
  add column can_see_instagram boolean not null default true;

alter table public.team_invites
  add column can_see_whatsapp boolean not null default true,
  add column can_see_instagram boolean not null default true;

-- A pessoa da sessão vê este canal? (admin sim; canal desconhecido, não)
create or replace function private.sees_channel(p_platform text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((
    select m.approved and (
      m.role = 'admin' or case p_platform
        when 'whatsapp' then m.can_see_whatsapp
        when 'instagram' then m.can_see_instagram
        else false
      end)
    from public.team_members m
    where m.user_id = (select auth.uid())
  ), false);
$$;
revoke execute on function private.sees_channel(text) from public, anon;
grant execute on function private.sees_channel(text) to authenticated;

-- Convite aplicado leva os canais junto.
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
         can_view_results = inv.can_view_results,
         can_see_whatsapp = inv.can_see_whatsapp,
         can_see_instagram = inv.can_see_instagram
   where user_id = p_user;
  delete from public.team_invites where email = inv.email;
  return true;
end;
$$;
revoke execute on function private.apply_invite(uuid, text) from public, anon, authenticated;

-- Convidar: a função ganha os dois canais (a assinatura antiga sai).
drop function public.team_invite(text, text, text, text, boolean, boolean, boolean, boolean);
create or replace function public.team_invite(
  p_email text,
  p_full_name text,
  p_job_title text,
  p_role text,
  p_only_own_leads boolean,
  p_can_send_messages boolean,
  p_can_move_leads boolean,
  p_can_view_results boolean,
  p_can_see_whatsapp boolean default true,
  p_can_see_instagram boolean default true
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
    (email, full_name, job_title, role, only_own_leads, can_send_messages, can_move_leads, can_view_results,
     can_see_whatsapp, can_see_instagram, invited_by)
  values
    (v_email, nullif(trim(p_full_name), ''), nullif(trim(p_job_title), ''), p_role,
     coalesce(p_only_own_leads, false), coalesce(p_can_send_messages, true),
     coalesce(p_can_move_leads, true), coalesce(p_can_view_results, true),
     coalesce(p_can_see_whatsapp, true), coalesce(p_can_see_instagram, true), (select auth.uid()))
  on conflict (email) do update set
    full_name = excluded.full_name, job_title = excluded.job_title, role = excluded.role,
    only_own_leads = excluded.only_own_leads, can_send_messages = excluded.can_send_messages,
    can_move_leads = excluded.can_move_leads, can_view_results = excluded.can_view_results,
    can_see_whatsapp = excluded.can_see_whatsapp, can_see_instagram = excluded.can_see_instagram,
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
revoke execute on function public.team_invite(text, text, text, text, boolean, boolean, boolean, boolean, boolean, boolean) from public, anon;
grant execute on function public.team_invite(text, text, text, text, boolean, boolean, boolean, boolean, boolean, boolean) to authenticated;

-- Leads: além de "só os próprios", só os canais liberados para a pessoa.
-- O que pende do lead (notas, eventos, etiquetas) já consulta `leads`, então segue a mesma regra.
drop policy leads_select on public.leads;
create policy leads_select on public.leads for select to authenticated
  using (
    (select private.is_approved())
    and ((select private.sees_all_leads()) or owner_id = (select auth.uid()))
    and private.sees_channel(platform)
  );
drop policy leads_update on public.leads;
create policy leads_update on public.leads for update to authenticated
  using (
    (select private.is_approved())
    and ((select private.sees_all_leads()) or owner_id = (select auth.uid()))
    and private.sees_channel(platform)
  )
  with check ((select private.is_approved()) and private.sees_channel(platform));
drop policy leads_insert on public.leads;
create policy leads_insert on public.leads for insert to authenticated
  with check ((select private.is_approved()) and private.sees_channel(platform));

-- Notificação push é de WhatsApp: só chega a quem vê o WhatsApp.
create or replace function public.push_webhook_targets(p_token text)
returns table (endpoint text, p256dh text, auth text)
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not exists (
    select 1 from private.push_webhook_secret s
     where s.token_hash = encode(extensions.digest(coalesce(p_token, ''), 'sha256'), 'hex')
  ) then
    raise exception 'unauthorized' using errcode = '42501';
  end if;
  return query
    select ps.endpoint, ps.p256dh, ps.auth
      from public.push_subscriptions ps
      join public.team_members tm on tm.user_id = ps.user_id and tm.approved
     where tm.role = 'admin' or tm.can_see_whatsapp;
end;
$$;
