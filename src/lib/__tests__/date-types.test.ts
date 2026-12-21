import { describe, expect, it } from 'vitest';
import { dateFieldLabel, resolveDateType, type DateType } from '../date-types';
import { fromLocalDate, toLocalDate } from '../crm-format';

const types: DateType[] = [
  { id: 'c', name: 'Call', date_only: false, position: 1 },
  { id: 'e', name: 'Evento', date_only: true, position: 3 },
];

describe('resolveDateType', () => {
  it('usa o tipo salvo no lead', () => {
    expect(resolveDateType({ date_type_id: 'e' }, types)?.name).toBe('Evento');
  });
  it('sem tipo salvo (ou tipo que sumiu) vale o primeiro da lista', () => {
    expect(resolveDateType({ date_type_id: null }, types)?.name).toBe('Call');
    expect(resolveDateType({ date_type_id: 'x' }, types)?.name).toBe('Call');
  });
  it('lista vazia não quebra', () => {
    expect(resolveDateType({ date_type_id: null }, [])).toBeUndefined();
  });
});

describe('dateFieldLabel', () => {
  it('muda o título conforme o tipo', () => {
    expect(dateFieldLabel(types[0])).toBe('Data e hora · Call');
    expect(dateFieldLabel(types[1])).toBe('Data · Evento');
    expect(dateFieldLabel(undefined)).toBe('Data e hora');
  });
});

describe('data sem hora', () => {
  it('ida e volta mantém o mesmo dia, sem virar o dia anterior', () => {
    const iso = fromLocalDate('2027-01-16');
    expect(iso).not.toBeNull();
    expect(toLocalDate(iso)).toBe('2027-01-16');
  });
  it('vazio vira nulo', () => {
    expect(fromLocalDate('')).toBeNull();
    expect(toLocalDate(null)).toBe('');
  });
});
