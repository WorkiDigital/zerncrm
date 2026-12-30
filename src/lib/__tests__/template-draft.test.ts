import { beforeEach, describe, expect, it, vi } from 'vitest';

const access = vi.hoisted(() => ({ getAccess: vi.fn(), platformOfAccount: vi.fn() }));
vi.mock('@/lib/server/access', () => access);

import { POST } from '@/app/api/whatsapp/templates/route';
import { draftPayload, draftProblems, EMPTY_DRAFT, fromLibrary, fromTemplate, groupOf, LIBRARY, readDraft, templateSlug, usableInFlow, variablesOf, type TemplateDraft } from '@/lib/whatsapp/template-draft';

const live: TemplateDraft = {
  name: 'va_lembrete_inscricao_live', category: 'UTILITY', header: 'Sua inscrição', footer: '',
  body: 'Olá, {{1}}! A live em que você se inscreveu vai acontecer no dia {{2}}, às {{3}}. Clique em Ver detalhes.',
  examples: ['Mariana', '7 de janeiro', '20h'], buttons: [{ type: 'url', text: 'Ver detalhes', value: 'https://exemplo.com.br/live' }],
};

describe('rascunho de modelo', () => {
  it('o lembrete da live está pronto e sai no formato da Zernio', () => {
    expect(draftProblems(live)).toEqual([]);
    expect(draftPayload(live, 'WA')).toEqual({
      accountId: 'WA', name: 'va_lembrete_inscricao_live', category: 'UTILITY', language: 'pt_BR',
      components: [
        { type: 'header', format: 'text', text: 'Sua inscrição' },
        { type: 'body', text: live.body, example: { body_text: [['Mariana', '7 de janeiro', '20h']] } },
        { type: 'buttons', buttons: [{ type: 'url', text: 'Ver detalhes', url: 'https://exemplo.com.br/live' }] },
      ],
    });
  });
  it.each<[string, Partial<TemplateDraft>]>([
    ['nome', { name: '' }], ['Escreva a mensagem', { body: '' }], ['começar nem terminar', { body: 'Oi, {{1}}', examples: ['a'] }], ['em ordem', { body: 'Oi {{2}} e {{1}} aí' }],
    ['exemplo', { examples: ['Mariana', '', '20h'] }], ['https://', { buttons: [{ type: 'url', text: 'Ver', value: 'site.com' }] }],
    ['telefone com DDD', { buttons: [{ type: 'phone_number', text: 'Ligar', value: '123' }] }], ['Variáveis só', { header: 'Oi {{1}}' }],
  ])('aponta: %s', (part, change) => expect(draftProblems({ ...live, ...change }).join(' ')).toContain(part));
  it('nome segue a regra da Meta', () => {
    expect(templateSlug('2ª Live: Harmonização!')).toBe('live_harmonizacao_');
  });
  it('lê com segurança o que vem do banco', () => {
    expect(readDraft(null)).toBeNull();
    expect(readDraft({ name: 1, buttons: [{ type: 'script' }, { type: 'url', text: 'a' }] })).toEqual({ ...EMPTY_DRAFT, buttons: [{ type: 'url', text: 'a', value: '' }] });
  });
});

describe('biblioteca da Meta', () => {
  it('cada texto tem um exemplo por variável e fica pronto quando os botões são preenchidos', () => {
    expect(new Set(LIBRARY.map((t) => t.name)).size).toBe(LIBRARY.length);
    for (const t of LIBRARY) {
      expect(variablesOf(t.body).length, t.name).toBe(t.examples.length);
      const d = fromLibrary(t);
      d.buttons = d.buttons.map((b) => ({ ...b, value: b.type === 'url' ? 'https://exemplo.com.br' : '11 95555-0100' }));
      expect(draftProblems(d), t.name).toEqual([]);
    }
  });
  it('manda só o nome da biblioteca e o destino dos botões', () => {
    const d = fromLibrary(LIBRARY.find((t) => t.name === 'payment_failed_2')!);
    d.buttons[0].value = 'https://exemplo.com.br';
    d.buttons[1].value = '(11) 95555-0100';
    expect(draftPayload(d, 'WA')).toEqual({
      accountId: 'WA', name: d.name, category: 'UTILITY', language: 'pt_BR', library_template_name: 'payment_failed_2',
      library_template_button_inputs: [{ type: 'url', url: { base_url: 'https://exemplo.com.br' } }, { type: 'phone_number', phone_number: '+5511955550100' }],
    });
  });
});

describe('modelos que vêm da Meta', () => {
  const meta = (components: object[], status = 'APPROVED') => ({ name: 'x', status, language: 'pt_BR', components }) as never;
  it('no fluxo só entra o que o CRM sabe preencher', () => {
    expect(usableInFlow(meta([{ type: 'BODY', text: 'Oi {{1}} tudo bem?' }]))).toBe(true);
    expect(usableInFlow(meta([{ type: 'BODY', text: 'Oi' }], 'PENDING'))).toBe(false);
    expect(usableInFlow(meta([{ type: 'HEADER', format: 'IMAGE' }, { type: 'BODY', text: 'Oi' }]))).toBe(false);
    expect(usableInFlow(meta([{ type: 'BODY', text: 'Oi' }, { type: 'BUTTONS', buttons: [{ type: 'URL', url: 'https://x.com/{{1}}' }] }]))).toBe(false);
  });
  it('situação e correção do recusado', () => {
    expect(['APPROVED', 'PENDING', 'REJECTED', 'PAUSED', 'NOVO'].map(groupOf)).toEqual(['approved', 'review', 'rejected', 'rejected', 'review']);
    expect(fromTemplate(meta([{ type: 'BODY', text: 'Oi {{1}} aí', example: { body_text: [['Ana']] } }], 'REJECTED'))).toMatchObject({ name: 'x_2', examples: ['Ana'] });
  });
});

describe('POST /api/whatsapp/templates', () => {
  const upstream = vi.fn();
  const post = (body: unknown) => POST(new Request('https://crm.test/api/whatsapp/templates', { method: 'POST', body: JSON.stringify(body) }));
  beforeEach(() => {
    process.env.ZERNIO_API_KEY = 'zrk_fake';
    upstream.mockReset().mockImplementation(async () => Response.json({ template: { status: 'PENDING' } }));
    vi.stubGlobal('fetch', upstream);
    access.getAccess.mockResolvedValue({ member: { role: 'admin' } });
    access.platformOfAccount.mockResolvedValue('whatsapp');
  });
  it('administrador envia', async () => {
    expect((await post({ accountId: 'WA', draft: live })).status).toBe(200);
    expect(upstream).toHaveBeenCalledTimes(1);
    expect(JSON.parse(upstream.mock.calls[0][1].body)).toMatchObject({ accountId: 'WA', name: live.name });
  });
  it('quem não é administrador, texto incompleto e conta que não é de WhatsApp não chegam na Zernio', async () => {
    access.getAccess.mockResolvedValueOnce({ member: { role: 'member' } });
    expect((await post({ accountId: 'WA', draft: live })).status).toBe(403);
    access.getAccess.mockResolvedValueOnce(Response.json({}, { status: 401 }));
    expect((await post({ accountId: 'WA', draft: live })).status).toBe(401);
    expect((await post({ accountId: 'WA', draft: { ...live, body: '' } })).status).toBe(400);
    access.platformOfAccount.mockResolvedValueOnce('instagram');
    expect((await post({ accountId: 'IG', draft: live })).status).toBe(400);
    expect(upstream).not.toHaveBeenCalled();
  });
});
