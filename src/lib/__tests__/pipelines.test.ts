import { describe, expect, it } from 'vitest';
import type { Pipeline, PipelineStage } from '../crm-types';
import { defaultPipeline, groupStages, leadsInPipeline, resolvePipelineId, stageRanks, stagesOfPipeline } from '../pipelines';

const pipelines: Pipeline[] = [
  { id: 'b', name: 'Evento', position: 2, is_default: false },
  { id: 'a', name: 'Principal', position: 1, is_default: true },
];
const st = (id: string, pipeline_id: string, position: number): PipelineStage => ({
  id,
  pipeline_id,
  slug: id,
  name: id,
  position,
  color: '#000',
  kind: 'open',
  meta_event: null,
});
const stages = [st('b2', 'b', 2), st('a2', 'a', 2), st('a1', 'a', 1), st('b1', 'b', 1)];

describe('pipelines', () => {
  it('lista só as etapas do pipeline, em ordem', () => {
    expect(stagesOfPipeline(stages, 'a').map((s) => s.id)).toEqual(['a1', 'a2']);
    expect(stagesOfPipeline(stages, null)).toEqual([]);
  });

  it('acha o padrão, ou o primeiro se nenhum estiver marcado', () => {
    expect(defaultPipeline(pipelines)?.id).toBe('a');
    expect(defaultPipeline([{ ...pipelines[0], is_default: false }])?.id).toBe('b');
    expect(defaultPipeline([])).toBeUndefined();
  });

  it('usa o pipeline salvo só se ele ainda existir', () => {
    expect(resolvePipelineId(pipelines, 'b')).toBe('b');
    expect(resolvePipelineId(pipelines, 'apagado')).toBe('a');
    expect(resolvePipelineId(pipelines, null)).toBe('a');
    expect(resolvePipelineId([], 'b')).toBeNull();
  });

  it('agrupa por pipeline na ordem de exibição', () => {
    const groups = groupStages(stages, pipelines);
    expect(groups.map((g) => g.pipeline.id)).toEqual(['a', 'b']);
    expect(groups[1].stages.map((s) => s.id)).toEqual(['b1', 'b2']);
  });

  it('ordena etapas de pipelines diferentes sem misturar', () => {
    const rank = stageRanks(stages, pipelines);
    expect(rank.get('a1')!).toBeLessThan(rank.get('a2')!);
    expect(rank.get('a2')!).toBeLessThan(rank.get('b1')!);
    expect(rank.get('b1')!).toBeLessThan(rank.get('b2')!);
  });

  it('separa os leads pelo pipeline da etapa', () => {
    const leads = [{ id: 1, stage_id: 'a1' }, { id: 2, stage_id: 'b2' }, { id: 3, stage_id: 'sumiu' }];
    expect(leadsInPipeline(leads, stages, 'a').map((l) => l.id)).toEqual([1]);
    expect(leadsInPipeline(leads, stages, 'b').map((l) => l.id)).toEqual([2]);
  });
});
