import { describe, expect, it } from 'vitest';
import {
  activeContactFilterCount,
  contactMatches,
  EMPTY_CONTACT_FILTERS,
  paginate,
  scheduledLabel,
  sortContacts,
  type ContactContext,
  type ContactFilters,
} from '../contacts';
import type { Lead } from '../crm-types';

const tag = (id: string) => ({ id, name: id });
const mk = (id: string, patch: Partial<Lead> = {}): Lead =>
  ({
    id,
    name: id,
    phone: null,
    username: null,
    platform: 'whatsapp',
    stage_id: 's1',
    owner_id: null,
    source: {},
    form_answers: {},
    deal_value: null,
    last_message_at: null,
    created_at: '2026-12-01T10:00:00Z',
    call_at: null,
    ...patch,
  }) as unknown as Lead;

const ctx: ContactContext = {
  tagsByLead: new Map([
    ['a', [tag('t1'), tag('t2')]],
    ['b', [tag('t1')]],
  ]),
  stagePosition: new Map([
    ['s1', 1],
    ['s2', 2],
  ]),
  ownerNames: new Map([
    ['u1', 'Bruna'],
    ['u2', 'Ana'],
  ]),
};
const f = (patch: Partial<ContactFilters>): ContactFilters => ({ ...EMPTY_CONTACT_FILTERS, ...patch });

describe('contactMatches', () => {
  it('sem filtro, todo mundo entra (inclusive etapas fechadas)', () => {
    expect(contactMatches(mk('a', { stage_id: 'perdido' }), EMPTY_CONTACT_FILTERS, ctx)).toBe(true);
  });
  it('busca por nome, @usuário e telefone', () => {
    const l = mk('x', { name: 'Maria Souza', username: 'maria.s', phone: '+5531999990000' });
    expect(contactMatches(l, f({ query: 'souza' }), ctx)).toBe(true);
    expect(contactMatches(l, f({ query: 'maria.s' }), ctx)).toBe(true);
    expect(contactMatches(l, f({ query: '99999' }), ctx)).toBe(true);
    expect(contactMatches(l, f({ query: 'joana' }), ctx)).toBe(false);
  });
  it('etiquetas: OU pega quem tem alguma, E exige todas', () => {
    const a = mk('a');
    const b = mk('b');
    expect(contactMatches(b, f({ tagIds: ['t1', 't2'], tagMode: 'or' }), ctx)).toBe(true);
    expect(contactMatches(b, f({ tagIds: ['t1', 't2'], tagMode: 'and' }), ctx)).toBe(false);
    expect(contactMatches(a, f({ tagIds: ['t1', 't2'], tagMode: 'and' }), ctx)).toBe(true);
  });
  it('responsável, etapa, canal e campanha', () => {
    const l = mk('a', { owner_id: 'u1', stage_id: 's2', platform: 'instagram', source: { campaignName: 'C1' } });
    expect(contactMatches(l, f({ owner: 'u1' }), ctx)).toBe(true);
    expect(contactMatches(l, f({ owner: 'none' }), ctx)).toBe(false);
    expect(contactMatches(mk('z'), f({ owner: 'none' }), ctx)).toBe(true);
    expect(contactMatches(l, f({ stageId: 's2' }), ctx)).toBe(true);
    expect(contactMatches(l, f({ stageId: 's1' }), ctx)).toBe(false);
    expect(contactMatches(l, f({ platform: 'whatsapp' }), ctx)).toBe(false);
    expect(contactMatches(l, f({ campaign: 'C1' }), ctx)).toBe(true);
    expect(contactMatches(mk('z'), f({ campaign: '__none__' }), ctx)).toBe(true);
  });
  it('conta só os filtros ligados', () => {
    expect(activeContactFilterCount(EMPTY_CONTACT_FILTERS)).toBe(0);
    expect(activeContactFilterCount(f({ owner: 'u1', tagIds: ['t1'], stageId: 's1' }))).toBe(3);
  });
});

describe('sortContacts', () => {
  it('por nome, em português e nos dois sentidos', () => {
    const list = [mk('b', { name: 'Édson' }), mk('a', { name: 'Ana' }), mk('c', { name: 'Zeca' })];
    expect(sortContacts(list, { key: 'name', dir: 'asc' }, ctx).map((l) => l.id)).toEqual(['a', 'b', 'c']);
    expect(sortContacts(list, { key: 'name', dir: 'desc' }, ctx).map((l) => l.id)).toEqual(['c', 'b', 'a']);
  });
  it('quem não tem o valor fica sempre no fim, em qualquer sentido', () => {
    const list = [mk('a', { deal_value: null }), mk('b', { deal_value: 100 }), mk('c', { deal_value: 300 })];
    expect(sortContacts(list, { key: 'value', dir: 'desc' }, ctx).map((l) => l.id)).toEqual(['c', 'b', 'a']);
    expect(sortContacts(list, { key: 'value', dir: 'asc' }, ctx).map((l) => l.id)).toEqual(['b', 'c', 'a']);
  });
  it('por última mensagem e por etapa', () => {
    const list = [
      mk('a', { last_message_at: '2026-12-02T00:00:00Z', stage_id: 's2' }),
      mk('b', { last_message_at: '2026-12-05T00:00:00Z', stage_id: 's1' }),
      mk('c', { last_message_at: null, stage_id: 's1' }),
    ];
    expect(sortContacts(list, { key: 'last_message', dir: 'desc' }, ctx).map((l) => l.id)).toEqual(['b', 'a', 'c']);
    expect(sortContacts(list, { key: 'stage', dir: 'desc' }, ctx).map((l) => l.id)[0]).toBe('a');
  });
  it('por responsável, sem responsável no fim, e não altera a lista original', () => {
    const list = [mk('a', { owner_id: 'u1' }), mk('b'), mk('c', { owner_id: 'u2' })];
    const sorted = sortContacts(list, { key: 'owner', dir: 'asc' }, ctx);
    expect(sorted.map((l) => l.id)).toEqual(['c', 'a', 'b']);
    expect(list.map((l) => l.id)).toEqual(['a', 'b', 'c']);
  });
});

describe('paginate', () => {
  const items = Array.from({ length: 60 }, (_, i) => i);
  it('corta a página e conta o total', () => {
    expect(paginate(items, 2, 25)).toMatchObject({ page: 2, pages: 3 });
    expect(paginate(items, 3, 25).items).toHaveLength(10);
  });
  it('página fora do limite volta para o limite', () => {
    expect(paginate(items, 99, 25).page).toBe(3);
    expect(paginate(items, 0, 25).page).toBe(1);
    expect(paginate([], 1, 25)).toEqual({ items: [], page: 1, pages: 1 });
  });
});

describe('scheduledLabel', () => {
  it('vazio sem data; com data usa o nome do tipo (padrão Call)', () => {
    expect(scheduledLabel(mk('a'), undefined)).toBe('');
    const now = new Date('2026-12-21T12:00:00');
    const l = mk('a', { call_at: new Date('2026-12-21T15:00:00').toISOString() });
    expect(scheduledLabel(l, undefined, now)).toBe('Call hoje 15:00');
    expect(scheduledLabel(l, { id: 't', name: 'Evento', date_only: true, position: 3 }, now)).toBe('Evento hoje');
  });
});
