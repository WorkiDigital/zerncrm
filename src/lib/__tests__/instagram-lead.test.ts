import { describe, expect, it } from 'vitest';
import {
  instagramLeadFresh,
  instagramLeadRow,
  instagramName,
  instagramRefresh,
  leadContact,
  leadName,
} from '../instagram-lead';
import type { Conversation } from '../types';

const conv: Conversation = {
  id: 'ig-123',
  accountId: 'acc-ig',
  platform: 'instagram',
  participantId: 'ig-123',
  participantName: 'Maria Teste',
  participantUsername: 'maria.teste',
  participantPicture: 'https://example.com/m.jpg',
  lastMessage: 'Oi, tudo bem?',
  updatedTime: '2026-12-20T15:00:00.000Z',
  status: 'active',
};

describe('instagramName', () => {
  it('usa o nome do perfil', () => {
    expect(instagramName(conv)).toBe('Maria Teste');
  });
  it('cai para o @usuário quando não há nome', () => {
    expect(instagramName({ participantName: undefined, participantUsername: 'maria.teste' })).toBe('@maria.teste');
    expect(instagramName({ participantName: '  ', participantUsername: '@maria.teste' })).toBe('@maria.teste');
  });
  it('devolve nulo sem nome nem usuário', () => {
    expect(instagramName({ participantName: undefined, participantUsername: null })).toBeNull();
  });
});

describe('instagramLeadRow', () => {
  const row = instagramLeadRow(conv, { stageId: 'stage-1', ownerId: null });

  it('cria o lead sem telefone, com @usuário e a conversa do Direct', () => {
    expect(row).toMatchObject({
      account_id: 'acc-ig',
      conversation_id: 'ig-123',
      platform: 'instagram',
      name: 'Maria Teste',
      phone: null,
      username: 'maria.teste',
      stage_id: 'stage-1',
      owner_id: null,
      last_message: 'Oi, tudo bem?',
      last_message_at: '2026-12-20T15:00:00.000Z',
      picture_url: 'https://example.com/m.jpg',
    });
  });
  it('não leva origem de anúncio nem respostas de formulário', () => {
    expect(row.source).toEqual({});
    expect(row.form_answers).toEqual({});
  });
  it('guarda o responsável quando informado e corta mensagem longa', () => {
    const long = instagramLeadRow({ ...conv, lastMessage: 'a'.repeat(900) }, { stageId: 's', ownerId: 'user-1' });
    expect(long.owner_id).toBe('user-1');
    expect((long.last_message as string).length).toBe(500);
  });
});

describe('instagramRefresh', () => {
  it('atualiza mensagem, nome, usuário e foto', () => {
    expect(instagramRefresh(conv)).toEqual({
      last_message: 'Oi, tudo bem?',
      last_message_at: '2026-12-20T15:00:00.000Z',
      name: 'Maria Teste',
      username: 'maria.teste',
      picture_url: 'https://example.com/m.jpg',
    });
  });
  it('não apaga nome nem foto quando a Zernio não manda', () => {
    const r = instagramRefresh({ ...conv, participantName: undefined, participantUsername: null, participantPicture: null });
    expect(r).not.toHaveProperty('name');
    expect(r).not.toHaveProperty('username');
    expect(r).not.toHaveProperty('picture_url');
  });
});

describe('instagramLeadFresh', () => {
  it('está em dia quando hora e foto batem', () => {
    expect(
      instagramLeadFresh({ last_message_at: '2026-12-20T15:00:00.000Z', picture_url: 'https://example.com/m.jpg' }, conv),
    ).toBe(true);
  });
  it('desatualizado quando chegou mensagem nova', () => {
    expect(
      instagramLeadFresh({ last_message_at: '2026-12-20T14:00:00.000Z', picture_url: 'https://example.com/m.jpg' }, conv),
    ).toBe(false);
  });
  it('desatualizado quando a foto mudou', () => {
    expect(instagramLeadFresh({ last_message_at: '2026-12-20T15:00:00.000Z', picture_url: null }, conv)).toBe(false);
  });
});

describe('leadContact e leadName', () => {
  it('mostra o telefone no WhatsApp', () => {
    expect(leadContact({ phone: '5511999998888', username: null, platform: 'whatsapp' })).toContain('99999');
  });
  it('mostra @usuário no Instagram, sem telefone', () => {
    expect(leadContact({ phone: null, username: 'maria.teste', platform: 'instagram' })).toBe('@maria.teste');
    expect(leadContact({ phone: null, username: '@maria.teste', platform: 'instagram' })).toBe('@maria.teste');
  });
  it('fica vazio quando não há contato', () => {
    expect(leadContact({ phone: null, username: null, platform: 'instagram' })).toBe('');
    expect(leadContact({ phone: null, username: 'x', platform: 'whatsapp' })).toBe('');
  });
  it('nome cai para o contato e depois para "Sem nome"', () => {
    expect(leadName({ name: 'Maria', phone: null, username: 'm', platform: 'instagram' })).toBe('Maria');
    expect(leadName({ name: null, phone: null, username: 'm', platform: 'instagram' })).toBe('@m');
    expect(leadName({ name: ' ', phone: null, username: null, platform: 'instagram' })).toBe('Sem nome');
  });
});
