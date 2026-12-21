import { describe, expect, it } from 'vitest';
import {
  goalStatus,
  monthBounds,
  monthLabel,
  openValueFor,
  realizedFor,
  type GoalProgressData,
} from '../goals';

describe('monthBounds', () => {
  it('pega o mês de calendário do Brasil e conta os dias', () => {
    const b = monthBounds(new Date('2026-12-21T13:00:00Z')); // 10h em Fortaleza
    expect(b.month).toBe('2026-12-01');
    expect(b.from).toBe('2026-12-01T03:00:00.000Z');
    expect(b.to).toBe('2027-01-01T03:00:00.000Z');
    expect(b.daysTotal).toBe(31);
    expect(b.daysElapsed).toBe(21);
    expect(b.daysLeft).toBe(11);
  });
  it('à 1h da manhã de 1º de janeiro no Brasil ainda é dezembro em UTC, mas já é janeiro aqui', () => {
    const b = monthBounds(new Date('2027-01-01T04:00:00Z')); // 01h no Brasil
    expect(b.month).toBe('2027-01-01');
    expect(b.daysElapsed).toBe(1);
  });
  it('à 1h de 30/11 UTC ainda é novembro no Brasil', () => {
    const b = monthBounds(new Date('2026-12-01T01:00:00Z')); // 22h de 30/11 no Brasil
    expect(b.month).toBe('2026-11-01');
    expect(b.daysTotal).toBe(30);
    expect(b.daysLeft).toBe(1);
  });
  it('fevereiro de ano bissexto tem 29 dias', () => {
    expect(monthBounds(new Date('2028-02-10T12:00:00Z')).daysTotal).toBe(29);
  });
});

describe('monthLabel', () => {
  it('escreve o mês por extenso', () => {
    expect(monthLabel('2026-12-01')).toBe('dezembro de 2026');
    expect(monthLabel('2027-03-01')).toBe('março de 2027');
  });
});

const base = { daysElapsed: 10, daysTotal: 30, daysLeft: 21 };

describe('goalStatus', () => {
  it('calcula percentual, falta e projeção no ritmo atual', () => {
    const s = goalStatus({ ...base, target: 30000, realized: 6700 });
    expect(s.percent).toBe(22);
    expect(s.barPercent).toBe(22);
    expect(s.remaining).toBe(23300);
    expect(s.achieved).toBe(false);
    expect(s.projection).toBe(20100);
    expect(s.onTrack).toBe(false);
    expect(s.neededPerDay).toBeCloseTo(1109.52, 2);
  });
  it('meta batida: barra para em 100, falta zero e some o que precisa por dia', () => {
    const s = goalStatus({ ...base, target: 5000, realized: 6000 });
    expect(s.percent).toBe(120);
    expect(s.barPercent).toBe(100);
    expect(s.remaining).toBe(0);
    expect(s.achieved).toBe(true);
    expect(s.neededPerDay).toBeNull();
    expect(s.coverage).toBeNull();
  });
  it('sem nada fechado não há projeção nem se diz que está no ritmo', () => {
    const s = goalStatus({ ...base, target: 10000, realized: 0 });
    expect(s.percent).toBe(0);
    expect(s.projection).toBeNull();
    expect(s.onTrack).toBeNull();
  });
  it('projeção acima da meta marca como no ritmo', () => {
    const s = goalStatus({ ...base, target: 15000, realized: 6000 });
    expect(s.projection).toBe(18000);
    expect(s.onTrack).toBe(true);
  });
  it('cobertura: quanto do que falta já está em negociação', () => {
    const s = goalStatus({ ...base, target: 30000, realized: 10000, open: 10000 });
    expect(s.coverage).toBe(0.5);
    expect(goalStatus({ ...base, target: 30000, realized: 10000, open: 40000 }).coverage).toBe(2);
    expect(goalStatus({ ...base, target: 30000, realized: 10000, open: 0 }).coverage).toBeNull();
    expect(goalStatus({ ...base, target: 30000, realized: 10000 }).coverage).toBeNull();
  });
  it('último dia do mês: precisa fechar tudo hoje', () => {
    const s = goalStatus({ daysElapsed: 31, daysTotal: 31, daysLeft: 1, target: 1000, realized: 400 });
    expect(s.neededPerDay).toBe(600);
  });
});

const data: GoalProgressData = {
  won: 5,
  won_value: 20000,
  open_count: 7,
  open_value: 50000,
  by_owner: [
    { owner_id: 'u1', won: 3, won_value: 12000, open_value: 30000 },
    { owner_id: 'u2', won: 2, won_value: 8000, open_value: 20000 },
  ],
};

describe('realizedFor e openValueFor', () => {
  it('empresa usa o total; pessoa usa a própria linha', () => {
    expect(realizedFor({ kind: 'revenue', owner_id: null }, data)).toBe(20000);
    expect(realizedFor({ kind: 'enrollments', owner_id: null }, data)).toBe(5);
    expect(realizedFor({ kind: 'revenue', owner_id: 'u1' }, data)).toBe(12000);
    expect(realizedFor({ kind: 'enrollments', owner_id: 'u2' }, data)).toBe(2);
  });
  it('pessoa sem nenhuma venda tem realizado zero', () => {
    expect(realizedFor({ kind: 'revenue', owner_id: 'u9' }, data)).toBe(0);
    expect(openValueFor({ owner_id: 'u9' }, data)).toBe(0);
  });
  it('negociação da empresa e da pessoa', () => {
    expect(openValueFor({ owner_id: null }, data)).toBe(50000);
    expect(openValueFor({ owner_id: 'u1' }, data)).toBe(30000);
  });
  it('números que chegam como texto do banco também funcionam', () => {
    const asText = { ...data, won_value: '20000.50' as unknown as number };
    expect(realizedFor({ kind: 'revenue', owner_id: null }, asText)).toBe(20000.5);
  });
});
