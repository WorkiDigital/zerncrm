-- Painel de Resultados dos fluxos: entradas, resposta, etapas, vendas, anúncios, frases não entendidas e espera pela equipe.
-- Só leitura dos dados que já existem. Não muda nem apaga leads, conversas ou fluxos.

-- Quais blocos contam como etapa no painel, na ordem. Sem linha aqui, a tela escolhe sozinha.
create table public.flow_result_steps (
  flow_id uuid primary key references public.flows (id) on delete cascade,
  node_ids text[] not null check (cardinality(node_ids) between 1 and 8),
  updated_at timestamptz not null default now()
);
alter table public.flow_result_steps enable row level security;
revoke all on public.flow_result_steps from public, anon, authenticated;
grant select, insert, update, delete on public.flow_result_steps to authenticated;
create policy flow_result_steps_admin on public.flow_result_steps for all to authenticated
  using ((select private.is_admin())) with check ((select private.is_admin()));

-- p_since: começo do período (nulo: desde o começo). p_goal: bloco da última etapa, para comparar os anúncios.
create or replace function public.flow_results(p_id uuid, p_since timestamptz default null, p_goal text default null)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  v_out jsonb;
begin
  if not (select private.is_admin()) then
    raise exception 'Só administradores.' using errcode = '42501';
  end if;

  with starts as materialized (
    select e.person_id, min(e.created_at) as at
      from public.flow_events e
     where e.flow_id = p_id and e.kind = 'started' and e.person_id is not null and (p_since is null or e.created_at >= p_since)
     group by e.person_id
  ),
  -- Tudo o que aconteceu com quem entrou no período, a partir da entrada.
  ev as materialized (
    select e.person_id, e.node_id, e.kind, e.detail
      from public.flow_events e
      join starts s on s.person_id = e.person_id and e.created_at >= s.at
     where e.flow_id = p_id
  ),
  card as materialized (
    select s.person_id, l.id as lead_id, l.deal_value,
           -- Venda que já existia antes de a pessoa entrar no fluxo não conta.
           coalesce(st.kind = 'won' and l.stage_changed_at >= s.at, false) as won,
           coalesce(nullif(l.source ->> 'adName', ''), nullif(l.source ->> 'campaignName', '')) as ad
      from starts s
      join public.flow_people p on p.id = s.person_id
      left join public.leads l on l.id = private.flow_lead_of(p)
      left join public.pipeline_stages st on st.id = l.stage_id
  ),
  -- Resposta de gente: enviada pelo CRM ou pelo celular. O robô entra no registro como sync/api.
  hand as materialized (
    select e.person_id, e.created_at as at, p.name, p.username, p.phone, p.account_id, p.conversation_id,
           private.flow_lead_of(p) as lead_id,
           (select min(m.occurred_at) from public.message_ledger m
             where m.account_id = p.account_id and m.conversation_id = p.conversation_id and m.direction = 'outgoing'
               and (m.source = 'crm' or m.sent_via is distinct from 'api') and m.occurred_at > e.created_at) as answered_at
      from public.flow_events e
      join public.flow_people p on p.id = e.person_id
     where e.flow_id = p_id and e.kind = 'handoff'
       and e.created_at >= least(coalesce(p_since, '-infinity'::timestamptz), now() - interval '30 days')
  ),
  -- Quem está esperando agora: ninguém respondeu, o robô não voltou e o card continua aberto.
  waiting as materialized (
    select distinct on (h.person_id) h.*
      from hand h
      left join public.leads l on l.id = h.lead_id
      left join public.pipeline_stages st on st.id = l.stage_id
     where h.answered_at is null and h.at >= now() - interval '30 days' and coalesce(st.kind, 'open') = 'open'
       and not exists (select 1 from public.flow_events x where x.person_id = h.person_id and x.created_at > h.at)
     order by h.person_id, h.at desc
  )
  select jsonb_build_object(
    'nodes', (select coalesce(v.nodes, f.nodes) from public.flows f left join public.flow_versions v on v.flow_id = f.id and v.version = f.live_version where f.id = p_id),
    'edges', (select coalesce(v.edges, f.edges) from public.flows f left join public.flow_versions v on v.flow_id = f.id and v.version = f.live_version where f.id = p_id),
    'steps', (select to_jsonb(r.node_ids) from public.flow_result_steps r where r.flow_id = p_id),
    'entered', (select count(*) from starts),
    'entered_before', case when p_since is null then null else (
      select count(distinct e.person_id) from public.flow_events e
       where e.flow_id = p_id and e.kind = 'started' and e.created_at >= p_since - (now() - p_since) and e.created_at < p_since) end,
    'replied', (select count(distinct ev.person_id) from ev where ev.kind in ('choice', 'reply', 'unknown', 'invalid')),
    'reply_since', (select min(e.created_at) from public.flow_events e where e.flow_id = p_id and e.kind in ('choice', 'reply', 'unknown')),
    'won', (select count(distinct c.lead_id) from card c where c.won),
    'won_value', (select coalesce(sum(d.deal_value), 0) from (select distinct c.lead_id, c.deal_value from card c where c.won) d),
    'won_without_value', (select count(distinct c.lead_id) from card c where c.won and c.deal_value is null),
    'not_sent', (select count(*) from ev where ev.kind in ('failed', 'blocked_window')),
    'people', coalesce((select jsonb_object_agg(x.node_id, x.n) from (
      select ev.node_id, count(distinct ev.person_id) as n from ev where ev.kind = 'node' and ev.node_id is not null group by 1) x), '{}'),
    'timeouts', coalesce((select jsonb_object_agg(x.node_id, x.n) from (
      select ev.node_id, count(distinct ev.person_id) as n from ev where ev.kind = 'timeout' and ev.node_id is not null group by 1) x), '{}'),
    'choices', coalesce((select jsonb_agg(jsonb_build_object('node', x.node_id, 'title', x.detail, 'people', x.n) order by x.n desc, x.detail) from (
      select ev.node_id, ev.detail, count(distinct ev.person_id) as n from ev where ev.kind = 'choice' and ev.detail is not null group by 1, 2) x), '[]'),
    'unknown', coalesce((select jsonb_agg(jsonb_build_object('text', x.text, 'node', x.node_id, 'times', x.n) order by x.n desc, x.last desc) from (
      select max(e.detail) as text, (array_agg(e.node_id order by e.created_at desc))[1] as node_id, count(*) as n, max(e.created_at) as last
        from public.flow_events e
       where e.flow_id = p_id and e.kind = 'unknown' and e.detail is not null and (p_since is null or e.created_at >= p_since)
       group by lower(btrim(e.detail, ' .!?')) order by count(*) desc, max(e.created_at) desc limit 12) x), '[]'),
    'ads', coalesce((select jsonb_agg(jsonb_build_object('name', x.ad, 'entered', x.entered, 'goal', x.goal, 'won', x.won, 'value', x.value)
        order by x.won desc, x.goal desc, x.entered desc) from (
      select c.ad, count(*) as entered,
             count(*) filter (where exists (select 1 from ev where ev.person_id = c.person_id and ev.kind = 'node' and ev.node_id = p_goal)) as goal,
             count(distinct c.lead_id) filter (where c.won) as won,
             (select coalesce(sum(d.deal_value), 0) from (select distinct k.lead_id, k.deal_value from card k where k.won and k.ad is not distinct from c.ad) d) as value
        from card c group by c.ad order by 4 desc, 3 desc, 2 desc limit 10) x), '[]'),
    'team', jsonb_build_object(
      'handoffs', (select count(*) from hand h where p_since is null or h.at >= p_since),
      'answered', (select count(*) from hand h where (p_since is null or h.at >= p_since) and h.answered_at is not null),
      'median_minutes', (select round((percentile_cont(0.5) within group (order by extract(epoch from h.answered_at - h.at)) / 60)::numeric)
        from hand h where (p_since is null or h.at >= p_since) and h.answered_at is not null),
      'waiting', (select count(*) from waiting),
      'waiting_list', coalesce((select jsonb_agg(jsonb_build_object(
          'name', coalesce(nullif(w.name, ''), nullif(w.username, ''), w.phone), 'account_id', w.account_id, 'conversation_id', w.conversation_id, 'since', w.at) order by w.at)
        from (select * from waiting order by at limit 20) w), '[]'))
  ) into v_out;
  return v_out;
end;
$$;

revoke execute on function public.flow_results(uuid, timestamptz, text) from public, anon;
grant execute on function public.flow_results(uuid, timestamptz, text) to authenticated;
