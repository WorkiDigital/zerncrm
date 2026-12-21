'use client';

import { useCallback, useEffect, useState } from 'react';
import type { Pipeline } from '@/lib/crm-types';
import { resolvePipelineId } from '@/lib/pipelines';

const KEY = 'zerncrm.pipeline';

/** O pipeline que a pessoa está olhando. Lembra a escolha neste aparelho; sem escolha, o padrão. */
export function useSelectedPipeline(pipelines: Pipeline[]) {
  const [saved, setSaved] = useState<string | null>(null);
  useEffect(() => {
    try {
      setSaved(localStorage.getItem(KEY));
    } catch {
      /* sem armazenamento: usa o padrão */
    }
  }, []);
  const select = useCallback((id: string) => {
    setSaved(id);
    try {
      localStorage.setItem(KEY, id);
    } catch {
      /* só não lembra da escolha */
    }
  }, []);
  return { pipelineId: resolvePipelineId(pipelines, saved), select };
}
