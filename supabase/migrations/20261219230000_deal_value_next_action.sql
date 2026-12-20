-- Valor do negócio, motivo de ganho/perda, data da call e próxima ação.

alter table public.pipeline_stages
  add column kind text not null default 'open' check (kind in ('open', 'won', 'lost'));
update public.pipeline_stages set kind = 'won' where slug = 'matriculado';
update public.pipeline_stages set kind = 'lost' where slug = 'perdido';

alter table public.leads
  add column deal_value numeric(12, 2) check (deal_value is null or deal_value >= 0),
  add column closed_reason text,
  add column call_at timestamptz,
  add column next_action text,
  add column next_action_at timestamptz;

create index leads_next_action_at_idx on public.leads (next_action_at)
  where next_action_at is not null;
create index leads_call_at_idx on public.leads (call_at) where call_at is not null;

alter table public.lead_events
  add column reason text,
  add column value numeric(12, 2);

create or replace function public.leads_before_update()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  new_kind text;
begin
  new.updated_at := now();

  if new.stage_id is distinct from old.stage_id then
    new.stage_changed_at := now();
    select kind into new_kind from public.pipeline_stages where id = new.stage_id;
    if new_kind = 'open' then
      new.closed_reason := null;
    end if;
    insert into public.lead_events (lead_id, user_id, kind, from_stage_id, to_stage_id, reason, value)
    values (
      new.id,
      (select auth.uid()),
      'stage_change',
      old.stage_id,
      new.stage_id,
      case when new_kind <> 'open' then new.closed_reason end,
      case when new_kind = 'won' then new.deal_value end
    );
  end if;

  if new.next_action is distinct from old.next_action
     or new.next_action_at is distinct from old.next_action_at then
    if new.next_action is not null then
      insert into public.lead_events (lead_id, user_id, kind, reason)
      values (new.id, (select auth.uid()), 'next_action', new.next_action);
    elsif old.next_action is not null then
      insert into public.lead_events (lead_id, user_id, kind, reason)
      values (new.id, (select auth.uid()), 'next_action_done', old.next_action);
    end if;
  end if;

  return new;
end;
$$;

revoke execute on function public.leads_before_update() from public, anon, authenticated;
