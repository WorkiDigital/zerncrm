-- Configuração do funil: proteções, criação de etapa e reordenação.

alter table public.pipeline_stages
  add constraint pipeline_stages_name_not_blank check (length(btrim(name)) > 0),
  add constraint pipeline_stages_color_hex check (color ~ '^#[0-9a-fA-F]{6}$');

create or replace function public.pipeline_stages_guard()
returns trigger
language plpgsql
set search_path = public
as $$
declare
  kind_label text;
begin
  if tg_op = 'DELETE' then
    if old.slug = 'novo-lead' then
      raise exception 'A etapa "Novo lead" não pode ser excluída.';
    end if;
    if old.kind in ('won', 'lost')
       and not exists (select 1 from pipeline_stages where kind = old.kind and id <> old.id) then
      kind_label := case old.kind when 'won' then 'ganho' else 'perdido' end;
      raise exception 'É preciso manter pelo menos uma etapa do tipo %.', kind_label;
    end if;
    return old;
  end if;

  if new.slug <> old.slug then
    raise exception 'O identificador da etapa não pode mudar.';
  end if;
  if old.slug = 'novo-lead' and new.kind <> 'open' then
    raise exception 'A etapa "Novo lead" precisa ser do tipo em andamento.';
  end if;
  if old.kind <> new.kind and old.kind in ('won', 'lost')
     and not exists (select 1 from pipeline_stages where kind = old.kind and id <> old.id) then
    kind_label := case old.kind when 'won' then 'ganho' else 'perdido' end;
    raise exception 'É preciso manter pelo menos uma etapa do tipo %.', kind_label;
  end if;
  return new;
end;
$$;

create trigger pipeline_stages_guard_trg
  before update or delete on public.pipeline_stages
  for each row execute function public.pipeline_stages_guard();

-- Cria uma etapa: em andamento entra antes das etapas de ganho/perda; as demais vão para o fim.
create or replace function public.create_stage(p_name text, p_color text, p_kind text)
returns public.pipeline_stages
language plpgsql
security invoker
set search_path = public
as $$
declare
  base text;
  candidate text;
  pos integer;
  created public.pipeline_stages;
begin
  if p_kind not in ('open', 'won', 'lost') then
    raise exception 'Tipo de etapa inválido.';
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
    select min(position) into pos from pipeline_stages where kind <> 'open';
    if pos is null then
      select coalesce(max(position), 0) + 1 into pos from pipeline_stages;
    else
      update pipeline_stages set position = position + 1 where position >= pos;
    end if;
  else
    select coalesce(max(position), 0) + 1 into pos from pipeline_stages;
  end if;

  insert into pipeline_stages (slug, name, position, color, kind)
  values (candidate, btrim(p_name), pos, p_color, p_kind)
  returning * into created;
  return created;
end;
$$;

-- Define a ordem das etapas: o primeiro id da lista vira a posição 1.
create or replace function public.reorder_stages(p_ids uuid[])
returns void
language sql
security invoker
set search_path = public
as $$
  update pipeline_stages s
  set position = o.ord
  from unnest(p_ids) with ordinality as o(id, ord)
  where s.id = o.id;
$$;

revoke all on function public.create_stage(text, text, text) from public, anon;
revoke all on function public.reorder_stages(uuid[]) from public, anon;
grant execute on function public.create_stage(text, text, text) to authenticated;
grant execute on function public.reorder_stages(uuid[]) to authenticated;
