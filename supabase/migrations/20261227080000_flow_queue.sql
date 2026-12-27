-- Live com muita gente: até 1.500 modelos por dia, e a vaga volta quando o modelo não saiu por falta de espaço na Zernio.
create or replace function public.flow_may_message(p_token text, p_person uuid, p_phone text)
returns text language plpgsql security definer set search_path = '' as $$
declare
  k text := private.phone_key(p_phone);
  v_day timestamptz := now() - interval '24 hours';
begin
  perform private.flow_token_ok(p_token);
  if k is null then
    return 'blocked';
  end if;
  if exists (select 1 from public.flow_people p where p.opted_out_at is not null and private.phone_key(p.phone) = k) then
    return 'opted_out';
  end if;
  if exists (select 1 from public.lead_blocklist b where b.phone_key = k) then
    return 'blocked';
  end if;
  -- Um por vez: dois envios ao mesmo tempo não passam juntos pelo limite.
  perform pg_advisory_xact_lock(hashtext('flow_template_sends'));
  delete from public.flow_template_sends s where s.created_at < now() - interval '30 days';
  -- Pessoa: 3 modelos em 24 horas e até 2 telefones diferentes em 30 dias (um erro de digitação cabe).
  if (select count(*) from public.flow_template_sends s where s.person_id = p_person and s.created_at > v_day) >= 3
     or (select count(distinct s.phone_key) from public.flow_template_sends s where s.person_id = p_person and s.phone_key <> k) >= 2 then
    return 'limit_person';
  end if;
  if (select count(*) from public.flow_template_sends s where s.phone_key = k and s.created_at > v_day) >= 3 then
    return 'limit_phone';
  end if;
  if (select count(*) from public.flow_template_sends s where s.created_at > v_day) >= 1500 then
    return 'limit_day';
  end if;
  insert into public.flow_template_sends (person_id, phone_key) values (p_person, k);
  return 'ok';
end;
$$;

create or replace function public.flow_template_undo(p_token text, p_person uuid, p_phone text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform private.flow_token_ok(p_token);
  delete from public.flow_template_sends s
   where s.id = (select max(x.id) from public.flow_template_sends x
                  where x.person_id = p_person and x.phone_key = private.phone_key(p_phone) and x.created_at > now() - interval '5 minutes');
end;
$$;
revoke execute on function public.flow_template_undo(text, uuid, text) from public, authenticated;
grant execute on function public.flow_template_undo(text, uuid, text) to anon;
