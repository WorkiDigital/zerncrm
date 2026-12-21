-- Vários pipelines: cada um com as suas etapas. O lead continua ligado só a uma etapa (leads.stage_id);
-- o pipeline dele é o da etapa onde está. Mover o lead para outro pipeline = mover para uma etapa de lá.

create table public.pipelines (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(btrim(name)) between 1 and 40),
  position integer not null default 0,
  -- O padrão recebe os leads novos (a etapa "novo-lead" fica nele). Só existe um e não pode ser excluído.
  is_default boolean not null default false,
  created_at timestamptz not null default now()
);
create unique index pipelines_name_ci_idx on public.pipelines (lower(btrim(name)));
create unique index pipelines_one_default_idx on public.pipelines (is_default) where is_default;

alter table public.pipelines enable row level security;
create policy pipelines_select on public.pipelines for select to authenticated
  using ((select private.is_approved()));
create policy pipelines_admin_write on public.pipelines for all to authenticated
  using ((select private.is_admin())) with check ((select private.is_admin()));

-- O pipeline que já existe vira o padrão, com todas as etapas de hoje.
insert into public.pipelines (name, position, is_default) values ('Pipeline principal', 1, true);

alter table public.pipeline_stages add column pipeline_id uuid references public.pipelines (id) on delete cascade;
update public.pipeline_stages set pipeline_id = (select id from public.pipelines where is_default);
alter table public.pipeline_stages alter column pipeline_id set not null;
create index pipeline_stages_pipeline_idx on public.pipeline_stages (pipeline_id);

-- O padrão não se exclui nem deixa de ser o padrão.
create or replace function public.pipelines_guard()
returns trigger
language plpgsql
set search_path to 'public'
as $$
begin
  if tg_op = 'DELETE' then
    if old.is_default then
      raise exception 'O pipeline padrão não pode ser excluído.';
    end if;
    return old;
  end if;
  if new.is_default is distinct from old.is_default then
    raise exception 'O pipeline padrão não pode mudar.';
  end if;
  return new;
end;
$$;
create trigger pipelines_guard_trg before update or delete on public.pipelines
  for each row execute function public.pipelines_guard();

-- Mesmas regras de antes, agora dentro de cada pipeline: sempre uma etapa de ganho e uma de perdido.
create or replace function public.pipeline_stages_guard()
returns trigger
language plpgsql
set search_path to 'public'
as $$
declare
  kind_label text;
begin
  if tg_op = 'DELETE' then
    -- Excluir o pipeline leva as etapas junto: nesse caso não há o que proteger.
    if not exists (select 1 from pipelines where id = old.pipeline_id) then
      return old;
    end if;
    if old.slug = 'novo-lead' then
      raise exception 'A etapa "Novo lead" não pode ser excluída.';
    end if;
    if old.kind in ('open', 'won', 'lost')
       and not exists (
         select 1 from pipeline_stages
          where pipeline_id = old.pipeline_id and kind = old.kind and id <> old.id) then
      kind_label := case old.kind when 'won' then 'ganho' when 'lost' then 'perdido' else 'em andamento' end;
      raise exception 'É preciso manter pelo menos uma etapa do tipo % em cada pipeline.', kind_label;
    end if;
    return old;
  end if;

  if new.slug <> old.slug then
    raise exception 'O identificador da etapa não pode mudar.';
  end if;
  if new.pipeline_id <> old.pipeline_id then
    raise exception 'A etapa não pode mudar de pipeline.';
  end if;
  if old.slug = 'novo-lead' and new.kind <> 'open' then
    raise exception 'A etapa "Novo lead" precisa ser do tipo em andamento.';
  end if;
  if old.kind <> new.kind and old.kind in ('won', 'lost')
     and not exists (
       select 1 from pipeline_stages
        where pipeline_id = old.pipeline_id and kind = old.kind and id <> old.id) then
    kind_label := case old.kind when 'won' then 'ganho' else 'perdido' end;
    raise exception 'É preciso manter pelo menos uma etapa do tipo % em cada pipeline.', kind_label;
  end if;
  return new;
end;
$$;

-- Criar etapa agora diz em que pipeline (sem dizer, vai para o padrão).
drop function public.create_stage(text, text, text);
create or replace function public.create_stage(p_name text, p_color text, p_kind text, p_pipeline uuid default null)
returns public.pipeline_stages
language plpgsql
set search_path to 'public'
as $$
declare
  base text;
  candidate text;
  pos integer;
  pid uuid := coalesce(p_pipeline, (select id from pipelines where is_default));
  created public.pipeline_stages;
begin
  if p_kind not in ('open', 'won', 'lost') then
    raise exception 'Tipo de etapa inválido.';
  end if;
  if not exists (select 1 from pipelines where id = pid) then
    raise exception 'Pipeline não encontrado.';
  end if;
  base := regexp_replace(
    translate(lower(btrim(p_name)), 'áàâãäéèêëíìîïóòôõöúùûüç', 'aaaaaeeeeiiiiooooouuuuc'),
    '[^a-z0-9]+', '-', 'g');
  base := btrim(base, '-');
  if base = '' then base := 'etapa'; end if;
  candidate := base;
  while exists (select 1 from pipeline_stages where slug = candidate) loop
    candidate := base || '-' || substr(md5(random()::text), 1, 4);
  end loop;

  if p_kind = 'open' then
    select min(position) into pos from pipeline_stages where pipeline_id = pid and kind <> 'open';
    if pos is null then
      select coalesce(max(position), 0) + 1 into pos from pipeline_stages where pipeline_id = pid;
    else
      update pipeline_stages set position = position + 1 where pipeline_id = pid and position >= pos;
    end if;
  else
    select coalesce(max(position), 0) + 1 into pos from pipeline_stages where pipeline_id = pid;
  end if;

  insert into pipeline_stages (slug, name, position, color, kind, pipeline_id)
  values (candidate, btrim(p_name), pos, p_color, p_kind, pid)
  returning * into created;
  return created;
end;
$$;

-- Novo pipeline já nasce com as três etapas mínimas (começo, ganho e perdido), para você renomear e completar.
create or replace function public.create_pipeline(p_name text)
returns public.pipelines
language plpgsql
set search_path to 'public'
as $$
declare
  created public.pipelines;
begin
  insert into pipelines (name, position)
  values (btrim(p_name), (select coalesce(max(position), 0) + 1 from pipelines))
  returning * into created;
  perform create_stage('Novo lead', '#64748b', 'open', created.id);
  perform create_stage('Ganho', '#16a34a', 'won', created.id);
  perform create_stage('Perdido', '#dc2626', 'lost', created.id);
  return created;
end;
$$;

revoke execute on function public.create_pipeline(text) from public, anon;
revoke execute on function public.create_stage(text, text, text, uuid) from public, anon;
grant execute on function public.create_pipeline(text) to authenticated;
grant execute on function public.create_stage(text, text, text, uuid) to authenticated;

-- A lista de pipelines também atualiza ao vivo.
alter publication supabase_realtime add table public.pipelines;
