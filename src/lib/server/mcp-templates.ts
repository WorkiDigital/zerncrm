import type { ZernioTemplate } from '@/lib/types';
import { McpToolError, norm, type McpContext } from '@/lib/mcp/tools';
import { UUID, dbFail, needAdmin, needSend, needWrite } from '@/lib/mcp/write-tools';
import { fetchMessageAccounts } from '@/lib/server/settings';
import { listTemplates, submitTemplate } from '@/lib/server/templates';
import { hasApiKey } from '@/lib/server/zernio';
import {
  bodyOf, draftProblems, EMPTY_DRAFT, fromLibrary, fromTemplate, groupOf, LIBRARY, readDraft, reasonOf, STATUS_LABEL, templateSlug, usableInFlow, variablesOf,
  type DraftButtonType, type TemplateDraft,
} from '@/lib/whatsapp/template-draft';

/** Aba Modelos pelo assistente (MCP): o que a Meta aprovou, a biblioteca, os rascunhos e o envio para análise. */

async function whatsappAccount(): Promise<string> {
  if (!hasApiKey()) throw new McpToolError('Os modelos não estão configurados no servidor (falta a chave da Zernio).');
  const found = await fetchMessageAccounts();
  if (found instanceof Response) throw new McpToolError('A Zernio não respondeu agora. Tente de novo em instantes.');
  const account = found.accounts.find((a) => a.platform === 'whatsapp')?._id;
  if (!account) throw new McpToolError('Não há número oficial do WhatsApp conectado.');
  return account;
}

async function metaTemplates(): Promise<ZernioTemplate[]> {
  const list = await listTemplates(await whatsappAccount());
  if (!list) throw new McpToolError('A Zernio não devolveu os modelos agora. Tente de novo em instantes.');
  return list;
}

const BUTTON = { link: 'url', telefone: 'phone_number', resposta: 'quick_reply' } as const satisfies Record<string, DraftButtonType>;
const BUTTON_NAME = Object.fromEntries(Object.entries(BUTTON).map(([pt, type]) => [type, pt])) as Record<DraftButtonType, keyof typeof BUTTON>;

const view = (d: TemplateDraft) => ({
  nome: d.name,
  categoria: d.category === 'MARKETING' ? 'marketing' : 'utilidade',
  ...(d.library ? { da_biblioteca: d.library } : {}),
  titulo: d.header,
  mensagem: d.body,
  rodape: d.footer,
  exemplos: d.examples,
  botoes: d.buttons.map((b) => ({ tipo: BUTTON_NAME[b.type], texto: b.text, ...(b.type === 'quick_reply' ? {} : { destino: b.value }) })),
});

async function loadDraft(ctx: McpContext, id: string): Promise<{ draft: TemplateDraft; updated_at: string }> {
  if (!UUID.test((id ?? '').trim())) throw new McpToolError('Informe o id do rascunho, como listar_modelos_whatsapp devolve.');
  const { data, error } = await ctx.db.from('whatsapp_template_drafts').select('id, data, updated_at').eq('id', id.trim()).maybeSingle();
  dbFail(error, 'abrir o rascunho');
  const row = data as { data: unknown; updated_at: string } | null;
  const draft = readDraft(row?.data);
  if (!row || !draft) throw new McpToolError('Rascunho não encontrado.');
  return { draft, updated_at: row.updated_at };
}

export interface ListarModelosArgs {
  origem?: 'meta' | 'rascunhos' | 'biblioteca';
  situacao?: 'aprovados' | 'em_analise' | 'recusados';
  texto?: string;
}

export async function listarModelosWhatsapp(ctx: McpContext, args: ListarModelosArgs) {
  needAdmin(ctx, 'ver os modelos do WhatsApp');
  const wanted = norm(args.texto);
  const match = (...parts: string[]) => !wanted || norm(parts.join(' ')).includes(wanted);
  if (args.origem === 'biblioteca') {
    const found = LIBRARY.filter((t) => match(t.name, t.use, t.group, t.header, t.body));
    return { biblioteca: found.map((t) => ({ da_biblioteca: t.name, grupo: t.group, para_que: t.use, titulo: t.header, mensagem: t.body, rodape: t.footer, exemplos: t.examples, botoes: t.buttons.map((b) => ({ tipo: BUTTON_NAME[b.type], texto: b.text })) })) };
  }
  if (args.origem === 'rascunhos') {
    const { data, error } = await ctx.db.from('whatsapp_template_drafts').select('id, data, updated_at').order('updated_at', { ascending: false });
    dbFail(error, 'ler os rascunhos');
    return {
      rascunhos: ((data ?? []) as { id: string; data: unknown }[]).flatMap((r) => {
        const d = readDraft(r.data);
        return d && match(d.name, d.body) ? [{ id: r.id, ...view(d), falta: draftProblems(d) }] : [];
      }),
    };
  }
  const group = args.situacao && ({ aprovados: 'approved', em_analise: 'review', recusados: 'rejected' } as const)[args.situacao];
  const found = (await metaTemplates()).filter((t) => (!group || groupOf(t.status) === group) && match(t.name, bodyOf(t)));
  return {
    modelos: found.map((t) => {
      const reason = reasonOf(t);
      return {
        ...view({ ...fromTemplate(t), name: t.name }),
        idioma: t.language,
        situacao: STATUS_LABEL[t.status] ?? t.status,
        ...(reason ? { motivo: reason } : {}),
        variaveis: variablesOf(bodyOf(t)).length,
        serve_em_fluxo: usableInFlow(t),
      };
    }),
  };
}

export interface SalvarModeloArgs {
  id?: string;
  da_biblioteca?: string;
  recomecar_de?: string;
  nome?: string;
  categoria?: 'utilidade' | 'marketing';
  titulo?: string;
  mensagem?: string;
  rodape?: string;
  exemplos?: string[];
  botoes?: { tipo: keyof typeof BUTTON; texto: string; destino?: string }[];
}

/** Cria ou muda um rascunho no CRM. Nada vai para a Meta aqui. */
export async function salvarModeloWhatsapp(ctx: McpContext, args: SalvarModeloArgs) {
  await needWrite(ctx);
  needAdmin(ctx, 'criar modelos do WhatsApp');
  if ([args.id, args.da_biblioteca, args.recomecar_de].filter(Boolean).length > 1) throw new McpToolError('Use só um entre id, da_biblioteca e recomecar_de.');

  let base = EMPTY_DRAFT;
  let stamp = '';
  if (args.id) ({ draft: base, updated_at: stamp } = await loadDraft(ctx, args.id));
  else if (args.da_biblioteca) {
    const t = LIBRARY.find((x) => x.name === args.da_biblioteca);
    if (!t) throw new McpToolError('Este modelo não está na biblioteca. Veja os nomes com listar_modelos_whatsapp, origem biblioteca.');
    base = fromLibrary(t);
  } else if (args.recomecar_de) {
    const t = (await metaTemplates()).find((x) => x.name === args.recomecar_de);
    if (!t) throw new McpToolError(`Não achei o modelo "${args.recomecar_de}" na conta.`);
    base = fromTemplate(t);
  }
  if (base.library && [args.categoria, args.titulo, args.mensagem, args.rodape].some((v) => v !== undefined)) {
    throw new McpToolError('O texto de um modelo da biblioteca é fixo: só mudam o nome e o destino dos botões. Para escrever o seu, crie um modelo sem da_biblioteca.');
  }
  const draft: TemplateDraft = {
    ...base,
    ...(args.nome !== undefined ? { name: templateSlug(args.nome) } : {}),
    ...(args.categoria ? { category: args.categoria === 'marketing' ? 'MARKETING' : 'UTILITY' } : {}),
    ...(args.titulo !== undefined ? { header: args.titulo } : {}),
    ...(args.mensagem !== undefined ? { body: args.mensagem } : {}),
    ...(args.rodape !== undefined ? { footer: args.rodape } : {}),
    ...(args.exemplos ? { examples: args.exemplos } : {}),
    ...(args.botoes ? { buttons: args.botoes.map((b) => ({ type: BUTTON[b.tipo], text: b.texto, value: b.destino ?? '' })) } : {}),
  };
  const row = { data: draft, updated_at: ctx.now.toISOString() };
  const table = ctx.db.from('whatsapp_template_drafts');
  const { data, error } = args.id
    ? await table.update(row).eq('id', args.id.trim()).eq('updated_at', stamp).select('id').maybeSingle()
    : await table.insert(row).select('id').single();
  dbFail(error, 'salvar o rascunho');
  if (!data) throw new McpToolError('O rascunho mudou em outra janela. Abra de novo e refaça a mudança.');
  const missing = draftProblems(draft);
  return { salvo: true, id: (data as { id: string }).id, ...view(draft), falta: missing, pronto_para_enviar: missing.length === 0 };
}

/** Manda um rascunho para a análise da Meta. Sai do CRM e não volta. */
export async function enviarModeloParaAnalise(ctx: McpContext, args: { id: string }) {
  await needSend(ctx, 'mandar um modelo para a Meta');
  needAdmin(ctx, 'mandar modelos para a Meta');
  const { draft } = await loadDraft(ctx, args.id);
  const missing = draftProblems(draft);
  if (missing.length) throw new McpToolError(`O modelo não foi enviado. Falta: ${missing.join(' ')}`);
  const res = await submitTemplate(await whatsappAccount(), draft);
  if (res.status === 504) throw new McpToolError('A Zernio demorou para responder. Não dá para saber se o modelo chegou à Meta: veja em listar_modelos_whatsapp antes de tentar de novo.');
  if (!res.ok) {
    const body = (await res.json().catch(() => null)) as { error?: unknown; message?: unknown } | null;
    const inner = body?.error && typeof body.error === 'object' ? (body.error as { message?: unknown }).message : body?.error;
    const why = [inner, body?.message].find((v): v is string => typeof v === 'string' && v !== '');
    throw new McpToolError(`A Meta não recebeu o modelo${why ? `: ${why.slice(0, 200)}` : '.'}`);
  }
  // Já está com a Meta: se o rascunho não sair daqui, só sobra um repetido na lista (como na tela).
  await ctx.db.from('whatsapp_template_drafts').delete().eq('id', args.id.trim());
  return { enviado: true, nome: draft.name, situacao: 'Em análise na Meta. A resposta aparece em listar_modelos_whatsapp.' };
}
