import { describe, expect, it } from 'vitest';
import { automationHasAction, automationSummary, leadOrigin } from '../automations';

const lead = (platform: string, conversation_id: string | null, source: Record<string, string> | null) => ({
  platform,
  conversation_id,
  source,
});

describe('leadOrigin (espelha private.lead_origin do banco)', () => {
  it('Instagram vence tudo', () => {
    expect(leadOrigin(lead('instagram', 'c1', { adId: '1' }))).toBe('instagram');
  });
  it('card de formulário: pelo formId ou pela conversa provisória', () => {
    expect(leadOrigin(lead('whatsapp', 'form:123', null))).toBe('form');
    expect(leadOrigin(lead('whatsapp', 'c1', { formId: 'f1' }))).toBe('form');
  });
  it('WhatsApp de anúncio: campanha, anúncio ou link de origem', () => {
    expect(leadOrigin(lead('whatsapp', 'c1', { campaignName: 'X' }))).toBe('whatsapp_ad');
    expect(leadOrigin(lead('whatsapp', 'c1', { adId: '9' }))).toBe('whatsapp_ad');
    expect(leadOrigin(lead('whatsapp', 'c1', { sourceUrl: 'https://fb.me/x' }))).toBe('whatsapp_ad');
  });
  it('WhatsApp sem nada disso é orgânico, inclusive com campos vazios', () => {
    expect(leadOrigin(lead('whatsapp', 'c1', null))).toBe('whatsapp_organic');
    expect(leadOrigin(lead('whatsapp', 'c1', { campaignName: '' }))).toBe('whatsapp_organic');
  });
});

describe('automationHasAction', () => {
  it('precisa de etiqueta ou de responsável', () => {
    expect(automationHasAction({ tag_ids: [], owner_id: null })).toBe(false);
    expect(automationHasAction({ tag_ids: ['t'], owner_id: null })).toBe(true);
    expect(automationHasAction({ tag_ids: [], owner_id: 'u' })).toBe(true);
  });
});

describe('automationSummary', () => {
  const lookup = {
    tagName: (id: string) => ({ t1: 'Quente', t2: 'Turma SP' })[id] ?? null,
    ownerName: (id: string) => ({ u1: 'Ana' })[id] ?? null,
    formName: (id: string) => ({ f1: 'Treinamento jan' })[id] ?? null,
  };
  it('junta origem, etiquetas e responsável', () => {
    expect(
      automationSummary({ origin: 'instagram', form_id: null, tag_ids: ['t1', 't2'], owner_id: 'u1' }, lookup),
    ).toBe('Instagram (Direct) → etiquetas Quente, Turma SP · responsável Ana');
  });
  it('uma etiqueta no singular, só responsável, só etiqueta', () => {
    expect(automationSummary({ origin: 'whatsapp_ad', form_id: null, tag_ids: ['t1'], owner_id: null }, lookup)).toBe(
      'WhatsApp de anúncio → etiqueta Quente',
    );
    expect(automationSummary({ origin: 'whatsapp_organic', form_id: null, tag_ids: [], owner_id: 'u1' }, lookup)).toBe(
      'WhatsApp sem anúncio → responsável Ana',
    );
  });
  it('formulário específico mostra o nome; etiqueta apagada some; pessoa removida avisa', () => {
    expect(automationSummary({ origin: 'form', form_id: 'f1', tag_ids: ['t1', 'zz'], owner_id: 'uX' }, lookup)).toBe(
      'Formulário da Meta (Treinamento jan) → etiqueta Quente · responsável pessoa removida',
    );
  });
  it('sem ação', () => {
    expect(automationSummary({ origin: 'form', form_id: null, tag_ids: [], owner_id: null }, lookup)).toBe(
      'Formulário da Meta → sem ação',
    );
  });
});

describe('mover para pipeline', () => {
  const lookup = { tagName: () => null, ownerName: () => null, formName: () => null, stageName: () => 'Tráfego · Novo' };

  it('só mover já é uma ação e aparece no resumo', () => {
    expect(automationHasAction({ tag_ids: [], owner_id: null, stage_id: 's1' })).toBe(true);
    expect(
      automationSummary({ origin: 'whatsapp_ad', form_id: null, tag_ids: [], owner_id: null, stage_id: 's1' }, lookup),
    ).toContain('vai para Tráfego · Novo');
  });
});
