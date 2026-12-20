import { describe, expect, it } from 'vitest';
import {
  buildEventId,
  buildSendBody,
  coverage,
  effectiveEventTime,
  isTransientStatus,
  matchFormLeads,
  parseSendResponse,
  phoneKey,
  planEnqueue,
  withinWindow,
  type MetaSettings,
  type QueueLead,
} from '../meta-capi';

const NOW = new Date('2026-12-20T12:00:00Z');
const hoursAgo = (h: number) => new Date(NOW.getTime() - h * 3_600_000).toISOString();

const SETTINGS: MetaSettings = {
  enabled: true,
  test_code: null,
  profile_id: 'p1',
  account_id: 'a1',
  destination_id: 'd1',
  lead_event_source: 'Zerncrm',
  currency: 'BRL',
};

describe('phoneKey', () => {
  it('iguala os formatos que a Meta e o WhatsApp usam', () => {
    const expected = '1297400908';
    expect(phoneKey('+5512997400908')).toBe(expected);
    expect(phoneKey('12997400908')).toBe(expected);
    expect(phoneKey('(12) 99740-0908')).toBe(expected);
    // Conversa sem o 9 extra.
    expect(phoneKey('551297400908')).toBe(expected);
  });
  it('rejeita o que não dá para comparar', () => {
    expect(phoneKey(null)).toBeNull();
    expect(phoneKey('')).toBeNull();
    expect(phoneKey('997400908')).toBeNull();
    expect(phoneKey('abc')).toBeNull();
  });
  it('não confunde o DDD 55 com o código do país', () => {
    expect(phoneKey('55991234567')).toBe('5591234567');
    expect(phoneKey('5555991234567')).toBe('5591234567');
  });
});

describe('matchFormLeads', () => {
  const form = (leadgenId: string, phone: string | null, createdTime: string) => ({ leadgenId, phone, createdTime });
  it('liga pelo telefone o formulário enviado antes da conversa', () => {
    const r = matchFormLeads(
      [{ id: 'L1', phone: '551297400908', created_at: hoursAgo(1) }],
      [form('123456789012345', '+5512997400908', hoursAgo(2))],
    );
    expect(r).toEqual([{ leadId: 'L1', metaLeadId: '123456789012345', metaLeadCreatedAt: hoursAgo(2) }]);
  });
  it('escolhe o formulário mais recente antes da conversa e ignora o que veio depois', () => {
    const r = matchFormLeads(
      [{ id: 'L1', phone: '12997400908', created_at: hoursAgo(5) }],
      [
        form('111111111111111', '12997400908', hoursAgo(30)),
        form('222222222222222', '12997400908', hoursAgo(6)),
        form('333333333333333', '12997400908', hoursAgo(1)),
      ],
    );
    expect(r[0]?.metaLeadId).toBe('222222222222222');
  });
  it('não usa o mesmo Lead ID para dois leads', () => {
    const r = matchFormLeads(
      [
        { id: 'L1', phone: '12997400908', created_at: hoursAgo(10) },
        { id: 'L2', phone: '12997400908', created_at: hoursAgo(2) },
      ],
      [form('111111111111111', '12997400908', hoursAgo(11))],
    );
    expect(r).toHaveLength(1);
    expect(r[0]?.leadId).toBe('L1');
  });
  it('ignora Lead ID inválido e telefone que não bate', () => {
    expect(
      matchFormLeads(
        [{ id: 'L1', phone: '12997400908', created_at: hoursAgo(1) }],
        [form('123', '12997400908', hoursAgo(2)), form('123456789012345', '11999999999', hoursAgo(2))],
      ),
    ).toEqual([]);
  });
});

describe('janela de 7 dias', () => {
  it('aceita até 7 dias menos a folga e recusa o que já venceu', () => {
    expect(withinWindow(hoursAgo(24), NOW)).toBe(true);
    expect(withinWindow(hoursAgo(166), NOW)).toBe(true);
    expect(withinWindow(hoursAgo(167.5), NOW)).toBe(false);
    expect(withinWindow('lixo', NOW)).toBe(false);
  });
  it('o horário enviado vem depois da criação do lead e nunca do futuro', () => {
    expect(effectiveEventTime(hoursAgo(3), hoursAgo(2), NOW).toISOString()).toBe(
      new Date(Date.parse(hoursAgo(2)) + 1000).toISOString(),
    );
    expect(effectiveEventTime('2027-01-01T00:00:00Z', null, NOW)).toEqual(NOW);
    expect(effectiveEventTime(hoursAgo(3), null, NOW).toISOString()).toBe(hoursAgo(3));
  });
});

describe('planEnqueue', () => {
  const stages = new Map<string, 'QualifiedLead' | 'Purchase'>([
    ['s-agenda', 'QualifiedLead'],
    ['s-compra', 'Purchase'],
  ]);
  const lead = (patch: Partial<QueueLead> = {}): QueueLead => ({
    id: 'L1',
    stage_id: 's-agenda',
    stage_changed_at: hoursAgo(4),
    deal_value: null,
    meta_lead_id: '123456789012345',
    ...patch,
  });

  it('cria o evento da etapa atual', () => {
    const r = planEnqueue([lead()], stages, [], new Set(), false, NOW);
    expect(r).toHaveLength(1);
    expect(r[0]).toMatchObject({
      lead_id: 'L1',
      event_name: 'QualifiedLead',
      event_id: buildEventId('L1', 'QualifiedLead'),
      event_time: hoursAgo(4),
      value: null,
      is_test: false,
    });
  });
  it('pega o lead que só passou pela etapa, usando a primeira vez', () => {
    const moves = [
      { lead_id: 'L1', to_stage_id: 's-agenda', created_at: hoursAgo(20) },
      { lead_id: 'L1', to_stage_id: 's-agenda', created_at: hoursAgo(10) },
    ];
    const r = planEnqueue([lead({ stage_id: 's-novo' })], stages, moves, new Set(), false, NOW);
    expect(r).toHaveLength(1);
    expect(r[0]?.event_time).toBe(hoursAgo(20));
  });
  it('não repete o que já está na fila nem usa lead sem Lead ID', () => {
    expect(planEnqueue([lead()], stages, [], new Set(['L1|QualifiedLead']), false, NOW)).toEqual([]);
    expect(planEnqueue([lead({ meta_lead_id: null })], stages, [], new Set(), false, NOW)).toEqual([]);
  });
  it('compra leva o valor e traz a qualificação antes quando faltava', () => {
    const r = planEnqueue(
      [lead({ stage_id: 's-compra', deal_value: 6700, stage_changed_at: hoursAgo(2) })],
      stages,
      [],
      new Set(),
      false,
      NOW,
    );
    const names = r.map((e) => e.event_name).sort();
    expect(names).toEqual(['Purchase', 'QualifiedLead']);
    const q = r.find((e) => e.event_name === 'QualifiedLead')!;
    const p = r.find((e) => e.event_name === 'Purchase')!;
    expect(p.value).toBe(6700);
    expect(Date.parse(q.event_time)).toBeLessThan(Date.parse(p.event_time));
  });
  it('não inventa qualificação quando nenhuma etapa está ligada a ela', () => {
    const only = new Map<string, 'QualifiedLead' | 'Purchase'>([['s-compra', 'Purchase']]);
    const r = planEnqueue([lead({ stage_id: 's-compra' })], only, [], new Set(), false, NOW);
    expect(r.map((e) => e.event_name)).toEqual(['Purchase']);
  });
  it('deixa de fora o que passou da janela', () => {
    expect(planEnqueue([lead({ stage_changed_at: hoursAgo(200) })], stages, [], new Set(), false, NOW)).toEqual([]);
  });
  it('marca o teste e ignora valor negativo', () => {
    const r = planEnqueue([lead({ stage_id: 's-compra', deal_value: -5 })], stages, [], new Set(), true, NOW);
    expect(r.every((e) => e.is_test)).toBe(true);
    expect(r.find((e) => e.event_name === 'Purchase')?.value).toBeNull();
  });
});

describe('buildSendBody', () => {
  const ev = (patch = {}) => ({
    event_name: 'Purchase' as const,
    event_id: 'zerncrm:L1:Purchase',
    event_time: hoursAgo(2),
    value: 6700,
    meta_lead_id: '123456789012345',
    lead_created_at: hoursAgo(5),
    ...patch,
  });
  it('monta o evento com Lead ID, origem do CRM e valor', () => {
    const body = buildSendBody(SETTINGS, [ev()], NOW);
    expect(body.profileId).toBe('p1');
    expect(body.destinations).toEqual([{ accountId: 'a1', destinationId: 'd1' }]);
    expect(body).not.toHaveProperty('testCode');
    expect(body.events[0]).toMatchObject({
      eventName: 'Purchase',
      eventId: 'zerncrm:L1:Purchase',
      actionSource: 'system_generated',
      value: 6700,
      currency: 'BRL',
      user: { leadId: '123456789012345' },
      platformData: { event_source: 'crm', lead_event_source: 'Zerncrm' },
    });
    expect(body.events[0]?.eventTime).toBe(Math.floor(Date.parse(hoursAgo(2)) / 1000));
  });
  it('em teste leva o código e a qualificação não leva valor', () => {
    const body = buildSendBody({ ...SETTINGS, test_code: 'TEST123' }, [ev({ event_name: 'QualifiedLead' })], NOW);
    expect(body.testCode).toBe('TEST123');
    expect(body.events[0]).not.toHaveProperty('value');
  });
  it('não leva nome, e-mail nem telefone', () => {
    const user = buildSendBody(SETTINGS, [ev()], NOW).events[0]?.user;
    expect(Object.keys(user ?? {})).toEqual(['leadId']);
  });
});

describe('parseSendResponse', () => {
  const ids = ['e1', 'e2', 'e3'];
  it('tudo enviado', () => {
    const r = parseSendResponse({ destinations: [{ eventsSent: 3, eventsFailed: 0 }] }, ids);
    expect(r).toEqual({ sent: ids, failed: [], retry: [] });
  });
  it('separa falha definitiva, passageira e enviado', () => {
    const r = parseSendResponse(
      {
        destinations: [
          {
            eventsSent: 1,
            failures: [
              { eventId: 'e1', message: 'Lead ID inválido', transient: false },
              { eventId: 'e2', message: 'Tente de novo', transient: true },
            ],
          },
        ],
      },
      ids,
    );
    expect(r.sent).toEqual(['e3']);
    expect(r.failed).toEqual([{ eventId: 'e1', message: 'Lead ID inválido' }]);
    expect(r.retry).toEqual([{ eventId: 'e2', message: 'Tente de novo' }]);
  });
  it('erro do destino derruba o lote: definitivo ou para repetir', () => {
    expect(parseSendResponse({ destinations: [{ error: 'Sem permissão' }] }, ['e1']).failed).toHaveLength(1);
    expect(parseSendResponse({ destinations: [{ error: 'Limite', retrying: true }] }, ['e1']).retry).toHaveLength(1);
  });
  it('evento ignorado (modo teste) conta como falha', () => {
    const r = parseSendResponse(
      { destinations: [{ eventsSent: 0, skipped: [{ eventId: 'e1', code: 'TEST_MODE_UNSUPPORTED', message: 'Sem teste' }] }] },
      ['e1'],
    );
    expect(r.failed[0]?.message).toBe('Sem teste');
  });
  it('sem destino, ou sem nenhum enviado, não conta como enviado', () => {
    expect(parseSendResponse({}, ['e1']).failed).toHaveLength(1);
    expect(parseSendResponse({ destinations: [{ eventsSent: 0 }] }, ['e1']).sent).toEqual([]);
    expect(parseSendResponse({ queuedDestinations: [{}] }, ['e1']).retry).toHaveLength(1);
  });
  it('ignora ids que não são deste lote', () => {
    const r = parseSendResponse({ destinations: [{ eventsSent: 1, failures: [{ eventId: 'outro', message: 'x' }] }] }, ['e1']);
    expect(r.sent).toEqual(['e1']);
    expect(r.failed).toEqual([]);
  });
});

describe('status e cobertura', () => {
  it('só 5xx, 429 e 408 repetem sozinhos', () => {
    expect([500, 503, 429, 408].every(isTransientStatus)).toBe(true);
    expect([400, 401, 403, 404, 422].some(isTransientStatus)).toBe(false);
  });
  it('cobertura mínima de 60%', () => {
    expect(coverage(0, 0)).toEqual({ pct: null, level: 'none' });
    expect(coverage(10, 5)).toEqual({ pct: 50, level: 'low' });
    expect(coverage(10, 6)).toEqual({ pct: 60, level: 'ok' });
    expect(coverage(3, 9).pct).toBe(100);
  });
});
