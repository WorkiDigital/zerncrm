import { createHmac } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { buildPushPayload, conversationUrl, senderPhone, senderTitle, teamCallPayload, truncate, verifyZernioSignature } from '../push';

const ACC = 'aaaaaaaaaaaaaaaaaaaaaaa1'; // id fictício (24 hex)
const CONV = 'bbbbbbbbbbbbbbbbbbbbbbb2'; // id fictício (24 hex)

const sign = (body: string, secret: string) => createHmac('sha256', secret).update(body).digest('hex');

function incoming(over: Record<string, unknown> = {}) {
  return {
    event: 'message.received',
    message: {
      id: 'm1',
      conversationId: CONV,
      platform: 'whatsapp',
      direction: 'incoming',
      text: 'Oi, quero agendar',
      sender: { id: '5511999990000', name: 'Maria' },
      ...over,
    },
    conversation: { id: CONV, status: 'active' },
    account: { id: ACC, accountId: '123' },
  };
}

describe('verifyZernioSignature', () => {
  const body = '{"event":"message.received"}';
  it('aceita a assinatura certa, com ou sem prefixo', () => {
    const sig = sign(body, 's3cret');
    expect(verifyZernioSignature(body, sig, 's3cret')).toBe(true);
    expect(verifyZernioSignature(body, `sha256=${sig}`, 's3cret')).toBe(true);
    expect(verifyZernioSignature(body, sig.toUpperCase(), 's3cret')).toBe(true);
  });
  it('recusa segredo errado, corpo alterado, cabeçalho vazio ou malformado', () => {
    const sig = sign(body, 's3cret');
    expect(verifyZernioSignature(body, sig, 'outro')).toBe(false);
    expect(verifyZernioSignature(`${body} `, sig, 's3cret')).toBe(false);
    expect(verifyZernioSignature(body, null, 's3cret')).toBe(false);
    expect(verifyZernioSignature(body, 'abc', 's3cret')).toBe(false);
    expect(verifyZernioSignature(body, sig, '')).toBe(false);
  });
});

describe('buildPushPayload', () => {
  it('monta título, texto, tag e link da conversa', () => {
    expect(buildPushPayload(incoming())).toEqual({
      title: 'Maria',
      body: 'Oi, quero agendar',
      tag: `conv:${CONV}`,
      url: `/?conversation=${encodeURIComponent(`${ACC}:${CONV}`)}`,
    });
  });
  it('usa o telefone quando não há nome', () => {
    const p = buildPushPayload(incoming({ sender: { id: '5511999990000' } }));
    expect(p?.title).toBe('+5511999990000');
  });
  it('mostra rótulo para mídia sem texto', () => {
    expect(buildPushPayload(incoming({ text: '', attachments: [{ type: 'image' }] }))?.body).toBe('📷 Foto');
    expect(buildPushPayload(incoming({ text: '', attachments: [{ type: 'audio' }] }))?.body).toBe('🎤 Áudio');
    expect(buildPushPayload(incoming({ text: '' }))?.body).toBe('Nova mensagem');
  });
  it('ignora o que não é mensagem recebida de WhatsApp', () => {
    expect(buildPushPayload({ ...incoming(), event: 'message.sent' })).toBeNull();
    expect(buildPushPayload(incoming({ direction: 'outgoing' }))).toBeNull();
    expect(buildPushPayload(incoming({ platform: 'instagram' }))).toBeNull();
    expect(buildPushPayload(null)).toBeNull();
    expect(buildPushPayload('x')).toBeNull();
  });
});

describe('helpers', () => {
  it('corta texto longo sem estourar o limite', () => {
    const t = truncate('a'.repeat(300), 50);
    expect(t.length).toBeLessThanOrEqual(50);
    expect(t.endsWith('…')).toBe(true);
    expect(truncate('  oi \n  tudo   bem ')).toBe('oi tudo bem');
  });
  it('cai no início quando a conta não é conhecida', () => {
    expect(conversationUrl('xx', CONV)).toBe('/');
    expect(conversationUrl(ACC, '')).toBe('/');
  });
  it('senderTitle tem texto neutro como último recurso', () => {
    expect(senderTitle({})).toBe('Nova mensagem');
    expect(senderTitle({ username: 'maria' })).toBe('maria');
  });
});

describe('senderPhone', () => {
  it('lê o telefone do remetente, só dígitos', () => {
    expect(senderPhone({ message: { sender: { id: '5585992494552' } } })).toBe('5585992494552');
    expect(senderPhone({ message: { sender: { username: '+55 85 99249-4552' } } })).toBe('5585992494552');
    expect(senderPhone({})).toBe('');
  });
});


describe('robô chamando a equipe', () => {
  const who = { name: 'Tânia', username: null, phone: '+5531', accountId: 'a'.repeat(24), conversationId: 'c1' };
  it('diz quem é e o que escreveu, na mesma conversa, mesmo com o CRM aberto', () => {
    expect(teamCallPayload(who, 'Eu quero')).toEqual({
      title: '🙋 Tânia precisa de atendimento', body: 'Eu quero', tag: 'conv:c1', url: `/?conversation=${'a'.repeat(24)}%3Ac1`, force: true,
    });
  });
  it('sem nome e sem texto ainda faz sentido', () => {
    expect(teamCallPayload({ ...who, name: ' ', phone: null }, '')).toMatchObject({ title: '🙋 Uma pessoa precisa de atendimento', body: 'O robô passou a conversa para a equipe.' });
  });
});
