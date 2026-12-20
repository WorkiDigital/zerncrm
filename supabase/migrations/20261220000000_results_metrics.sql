-- Resultados: campos de mensagem no lead + função de métricas.

alter table public.leads
  add column if not exists first_inbound_at timestamptz,
  add column if not exists first_reply_at timestamptz,
  add column if not exists engaged_at timestamptz,
  add column if not exists last_direction text check (last_direction in ('incoming', 'outgoing')),
  add column if not exists messages_synced_at timestamptz;

create index if not exists leads_waiting_idx
  on public.leads (last_message_at) where last_direction = 'incoming';

create or replace function public.crm_metrics(
  p_from timestamptz,
  p_to timestamptz,
  p_bucket text default 'day'
)
returns jsonb
language sql
stable
security invoker
set search_path = public
as $$
with
params as (
  select case when p_bucket in ('day', 'week', 'month') then p_bucket else 'day' end as b
),
st as (
  select id, slug, name, position, kind, color from pipeline_stages
),
cohort as (
  select l.*, s.kind as stage_kind, s.position as stage_pos
  from leads l join st s on s.id = l.stage_id
  where l.created_at >= p_from and l.created_at < p_to
),
reach as (
  select c.id,
    greatest(
      case when c.stage_kind <> 'lost' then c.stage_pos else (select min(position) from st) end,
      coalesce((
        select max(s2.position)
        from lead_events e
        join st s2 on s2.id in (e.to_stage_id, e.from_stage_id)
        where e.lead_id = c.id and e.kind = 'stage_change' and s2.kind <> 'lost'
      ), 0)
    ) as maxpos
  from cohort c
),
seg_src as (
  select e.lead_id, e.to_stage_id as stage_id, e.created_at as at
  from lead_events e
  where e.kind = 'stage_change' and e.to_stage_id is not null
  union all
  select l.id,
    coalesce((
      select e.from_stage_id from lead_events e
      where e.lead_id = l.id and e.kind = 'stage_change'
      order by e.created_at limit 1
    ), l.stage_id),
    l.created_at
  from leads l
),
seg as (
  select lead_id, stage_id, at,
    lead(at) over (partition by lead_id order by at) as next_at
  from seg_src
),
seg_d as (
  select sg.stage_id,
    extract(epoch from (coalesce(sg.next_at, now()) - sg.at)) as secs
  from seg sg join st s on s.id = sg.stage_id
  where s.kind = 'open' and sg.at >= p_from and sg.at < p_to
),
won as (
  select l.* from leads l join st s on s.id = l.stage_id
  where s.kind = 'won' and l.stage_changed_at >= p_from and l.stage_changed_at < p_to
),
lost as (
  select l.* from leads l join st s on s.id = l.stage_id
  where s.kind = 'lost' and l.stage_changed_at >= p_from and l.stage_changed_at < p_to
),
buckets as (
  select gs as d
  from params,
    generate_series(
      date_trunc(params.b, p_from at time zone 'America/Sao_Paulo'),
      date_trunc(params.b, (p_to - interval '1 second') at time zone 'America/Sao_Paulo'),
      ('1 ' || params.b)::interval
    ) gs
),
resp as (
  select
    extract(epoch from (first_reply_at - first_inbound_at)) as secs,
    first_inbound_at, first_reply_at, engaged_at
  from cohort
  where first_inbound_at is not null
),
answered as (
  select * from resp where first_reply_at is not null and first_reply_at >= first_inbound_at
)
select jsonb_build_object(
  'kpis', jsonb_build_object(
    'leads', (select count(*) from cohort),
    'open_now', (select count(*) from leads l join st s on s.id = l.stage_id where s.kind = 'open'),
    'won', (select count(*) from won),
    'won_value', (select coalesce(sum(deal_value), 0) from won),
    'won_without_value', (select count(*) from won where deal_value is null),
    'avg_ticket', (select avg(deal_value) from won where deal_value is not null),
    'avg_days_to_close', (select avg(extract(epoch from (stage_changed_at - created_at)) / 86400) from won),
    'lost', (select count(*) from lost),
    'cohort_won', (select count(*) from cohort where stage_kind = 'won'),
    'cohort_lost', (select count(*) from cohort where stage_kind = 'lost')
  ),
  'by_bucket', (
    select coalesce(jsonb_agg(jsonb_build_object(
      'day', to_char(b.d, 'YYYY-MM-DD'),
      'leads', (select count(*) from cohort c, params
                 where date_trunc(params.b, c.created_at at time zone 'America/Sao_Paulo') = b.d),
      'won', (select count(*) from won w, params
               where date_trunc(params.b, w.stage_changed_at at time zone 'America/Sao_Paulo') = b.d)
    ) order by b.d), '[]'::jsonb)
    from buckets b
  ),
  'by_source', (
    select coalesce(jsonb_agg(t order by t.leads desc), '[]'::jsonb) from (
      select coalesce(nullif(source->>'campaignName', ''), 'Sem rastreio') as campaign,
        count(*) as leads,
        count(*) filter (where stage_kind = 'won') as won,
        count(*) filter (where stage_kind = 'lost') as lost,
        coalesce(sum(deal_value) filter (where stage_kind = 'won'), 0) as won_value
      from cohort group by 1 order by 2 desc limit 15
    ) t
  ),
  'by_owner', (
    select coalesce(jsonb_agg(t order by t.leads desc), '[]'::jsonb) from (
      select coalesce(tm.email, 'Sem responsável') as owner,
        count(*) as leads,
        count(*) filter (where c.stage_kind = 'won') as won,
        count(*) filter (where c.stage_kind = 'lost') as lost,
        coalesce(sum(c.deal_value) filter (where c.stage_kind = 'won'), 0) as won_value
      from cohort c left join team_members tm on tm.user_id = c.owner_id
      group by 1
    ) t
  ),
  'funnel', (
    select coalesce(jsonb_agg(jsonb_build_object(
      'slug', s.slug, 'name', s.name, 'color', s.color, 'kind', s.kind,
      'reached', (select count(*) from reach r where r.maxpos >= s.position)
    ) order by s.position), '[]'::jsonb)
    from st s where s.kind <> 'lost'
  ),
  'stage_time', (
    select coalesce(jsonb_agg(jsonb_build_object(
      'slug', s.slug, 'name', s.name, 'color', s.color,
      'n', x.n, 'avg_secs', x.avg_secs, 'median_secs', x.median_secs
    ) order by s.position), '[]'::jsonb)
    from st s
    left join lateral (
      select count(*) as n, avg(secs) as avg_secs,
        percentile_cont(0.5) within group (order by secs) as median_secs
      from seg_d where seg_d.stage_id = s.id
    ) x on true
    where s.kind = 'open'
  ),
  'loss_reasons', (
    select coalesce(jsonb_agg(t order by t.n desc), '[]'::jsonb) from (
      select coalesce(nullif(closed_reason, ''), 'Sem motivo') as reason, count(*) as n
      from lost group by 1
    ) t
  ),
  'loss_stages', (
    select coalesce(jsonb_agg(t order by t.n desc), '[]'::jsonb) from (
      select s.name as stage, count(*) as n
      from lead_events e
      join st lost_s on lost_s.id = e.to_stage_id and lost_s.kind = 'lost'
      join st s on s.id = e.from_stage_id
      where e.kind = 'stage_change' and e.created_at >= p_from and e.created_at < p_to
      group by 1
    ) t
  ),
  'win_reasons', (
    select coalesce(jsonb_agg(t order by t.n desc), '[]'::jsonb) from (
      select coalesce(nullif(closed_reason, ''), 'Sem motivo') as reason, count(*) as n
      from won group by 1
    ) t
  ),
  'response', jsonb_build_object(
    'leads', (select count(*) from cohort),
    'measured', (select count(*) from cohort where messages_synced_at is not null),
    'with_inbound', (select count(*) from resp),
    'answered', (select count(*) from answered),
    'unanswered', (select count(*) from resp) - (select count(*) from answered),
    'avg_secs', (select avg(secs) from answered),
    'median_secs', (select percentile_cont(0.5) within group (order by secs) from answered),
    'within_5m', (select count(*) from answered where secs <= 300),
    'within_1h', (select count(*) from answered where secs > 300 and secs <= 3600),
    'within_24h', (select count(*) from answered where secs > 3600 and secs <= 86400),
    'over_24h', (select count(*) from answered where secs > 86400),
    'engaged', (select count(*) from answered where engaged_at is not null)
  )
);
$$;

revoke all on function public.crm_metrics(timestamptz, timestamptz, text) from public, anon;
grant execute on function public.crm_metrics(timestamptz, timestamptz, text) to authenticated;
