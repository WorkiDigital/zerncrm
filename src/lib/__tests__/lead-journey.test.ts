import { describe, expect, it } from 'vitest';
import type { Lead, LeadEvent, PipelineStage } from '../crm-types';
import { buildJourney } from '../lead-journey';

const stages: PipelineStage[] = [
  { id: 'a', pipeline_id: 'p', slug: 'novo-lead', name: 'Novo lead', position: 1, color: '#000', kind: 'open', meta_event: null },
  { id: 'b', pipeline_id: 'p', slug: 'call', name: 'Call agendada', position: 2, color: '#000', kind: 'open', meta_event: null },
  { id: 'w', pipeline_id: 'p', slug: 'matriculado', name: 'Matriculado', position: 4, color: '#000', kind: 'won', meta_event: null },
];

const lead = {
  id: 'l1',
  stage_id: 'w',
  created_at: '2026-01-01T10:00:00Z',
  stage_changed_at: '2026-01-03T10:00:00Z',
  source: { campaignName: 'Camp A' },
  first_inbound_at: '2026-01-01T10:00:00Z',
  first_reply_at: '2026-01-01T10:03:00Z',
  engaged_at: '2026-01-01T11:00:00Z',
  last_direction: 'outgoing',
  call_at: null,
} as unknown as Lead;

const ev = (id: string, at: string, from: string, to: string, extra = {}): LeadEvent => ({
  id,
  lead_id: 'l1',
  user_id: null,
  kind: 'stage_change',
  from_stage_id: from,
  to_stage_id: to,
  reason: null,
  value: null,
  created_at: at,
  ...extra,
});

describe('buildJourney', () => {
  it('orders the story and measures time in each stage', () => {
    const items = buildJourney(
      lead,
      [ev('e1', '2026-01-02T10:00:00Z', 'a', 'b'), ev('e2', '2026-01-03T10:00:00Z', 'b', 'w', { reason: 'Preço', value: 1500 })],
      stages,
      () => 'Ana',
    );
    expect(items.map((i) => i.id)).toEqual(['created', 'first-in', 'first-reply', 'engaged', 'e1', 'e2']);
    expect(items[2].detail).toBe('Respondemos em 3 min');
    expect(items[2].tone).toBe('good');
    expect(items[4].detail).toContain('Ficou 1,0 dias em Novo lead');
    expect(items[5].tone).toBe('good');
    expect(items[5].detail).toContain('Motivo: Preço');
  });

  it('adds the current open stage and flags a waiting lead', () => {
    const open = { ...lead, stage_id: 'b', last_direction: 'incoming' } as Lead;
    const items = buildJourney(open, [], stages, () => '', new Date('2026-01-03T10:00:00Z'));
    const now = items.at(-1)!;
    expect(now.id).toBe('now');
    expect(now.tone).toBe('warn');
    expect(now.detail).toContain('aguardando resposta');
  });
});
