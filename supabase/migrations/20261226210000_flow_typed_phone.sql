-- Telefone digitado em um fluxo não prova de quem ele é. O confirmado é o da própria conversa (WhatsApp).
-- 1) Digitar o telefone de outro lead não mexe no card dele, e digitar um telefone bloqueado não tira o bloqueio:
--    o número fica escrito nas respostas do card de quem digitou, com o aviso.
-- 2) Modelo do WhatsApp por fluxo tem limite por pessoa, por telefone e no total do dia.
-- Aplicar ANTES do deploy do código. Não muda nem apaga dado existente.

create or replace function public.flow_make_lead(p_token text, p_person uuid, p_data jsonb)
returns text language plpgsql security definer set search_path = '' as $$
#variable_conflict use_column
declare
  p public.flow_people;
  v_stage uuid;
  v_owner uuid;
  v_tags uuid[];
  v_name text := nullif(left(btrim(p_data ->> 'name'), 200), '');
  v_phone text := nullif(p_data ->> 'phone', '');
  v_key text := private.phone_key(p_data ->> 'phone');
  v_source jsonb := jsonb_strip_nulls(jsonb_build_object('flowId', p_data ->> 'flowId', 'flowName', p_data ->> 'flowName', 'flowAt', now()));
  v_answers jsonb := case when jsonb_typeof(p_data -> 'answers') = 'object' then p_data -> 'answers' else '{}'::jsonb end;
  v_lead uuid;
  v_direct boolean;
  v_card_key text;
  v_warning text;
  v_result text;
begin
  perform private.flow_token_ok(p_token);
  select * into p from public.flow_people x where x.id = p_person;
  if not found then
    raise exception 'pessoa não encontrada' using errcode = '22023';
  end if;
  select s.id into v_stage from public.pipeline_stages s where s.id::text = p_data ->> 'stageId' and s.kind = 'open';
  if v_stage is null then
    raise exception 'A etapa escolhida no bloco não existe mais.' using errcode = '23514';
  end if;
  select m.user_id into v_owner from public.team_members m where m.user_id::text = p_data ->> 'ownerId' and m.approved;
  select coalesce(array_agg(t.id), '{}') into v_tags from public.tags t
   where t.id::text in (select jsonb_array_elements_text(coalesce(p_data -> 'tagIds', '[]')));

  perform private.lead_create_lock();
  v_lead := private.flow_lead_of(p);
  v_direct := v_lead is not null;
  -- Só o telefone da própria conversa junta esta pessoa a um card que já existe.
  if v_lead is null and private.phone_key(p.phone) is not null then
    select l.id into v_lead from public.leads l
     where private.phone_key(l.phone) = private.phone_key(p.phone)
     order by coalesce(l.last_message_at, l.created_at) desc limit 1;
  end if;

  if v_key is not null and v_key is distinct from private.phone_key(p.phone) then
    select private.phone_key(l.phone) into v_card_key from public.leads l where l.id = v_lead;
    v_warning := case
      when exists (select 1 from public.leads l where private.phone_key(l.phone) = v_key and l.id is distinct from v_lead)
        then ' (já está em outro card: confirme com a pessoa)'
      when exists (select 1 from public.lead_blocklist b where b.phone_key = v_key)
        then ' (número de um contato excluído: confirme com a pessoa)'
      when coalesce(v_card_key, private.phone_key(p.phone), v_key) <> v_key then '' end;
    if v_warning is not null then
      v_answers := v_answers || jsonb_build_object('Telefone informado', v_phone || v_warning);
      v_phone := null;
    end if;
  end if;

  if v_lead is not null then
    update public.leads l set
      phone = coalesce(l.phone, p.phone, v_phone),
      username = coalesce(l.username, p.username),
      name = coalesce(l.name, v_name, p.name),
      source = l.source || v_source,
      form_answers = l.form_answers || v_answers,
      stage_id = case when (p_data ->> 'moveExisting')::boolean then v_stage else l.stage_id end,
      owner_id = coalesce(l.owner_id, v_owner)
    where l.id = v_lead;
    if not v_direct then
      insert into public.lead_conversations (account_id, conversation_id, platform, lead_id)
      values (p.account_id, p.conversation_id, p.platform, v_lead) on conflict do nothing;
    end if;
    v_result := 'updated';
  else
    insert into public.leads (account_id, conversation_id, platform, name, phone, username, stage_id, owner_id, source, form_answers)
    values (p.account_id, p.conversation_id, p.platform, coalesce(v_name, p.name), coalesce(p.phone, v_phone),
            p.username, v_stage, v_owner, v_source, v_answers)
    returning id into v_lead;
    if v_lead is null then
      return 'blocked';
    end if;
    v_result := 'created';
  end if;

  insert into public.lead_tags (lead_id, tag_id)
  select v_lead, t.id from public.tags t where t.id = any (v_tags || p.tag_ids) on conflict do nothing;
  return v_result;
end;
$$;

-- Modelos que os fluxos mandaram, só para contar. Sem nome e sem texto; some depois de 30 dias.
create table public.flow_template_sends (
  id bigint generated always as identity primary key,
  person_id uuid not null references public.flow_people (id) on delete cascade,
  phone_key text not null,
  created_at timestamptz not null default now()
);
create index flow_template_sends_created_idx on public.flow_template_sends (created_at);
alter table public.flow_template_sends enable row level security;
revoke all on public.flow_template_sends from anon, authenticated;

-- ok (e já conta este envio) | opted_out | blocked | limit_person | limit_phone | limit_day.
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
  if (select count(*) from public.flow_template_sends s where s.created_at > v_day) >= 500 then
    return 'limit_day';
  end if;
  insert into public.flow_template_sends (person_id, phone_key) values (p_person, k);
  return 'ok';
end;
$$;
revoke execute on function public.flow_may_message(text, uuid, text) from public, authenticated;
grant execute on function public.flow_may_message(text, uuid, text) to anon;
