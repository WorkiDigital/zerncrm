import { describe, expect, it } from 'vitest';
import {
  dueState,
  formatBRL,
  formatDueLabel,
  fromLocalInput,
  parseBRL,
  staleLevel,
  stageAgeLabel,
  daysSince,
  toLocalInput,
} from '../crm-format';

const now = new Date('2026-03-12T10:00:00');

describe('parseBRL', () => {
  it('lê formatos brasileiros e simples', () => {
    expect(parseBRL('1.500,50')).toBe(1500.5);
    expect(parseBRL('R$ 2.000')).toBe(2000);
    expect(parseBRL('1500')).toBe(1500);
    expect(parseBRL('1500.5')).toBe(1500.5);
    expect(parseBRL('997,00')).toBe(997);
  });
  it('vazio é null e lixo é NaN', () => {
    expect(parseBRL('  ')).toBeNull();
    expect(parseBRL('abc')).toBeNaN();
    expect(parseBRL('12,3,4')).toBeNaN();
  });
});

describe('formatBRL', () => {
  it('formata inteiros sem centavos', () => {
    expect(formatBRL(1500).replace(/\s/g, ' ')).toBe('R$ 1.500');
    expect(formatBRL(1500.5).replace(/\s/g, ' ')).toBe('R$ 1.500,50');
    expect(formatBRL(null)).toBe('');
  });
});

describe('tempo na etapa', () => {
  it('conta dias e rotula', () => {
    expect(daysSince('2026-03-09T09:00:00', now)).toBe(3);
    expect(daysSince(null, now)).toBe(0);
    expect(stageAgeLabel(0)).toBe('hoje');
    expect(stageAgeLabel(1)).toBe('1 dia');
    expect(stageAgeLabel(5)).toBe('5 dias');
  });
  it('alerta em 3 e 7 dias', () => {
    expect(staleLevel(2)).toBeNull();
    expect(staleLevel(3)).toBe('amber');
    expect(staleLevel(7)).toBe('red');
  });
});

describe('prazos', () => {
  it('rotula por proximidade', () => {
    expect(formatDueLabel('2026-03-12T14:30:00', now)).toBe('hoje 14:30');
    expect(formatDueLabel('2026-03-13T09:00:00', now)).toBe('amanhã 09:00');
    expect(formatDueLabel('2026-03-11T10:00:00', now)).toBe('ontem 10:00');
    expect(formatDueLabel('2026-04-05T09:00:00', now)).toBe('05/04 09:00');
    expect(formatDueLabel(null, now)).toBe('');
  });
  it('estado do prazo', () => {
    expect(dueState('2026-03-12T09:00:00', now)).toBe('overdue');
    expect(dueState('2026-03-12T18:00:00', now)).toBe('today');
    expect(dueState('2026-03-14T09:00:00', now)).toBe('later');
    expect(dueState(null, now)).toBeNull();
  });
  it('vai e volta do input datetime-local', () => {
    const iso = fromLocalInput('2026-03-12T14:30');
    expect(iso).not.toBeNull();
    expect(toLocalInput(iso)).toBe('2026-03-12T14:30');
    expect(fromLocalInput('')).toBeNull();
  });
});
