import { describe, expect, it } from 'vitest';
import { activeFilterCount, campaignOptions, EMPTY_FILTERS, leadMatches, NO_CAMPAIGN } from '../crm-filters';
import type { Lead } from '../crm-types';

const now = new Date('2026-01-10T12:00:00');
const lead = (over: Partial<Lead> = {}): Lead =>
  ({
    id: 'l1',
    name: 'Ana Souza',
    phone: '+5511999998888',
    stage_id: 'open1',
    owner_id: null,
    source: { campaignName: 'Camp A' },
    form_answers: { Cidade: 'Campinas' },
    last_direction: 'incoming',
    next_action_at: '2026-01-09T10:00:00',
    ...over,
  }) as Lead;
const ctx = (tags: Record<string, { id: string; name: string }[]> = {}) => ({
  tagsByLead: new Map(Object.entries(tags)),
  openStageIds: new Set(['open1']),
  now,
});

describe('leadMatches', () => {
  it('matches everything with empty filters', () => {
    expect(leadMatches(lead(), EMPTY_FILTERS, ctx())).toBe(true);
  });

  it('searches name, phone digits, answers, campaign and tag names', () => {
    const c = ctx({ l1: [{ id: 't1', name: 'Quente' }] });
    for (const query of ['ana', '99999', 'campinas', 'camp a', 'quente']) {
      expect(leadMatches(lead(), { ...EMPTY_FILTERS, query }, c)).toBe(true);
    }
    expect(leadMatches(lead(), { ...EMPTY_FILTERS, query: 'zzz' }, c)).toBe(false);
  });

  it('filters by owner, including no owner', () => {
    expect(leadMatches(lead({ owner_id: 'u1' }), { ...EMPTY_FILTERS, owner: 'u1' }, ctx())).toBe(true);
    expect(leadMatches(lead({ owner_id: 'u1' }), { ...EMPTY_FILTERS, owner: 'u2' }, ctx())).toBe(false);
    expect(leadMatches(lead(), { ...EMPTY_FILTERS, owner: 'none' }, ctx())).toBe(true);
    expect(leadMatches(lead({ owner_id: 'u1' }), { ...EMPTY_FILTERS, owner: 'none' }, ctx())).toBe(false);
  });

  it('filters by tag and by campaign', () => {
    const c = ctx({ l1: [{ id: 't1', name: 'Quente' }] });
    expect(leadMatches(lead(), { ...EMPTY_FILTERS, tagId: 't1' }, c)).toBe(true);
    expect(leadMatches(lead(), { ...EMPTY_FILTERS, tagId: 't2' }, c)).toBe(false);
    expect(leadMatches(lead(), { ...EMPTY_FILTERS, campaign: 'Camp A' }, c)).toBe(true);
    expect(leadMatches(lead(), { ...EMPTY_FILTERS, campaign: NO_CAMPAIGN }, c)).toBe(false);
    expect(leadMatches(lead({ source: {} }), { ...EMPTY_FILTERS, campaign: NO_CAMPAIGN }, c)).toBe(true);
  });

  it('waiting and overdue only count leads still in progress', () => {
    expect(leadMatches(lead(), { ...EMPTY_FILTERS, waiting: true }, ctx())).toBe(true);
    expect(leadMatches(lead({ last_direction: 'outgoing' }), { ...EMPTY_FILTERS, waiting: true }, ctx())).toBe(false);
    expect(leadMatches(lead({ stage_id: 'won1' }), { ...EMPTY_FILTERS, waiting: true }, ctx())).toBe(false);
    expect(leadMatches(lead(), { ...EMPTY_FILTERS, overdue: true }, ctx())).toBe(true);
    expect(leadMatches(lead({ next_action_at: '2026-01-11T10:00:00' }), { ...EMPTY_FILTERS, overdue: true }, ctx())).toBe(false);
  });
});

describe('helpers', () => {
  it('counts active filters except the search text', () => {
    expect(activeFilterCount({ ...EMPTY_FILTERS, query: 'x' })).toBe(0);
    expect(activeFilterCount({ ...EMPTY_FILTERS, owner: 'u1', waiting: true, tagId: 't' })).toBe(3);
  });

  it('lists distinct campaigns alphabetically', () => {
    const list = campaignOptions([lead(), lead({ id: 'l2', source: { campaignName: 'Alfa' } }), lead({ id: 'l3', source: {} })]);
    expect(list).toEqual(['Alfa', 'Camp A']);
  });
});
