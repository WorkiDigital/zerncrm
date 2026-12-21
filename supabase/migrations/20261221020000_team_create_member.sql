-- O admin cria o acesso da pessoa com e-mail e senha: a conta já nasce confirmada, sem e-mail e sem cadastro.
-- A senha é guardada só como hash (bcrypt); nada fica em texto.

create or replace function public.team_create_member(
  p_email text,
  p_password text,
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
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_email text := lower(trim(coalesce(p_email, '')));
  v_id uuid := gen_random_uuid();
begin
  if not (select private.is_admin()) then
    raise exception 'Só administradores podem criar acessos.' using errcode = '42501';
  end if;
  if v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then
    raise exception 'E-mail inválido.';
  end if;
  if length(coalesce(p_password, '')) < 8 then
    raise exception 'A senha precisa ter pelo menos 8 caracteres.';
  end if;
  if p_role not in ('admin', 'member') then
    raise exception 'Função inválida.';
  end if;
  if exists (select 1 from auth.users u where lower(u.email) = v_email) then
    raise exception 'Já existe uma conta com esse e-mail.';
  end if;

  insert into auth.users (
    instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
    raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
    confirmation_token, recovery_token, email_change_token_new, email_change
  ) values (
    '00000000-0000-0000-0000-000000000000', v_id, 'authenticated', 'authenticated', v_email,
    extensions.crypt(p_password, extensions.gen_salt('bf')), now(),
    '{"provider":"email","providers":["email"]}'::jsonb,
    jsonb_build_object('sub', v_id::text, 'email', v_email, 'email_verified', true),
    now(), now(),
    '', '', '', ''
  );

  insert into auth.identities (provider_id, user_id, identity_data, provider, created_at, updated_at)
  values (
    v_id::text, v_id,
    jsonb_build_object('sub', v_id::text, 'email', v_email, 'email_verified', true, 'phone_verified', false),
    'email', now(), now()
  );

  -- O gatilho do cadastro já criou a linha da equipe (pendente); aqui ela vira a pessoa liberada.
  update public.team_members
     set approved = true,
         role = p_role,
         full_name = nullif(trim(p_full_name), ''),
         job_title = nullif(trim(p_job_title), ''),
         only_own_leads = coalesce(p_only_own_leads, false),
         can_send_messages = coalesce(p_can_send_messages, true),
         can_move_leads = coalesce(p_can_move_leads, true),
         can_view_results = coalesce(p_can_view_results, true),
         can_see_whatsapp = coalesce(p_can_see_whatsapp, true),
         can_see_instagram = coalesce(p_can_see_instagram, true)
   where user_id = v_id;

  delete from public.team_invites where email = v_email;
  return v_id;
end;
$$;
revoke execute on function public.team_create_member(text, text, text, text, text, boolean, boolean, boolean, boolean, boolean, boolean) from public, anon;
grant execute on function public.team_create_member(text, text, text, text, text, boolean, boolean, boolean, boolean, boolean, boolean) to authenticated;

-- Nova senha de alguém da equipe (só admin).
create or replace function public.team_set_password(p_user uuid, p_password text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not (select private.is_admin()) then
    raise exception 'Só administradores podem trocar senhas.' using errcode = '42501';
  end if;
  if length(coalesce(p_password, '')) < 8 then
    raise exception 'A senha precisa ter pelo menos 8 caracteres.';
  end if;
  if not exists (select 1 from public.team_members m where m.user_id = p_user) then
    raise exception 'Pessoa não encontrada.';
  end if;
  update auth.users
     set encrypted_password = extensions.crypt(p_password, extensions.gen_salt('bf')),
         updated_at = now()
   where id = p_user;
end;
$$;
revoke execute on function public.team_set_password(uuid, text) from public, anon;
grant execute on function public.team_set_password(uuid, text) to authenticated;
