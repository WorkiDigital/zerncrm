-- Live updates: the app listens to changes on these tables (RLS still applies).
do $$
begin
  if not exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    create publication supabase_realtime;
  end if;
end $$;

alter publication supabase_realtime add table public.leads;
alter publication supabase_realtime add table public.lead_events;
alter publication supabase_realtime add table public.lead_notes;
alter publication supabase_realtime add table public.pipeline_stages;
