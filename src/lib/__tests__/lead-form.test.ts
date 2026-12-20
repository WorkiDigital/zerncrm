import { describe, expect, it } from 'vitest';
import { parseLeadForm, pickFormHighlights } from '../lead-form';

const SAMPLE = [
  'Olá! Preenchi seu formulário e gostaria de saber mais sobre sua empresa.',
  '',
  'Email: ana@example.com',
  'Full name: Ana Teste',
  'Qual é a sua formação?: Biomédico(a)',
  'Qual é o seu faturamento mensal médio hoje?: De R$ 30 mil a R$ 50 mil/mês',
  'Em qual cidade/UF você atende?: Campinas/SP',
  'Qual é o melhor horário para a equipe te chamar?: Noite',
  'Qual é o seu @ do Instagram profissional?: @ana.teste',
].join('\n');

describe('parseLeadForm', () => {
  it('parses question/answer pairs in order', () => {
    const answers = parseLeadForm(SAMPLE);
    expect(answers).not.toBeNull();
    expect(Object.keys(answers!)[0]).toBe('Email');
    expect(answers!['Qual é a sua formação?']).toBe('Biomédico(a)');
    expect(answers!['Em qual cidade/UF você atende?']).toBe('Campinas/SP');
  });

  it('returns null for regular messages', () => {
    expect(parseLeadForm('Oii')).toBeNull();
    expect(parseLeadForm('')).toBeNull();
    expect(parseLeadForm(undefined)).toBeNull();
  });

  it('returns null when the marker is present but there are no answers', () => {
    expect(parseLeadForm('Olá! Preenchi seu formulário.')).toBeNull();
  });
});

describe('pickFormHighlights', () => {
  it('maps questions to highlight fields', () => {
    const h = pickFormHighlights(parseLeadForm(SAMPLE));
    expect(h.formation).toBe('Biomédico(a)');
    expect(h.revenue).toBe('De R$ 30 mil a R$ 50 mil/mês');
    expect(h.city).toBe('Campinas/SP');
    expect(h.callTime).toBe('Noite');
    expect(h.instagram).toBe('@ana.teste');
  });

  it('handles missing answers', () => {
    expect(pickFormHighlights(null)).toEqual({});
  });
});
