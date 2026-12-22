import { describe, expect, it } from 'vitest';
import {
  formAnswersFrom,
  formConversationId,
  humanize,
  isFormAllowed,
  isFormCard,
  normalizePhone,
  pickFormCard,
  planFormImport,
  readFormLead,
  type ExistingLead,
  type FormLead,
  type ZernioFormLead,
} from '../form-leads';

const raw = (over: Partial<ZernioFormLead> = {}): ZernioFormLead => ({
  leadgenId: '1680943293497234',
  createdTime: '2026-12-20T20:06:06.000Z',
  formId: '906417869219641',
  formName: 'Formulário A',
  adId: '120250220799290046',
  adsetId: '120250217448040046',
  campaignId: '120250217448000046',
  publisherPlatform: 'instagram',
  isOrganic: false,
  fields: {
    email: 'pessoa@example.com',
    full_name: 'Pessoa Teste',
    phone_number: '+5531996488288',
    'qual_é_a_sua_formação?': 'cirurgião(ã)-dentista',
    'em_qual_cidade/uf_você_atende?': 'BH/MG',
  },
  ...over,
});

const form = (over: Partial<ZernioFormLead> = {}): FormLead => {
  const f = readFormLead(raw(over));
  if (!f) throw new Error('formulário de teste inválido');
  return f;
};

const lead = (over: Partial<ExistingLead> = {}): ExistingLead => ({
  id: 'lead-1',
  phone: '+5531996488288',
  created_at: '2026-12-20T20:30:00.000Z',
  conversation_id: 'conv-1',
  meta_lead_id: null,
  has_answers: false,
  ...over,
});

describe('texto do formulário', () => {
  it('troca sublinhado por espaço e põe maiúscula no início', () => {
    expect(humanize('qual_é_a_sua_formação?')).toBe('Qual é a sua formação?');
    expect(humanize('sim,_atendo_regularmente')).toBe('Sim, atendo regularmente');
  });

  it('mantém os nomes das respostas básicas como nos cards que vêm da mensagem do WhatsApp', () => {
    const a = formAnswersFrom({
      email: 'Pessoa@Example.com',
      full_name: 'Pessoa Teste',
      phone_number: '+5531996488288',
      'qual_é_a_sua_formação?': 'biomédico(a)',
      'horário?': 'noite_ou_tarde',
    });
    expect(a['Email']).toBe('Pessoa@Example.com');
    expect(a['Full name']).toBe('Pessoa Teste');
    expect(a['Phone number']).toBe('+5531996488288');
    expect(a['Qual é a sua formação?']).toBe('Biomédico(a)');
    expect(a['Horário?']).toBe('Noite ou tarde');
  });

  it('descarta resposta vazia e junta lista de respostas', () => {
    expect(formAnswersFrom({ 'a?': '  ', 'b?': ['x', 'y'] })).toEqual({ 'B?': 'X, y' });
  });
});

describe('telefone do formulário', () => {
  it('deixa no formato +55 + DDD + número', () => {
    expect(normalizePhone('+5531996488288')).toBe('+5531996488288');
    expect(normalizePhone('31996488288')).toBe('+5531996488288');
    expect(normalizePhone('(31) 99648-8288')).toBe('+5531996488288');
    expect(normalizePhone('+554199998552')).toBe('+554199998552');
  });

  it('recusa telefone de teste ou fora do padrão', () => {
    expect(normalizePhone('<test lead: dummy data for phone_number>')).toBeNull();
    expect(normalizePhone('12345')).toBeNull();
    expect(normalizePhone(undefined)).toBeNull();
  });
});

describe('readFormLead', () => {
  it('lê nome, telefone, respostas e origem sem pôr adId (não é conversa de anúncio)', () => {
    const f = form();
    expect(f.name).toBe('Pessoa Teste');
    expect(f.phone).toBe('+5531996488288');
    expect(f.createdTime).toBe('2026-12-20T20:06:06.000Z');
    expect(f.source).toEqual({
      formId: '906417869219641',
      formName: 'Formulário A',
      formAdId: '120250220799290046',
      formAdSetId: '120250217448040046',
      formCampaignId: '120250217448000046',
      publisher: 'instagram',
    });
    expect(Object.keys(f.source)).not.toContain('adId');
  });

  it('ignora o lead de teste da Meta', () => {
    const test = raw({
      fields: { email: 'test@meta.com', full_name: '<test lead: dummy data for full_name>', phone_number: '<test lead: dummy data for phone_number>' },
    });
    expect(readFormLead(test)).toBeNull();
    expect(readFormLead(raw({ fields: { ...raw().fields, full_name: '<test lead: dummy data for full_name>' } }))).toBeNull();
  });

  it('ignora formulário sem telefone, sem Lead ID válido ou sem data', () => {
    expect(readFormLead(raw({ fields: { email: 'a@b.com' } }))).toBeNull();
    expect(readFormLead(raw({ leadgenId: '123' }))).toBeNull();
    expect(readFormLead(raw({ createdTime: 'ontem' }))).toBeNull();
    expect(readFormLead(raw({ createdTime: undefined }))).toBeNull();
  });
});

describe('conversa provisória', () => {
  it('marca e reconhece o card sem conversa', () => {
    expect(formConversationId('1680943293497234')).toBe('form:1680943293497234');
    expect(isFormCard('form:1680943293497234')).toBe(true);
    expect(isFormCard('t_10159')).toBe(false);
    expect(isFormCard(null)).toBe(false);
  });
});

describe('planFormImport', () => {
  it('cria card para o formulário de quem ainda não tem conversa', () => {
    const plan = planFormImport([form()], []);
    expect(plan.link).toEqual([]);
    expect(plan.create).toHaveLength(1);
    const card = plan.create[0];
    expect(card.conversation_id).toBe('form:1680943293497234');
    expect(card.meta_lead_id).toBe('1680943293497234');
    expect(card.created_at).toBe('2026-12-20T20:06:06.000Z');
    expect(card.phone).toBe('+5531996488288');
    expect(card.form_answers['Qual é a sua formação?']).toBe('Cirurgião(ã)-dentista');
  });

  it('não recria o card de quem está na lista de bloqueio', () => {
    // +5531996488288 -> chave 31 + 96488288
    // O formulário de teste foi preenchido antes da exclusão: continua bloqueado.
    const after = Date.parse(form().createdTime) + 60_000;
    const plan = planFormImport([form()], [], null, new Map([['3196488288', after]]));
    expect(plan.create).toEqual([]);
    expect(planFormImport([form()], [], null, new Map([['1199999999', after]])).create).toHaveLength(1);
  });

  it('formulário preenchido depois da exclusão traz o card de volta', () => {
    const before = Date.parse(form().createdTime) - 60_000;
    const plan = planFormImport([form()], [], null, new Map([['3196488288', before]]));
    expect(plan.create).toHaveLength(1);
  });

  it('liga ao lead da conversa quando o telefone é o mesmo, sem criar card repetido', () => {
    const plan = planFormImport([form()], [lead()]);
    expect(plan.create).toEqual([]);
    expect(plan.link).toHaveLength(1);
    expect(plan.link[0].leadId).toBe('lead-1');
    expect(plan.link[0].metaLeadId).toBe('1680943293497234');
    expect(plan.link[0].answers?.['Full name']).toBe('Pessoa Teste');
  });

  it('não copia as respostas por cima das que o lead já tem', () => {
    const plan = planFormImport([form()], [lead({ has_answers: true })]);
    expect(plan.link[0].answers).toBeNull();
  });

  it('liga mesmo com o 9 a mais ou o código do país diferente', () => {
    const plan = planFormImport([form({ fields: { ...raw().fields, phone_number: '31996488288' } })], [lead({ phone: '+553196488288' })]);
    expect(plan.create).toEqual([]);
    expect(plan.link).toHaveLength(1);
  });

  it('não repete: formulário que já está no CRM é deixado de lado', () => {
    const plan = planFormImport([form()], [lead({ meta_lead_id: '1680943293497234' })]);
    expect(plan).toEqual({ link: [], create: [] });
  });

  it('não cria segundo card para quem já tem card, mesmo com outro formulário', () => {
    const second = form({ leadgenId: '1169232916074828', createdTime: '2026-12-21T10:00:00.000Z' });
    const plan = planFormImport([second], [lead({ meta_lead_id: '1680943293497234' })]);
    expect(plan).toEqual({ link: [], create: [] });
  });

  it('formulário enviado depois da conversa não cria card repetido', () => {
    const late = form({ createdTime: '2026-12-22T08:00:00.000Z' });
    const plan = planFormImport([late], [lead()]);
    expect(plan.create).toEqual([]);
    expect(plan.link).toEqual([]);
  });

  it('quem enviou o formulário duas vezes ganha um card só, com o mais recente', () => {
    const older = form({ leadgenId: '1111111111111111', createdTime: '2026-12-20T10:00:00.000Z' });
    const newer = form({ leadgenId: '2222222222222222', createdTime: '2026-12-20T12:00:00.000Z' });
    const plan = planFormImport([older, newer], []);
    expect(plan.create).toHaveLength(1);
    expect(plan.create[0].meta_lead_id).toBe('2222222222222222');
  });

  it('cria um card para cada pessoa diferente, do mais antigo para o mais novo', () => {
    const a = form({ leadgenId: '3333333333333333', createdTime: '2026-12-20T15:00:00.000Z', fields: { ...raw().fields, phone_number: '+5511988887777' } });
    const b = form({ leadgenId: '4444444444444444', createdTime: '2026-12-20T09:00:00.000Z', fields: { ...raw().fields, phone_number: '+5521977776666' } });
    const plan = planFormImport([a, b], []);
    expect(plan.create.map((c) => c.meta_lead_id)).toEqual(['4444444444444444', '3333333333333333']);
  });

  it('um card só do formulário não é candidato a ligar com outra conversa', () => {
    const cardOnly = lead({ id: 'card-1', conversation_id: 'form:1680943293497234', meta_lead_id: null });
    const other = form({ leadgenId: '5555555555555555' });
    const plan = planFormImport([other], [cardOnly]);
    expect(plan.link).toEqual([]);
    expect(plan.create).toEqual([]);
  });
});

describe('escolha dos formulários', () => {
  const formB = () => form({ leadgenId: '7777777777777777', formId: '111222333444555', fields: { ...raw().fields, phone_number: '+5511988887777' } });

  it('nulo quer dizer todos os formulários, inclusive os novos', () => {
    expect(isFormAllowed('906417869219641', null)).toBe(true);
    expect(isFormAllowed(undefined, null)).toBe(true);
  });

  it('com lista, só passa o formulário marcado; lista vazia não passa nenhum', () => {
    expect(isFormAllowed('906417869219641', ['906417869219641'])).toBe(true);
    expect(isFormAllowed('111222333444555', ['906417869219641'])).toBe(false);
    expect(isFormAllowed(undefined, ['906417869219641'])).toBe(false);
    expect(isFormAllowed('906417869219641', [])).toBe(false);
  });

  it('só cria card dos formulários escolhidos', () => {
    const plan = planFormImport([form(), formB()], [], ['906417869219641']);
    expect(plan.create.map((c) => c.meta_lead_id)).toEqual(['1680943293497234']);
  });

  it('lista vazia não cria nenhum card', () => {
    expect(planFormImport([form(), formB()], [], []).create).toEqual([]);
  });

  it('formulário não escolhido ainda liga o Lead ID a quem já tem conversa', () => {
    const plan = planFormImport([form()], [lead()], ['111222333444555']);
    expect(plan.create).toEqual([]);
    expect(plan.link).toHaveLength(1);
  });
});

describe('pickFormCard', () => {
  const cards = [
    { id: 'c1', phone: '+5531996488288', conversation_id: 'form:1680943293497234' },
    { id: 'c2', phone: '+5511988887777', conversation_id: 'conv-real' },
  ];

  it('acha o card do formulário pelo telefone, mesmo escrito de outro jeito', () => {
    expect(pickFormCard('553196488288', cards, new Set())).toBe('c1');
    expect(pickFormCard('+5531996488288', cards, new Set())).toBe('c1');
  });

  it('não usa card que já tem conversa real', () => {
    expect(pickFormCard('+5511988887777', cards, new Set())).toBeNull();
  });

  it('um card só encaixa uma conversa por rodada', () => {
    const used = new Set<string>();
    expect(pickFormCard('+5531996488288', cards, used)).toBe('c1');
    expect(pickFormCard('+5531996488288', cards, used)).toBeNull();
  });

  it('sem telefone ou com telefone fora do padrão, não encaixa nada', () => {
    expect(pickFormCard(null, cards, new Set())).toBeNull();
    expect(pickFormCard('abc', cards, new Set())).toBeNull();
  });
});
