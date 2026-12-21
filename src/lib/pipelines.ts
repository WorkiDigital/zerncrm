import type { Pipeline, PipelineStage } from './crm-types';

/** As etapas de um pipeline, na ordem em que aparecem no funil. */
export function stagesOfPipeline(stages: PipelineStage[], pipelineId: string | null): PipelineStage[] {
  if (!pipelineId) return [];
  return stages.filter((s) => s.pipeline_id === pipelineId).sort((a, b) => a.position - b.position);
}

export function defaultPipeline(pipelines: Pipeline[]): Pipeline | undefined {
  return pipelines.find((p) => p.is_default) ?? pipelines[0];
}

/**
 * Qual pipeline mostrar: o que a pessoa escolheu da última vez, se ainda existir;
 * senão o padrão. Nulo só quando ainda não há nenhum pipeline carregado.
 */
export function resolvePipelineId(pipelines: Pipeline[], saved: string | null): string | null {
  if (saved && pipelines.some((p) => p.id === saved)) return saved;
  return defaultPipeline(pipelines)?.id ?? null;
}

/** Pipelines na ordem de exibição, cada um com as suas etapas. */
export function groupStages(
  stages: PipelineStage[],
  pipelines: Pipeline[],
): { pipeline: Pipeline; stages: PipelineStage[] }[] {
  return [...pipelines]
    .sort((a, b) => a.position - b.position)
    .map((pipeline) => ({ pipeline, stages: stagesOfPipeline(stages, pipeline.id) }));
}

/**
 * Posição geral da etapa, para ordenar leads de pipelines diferentes:
 * primeiro pelo pipeline, depois pela etapa dentro dele.
 */
export function stageRanks(stages: PipelineStage[], pipelines: Pipeline[]): Map<string, number> {
  const rank = new Map<string, number>();
  groupStages(stages, pipelines).forEach(({ stages: list }, p) => {
    list.forEach((s, i) => rank.set(s.id, p * 1000 + i));
  });
  return rank;
}

/** Leads cuja etapa é de um dos pipelines pedidos (leads sem etapa conhecida ficam de fora). */
export function leadsInPipeline<T extends { stage_id: string }>(
  leads: T[],
  stages: PipelineStage[],
  pipelineId: string | null,
): T[] {
  const ids = new Set(stagesOfPipeline(stages, pipelineId).map((s) => s.id));
  return leads.filter((l) => ids.has(l.stage_id));
}
