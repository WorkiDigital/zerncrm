import type { McpServer } from '@modelcontextprotocol/server';
import { z } from 'zod';
import { clientForToken } from '@/lib/server/mcp-auth';
import { enviarMensagem } from '@/lib/server/mcp-send';
import { MCP_OFF_MESSAGE, loadMcpSettings } from './settings';
import {
  McpToolError,
  buscarLeads,
  leadsQuePrecisamDeAtencao,
  loadMember,
  metasDoMes,
  resultadosDoPeriodo,
  verLead,
  visaoGeral,
  type McpContext,
} from './tools';
import { configurarEtapa, configurarEtiqueta, configurarPipeline, etiquetarLead, moverLead } from './write-tools';

export const MCP_SERVER_INFO = { name: 'zerncrm', version: '1.1.0' } as const;

export const MCP_INSTRUCTIONS =
  'Zerncrm: CRM de vendas por conversa (WhatsApp e Instagram). Tudo aqui age como a pessoa logada: ela vê e altera exatamente o que pode no CRM. ' +
  'Comece por visao_geral para conhecer os pipelines e as etapas. Use buscar_leads para achar pessoas e ver_lead (com o id) para os detalhes. ' +
  'As ferramentas de leitura são: visao_geral, buscar_leads, ver_lead, leads_que_precisam_de_atencao, metas_do_mes e resultados_do_periodo. ' +
  'As que alteram dados são: mover_lead, etiquetar_lead, configurar_pipeline, configurar_etapa e configurar_etiqueta; um administrador pode desligá-las (ou o assistente inteiro) no painel do CRM. ' +
  'enviar_mensagem manda um texto de verdade a um cliente e não pode ser desfeito: só use quando a pessoa pedir, e antes confirme com ela o destinatário e o texto exato. ' +
  'Antes de marcar um lead como ganho ou perdido, confirme também. Não há ferramenta para excluir nada. ' +
  'Valores são em reais (BRL). Os dados de leads são pessoais: use só para responder ao que foi pedido.';

type Auth = { token?: string; extra?: Record<string, unknown> } | undefined;

type ToolResult = { content: { type: 'text'; text: string }[]; isError?: boolean };

/** Monta o contexto da pessoa e devolve o resultado como texto JSON; erro vira mensagem legível. */
async function run(auth: Auth, work: (ctx: McpContext) => Promise<unknown>): Promise<ToolResult> {
  try {
    const userId = typeof auth?.extra?.userId === 'string' ? auth.extra.userId : '';
    if (!auth?.token || !userId) throw new McpToolError('Faça o login no Zerncrm para usar esta ferramenta.');
    const db = clientForToken(auth.token);
    const me = await loadMember(db, userId);
    // Chave geral do painel: vale para todas as ferramentas, inclusive as de leitura.
    const settings = await loadMcpSettings(db);
    if (!settings.loaded) throw new Error('mcp_settings indisponivel');
    if (!settings.enabled) throw new McpToolError(MCP_OFF_MESSAGE);
    const data = await work({ db, me, now: new Date() });
    return { content: [{ type: 'text', text: JSON.stringify(data) }] };
  } catch (err) {
    const message = err instanceof McpToolError ? err.message : 'Não foi possível consultar o Zerncrm agora. Tente de novo.';
    if (!(err instanceof McpToolError)) console.error('[mcp] erro em ferramenta:', err);
    return { content: [{ type: 'text', text: message }], isError: true };
  }
}

const READ_ONLY = { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false } as const;

/** Altera dados do CRM. Marcado como destrutivo porque renomear e mover substituem o que havia. */
const WRITE = { readOnlyHint: false, destructiveHint: true, idempotentHint: false, openWorldHint: false } as const;
/** Sai do CRM e chega a uma pessoa de verdade: não dá para desfazer. */
const SEND = { readOnlyHint: false, destructiveHint: true, idempotentHint: false, openWorldHint: true } as const;

const limite = z.number().int().min(1).max(50).optional().describe('Quantos leads devolver (1 a 50).');

export function registerZerncrmTools(server: McpServer): void {
  server.registerTool(
    'visao_geral',
    {
      title: 'Visão geral do CRM',
      description:
        'Quem é você no Zerncrm, quais pipelines e etapas existem e quantos leads há em cada etapa (com o valor total, se o seu acesso permitir).',
      inputSchema: z.object({}),
      annotations: READ_ONLY,
    },
    async (_args, ctx) => run(ctx.http?.authInfo, (c) => visaoGeral(c)),
  );

  server.registerTool(
    'buscar_leads',
    {
      title: 'Buscar leads',
      description:
        'Procura leads por texto (nome, telefone, @usuário, campanha, etiqueta ou resposta do formulário) e por filtros. Sem filtros, devolve os de atividade mais recente. Devolve o id para usar em ver_lead.',
      inputSchema: z.object({
        texto: z.string().max(120).optional().describe('Nome, parte do telefone, @usuário, campanha ou etiqueta.'),
        pipeline: z.string().max(60).optional().describe('Nome (ou parte) do pipeline.'),
        etapa: z.string().max(60).optional().describe('Nome (ou parte) da etapa.'),
        situacao: z.enum(['em_andamento', 'ganho', 'perdido']).optional(),
        responsavel: z.string().max(80).optional().describe('Nome (ou parte) do responsável; "sem" para leads sem responsável.'),
        etiqueta: z.string().max(60).optional().describe('Nome (ou parte) da etiqueta.'),
        canal: z.enum(['whatsapp', 'instagram']).optional(),
        limite: limite.describe('Quantos leads devolver (1 a 50, padrão 20).'),
      }),
      annotations: READ_ONLY,
    },
    async (args, ctx) => run(ctx.http?.authInfo, (c) => buscarLeads(c, args)),
  );

  server.registerTool(
    'ver_lead',
    {
      title: 'Ver um lead',
      description:
        'Detalhes de um lead: etapa, responsável, valor, datas, origem do anúncio, respostas do formulário, etiquetas, últimas notas e histórico de etapas.',
      inputSchema: z.object({ id: z.string().describe('O id do lead, como devolvido por buscar_leads.') }),
      annotations: READ_ONLY,
    },
    async (args, ctx) => run(ctx.http?.authInfo, (c) => verLead(c, args)),
  );

  server.registerTool(
    'leads_que_precisam_de_atencao',
    {
      title: 'Leads que precisam de atenção',
      description:
        'O Radar do CRM: leads em andamento esperando resposta, esfriando (sem retorno), críticos e com próxima ação atrasada, do mais antigo para o mais novo.',
      inputSchema: z.object({
        tipo: z.enum(['todos', 'esperando', 'esfriando', 'criticos', 'acao_atrasada']).optional(),
        limite: limite.describe('Quantos leads por grupo (1 a 50, padrão 15).'),
      }),
      annotations: READ_ONLY,
    },
    async (args, ctx) => run(ctx.http?.authInfo, (c) => leadsQuePrecisamDeAtencao(c, args)),
  );

  server.registerTool(
    'metas_do_mes',
    {
      title: 'Metas do mês',
      description:
        'As metas do mês corrente (da empresa e de cada pessoa) com realizado, percentual, quanto falta, projeção no ritmo atual e quanto precisa por dia. Exige acesso ao Dashboard.',
      inputSchema: z.object({}),
      annotations: READ_ONLY,
    },
    async (_args, ctx) => run(ctx.http?.authInfo, (c) => metasDoMes(c)),
  );

  server.registerTool(
    'resultados_do_periodo',
    {
      title: 'Resultados do período',
      description:
        'Números do Dashboard para um período: leads novos, ganhos e valor, conversão, funil por etapa, tempo da primeira resposta, campanhas, responsáveis e motivos de perda. Exige acesso ao Dashboard.',
      inputSchema: z.object({
        periodo: z.enum(['hoje', 'ontem', '7_dias', '30_dias', '90_dias', 'este_mes', 'tudo']).optional().describe('Padrão: 30_dias.'),
        pipeline: z.string().max(60).optional().describe('Nome (ou parte) do pipeline; sem ele, vale o padrão.'),
      }),
      annotations: READ_ONLY,
    },
    async (args, ctx) => run(ctx.http?.authInfo, (c) => resultadosDoPeriodo(c, args)),
  );
  // ---- Ferramentas que alteram dados ----

  server.registerTool(
    'mover_lead',
    {
      title: 'Mover lead de etapa',
      description:
        'Move um lead para outra etapa (do mesmo pipeline ou de outro). Etapa de ganho ou de perda exige o motivo; no ganho pode levar o valor em reais. Confirme com a pessoa antes de marcar ganho ou perdido.',
      inputSchema: z.object({
        id: z.string().describe('O id do lead, como devolvido por buscar_leads.'),
        etapa: z.string().max(60).describe('Nome (ou parte) da etapa de destino.'),
        pipeline: z.string().max(60).optional().describe('Nome do pipeline de destino; sem ele, vale o pipeline em que o lead está.'),
        motivo: z.string().max(200).optional().describe('Motivo do ganho ou da perda (obrigatório nessas etapas).'),
        valor: z.number().min(0).optional().describe('Valor do negócio em reais, só ao mover para ganho.'),
      }),
      annotations: WRITE,
    },
    async (args, ctx) => run(ctx.http?.authInfo, (c) => moverLead(c, args)),
  );

  server.registerTool(
    'etiquetar_lead',
    {
      title: 'Etiquetar lead',
      description: 'Adiciona ou remove etiquetas de um lead. Etiqueta que não existe só é criada com criar_se_nao_existir.',
      inputSchema: z.object({
        id: z.string().describe('O id do lead.'),
        adicionar: z.array(z.string().max(30)).max(20).optional().describe('Nomes das etiquetas a adicionar.'),
        remover: z.array(z.string().max(30)).max(20).optional().describe('Nomes das etiquetas a remover.'),
        criar_se_nao_existir: z.boolean().optional().describe('Cria as etiquetas de "adicionar" que ainda não existem.'),
      }),
      annotations: WRITE,
    },
    async (args, ctx) => run(ctx.http?.authInfo, (c) => etiquetarLead(c, args)),
  );

  server.registerTool(
    'configurar_pipeline',
    {
      title: 'Criar ou renomear pipeline',
      description: 'Só administrador. Cria um pipeline (nasce com etapas básicas) ou renomeia um existente. Não exclui.',
      inputSchema: z.object({
        acao: z.enum(['criar', 'renomear']),
        nome: z.string().max(40).describe('Nome do pipeline novo, ou do pipeline a renomear.'),
        novo_nome: z.string().max(40).optional().describe('O novo nome, ao renomear.'),
      }),
      annotations: WRITE,
    },
    async (args, ctx) => run(ctx.http?.authInfo, (c) => configurarPipeline(c, args)),
  );

  server.registerTool(
    'configurar_etapa',
    {
      title: 'Criar ou alterar etapa',
      description: 'Só administrador. Cria uma etapa num pipeline, renomeia ou troca a cor de uma etapa. Não exclui nem reordena.',
      inputSchema: z.object({
        acao: z.enum(['criar', 'renomear', 'mudar_cor']),
        nome: z.string().max(40).describe('Nome da etapa nova, ou da etapa a alterar.'),
        pipeline: z.string().max(60).optional().describe('Nome do pipeline (obrigatório quando há mais de um).'),
        novo_nome: z.string().max(40).optional().describe('O novo nome, ao renomear.'),
        tipo: z.enum(['em_andamento', 'ganho', 'perdido']).optional().describe('Tipo da etapa nova (padrão: em_andamento).'),
        cor: z.string().max(7).optional().describe('Cor hexadecimal, como #3b82f6.'),
      }),
      annotations: WRITE,
    },
    async (args, ctx) => run(ctx.http?.authInfo, (c) => configurarEtapa(c, args)),
  );

  server.registerTool(
    'configurar_etiqueta',
    {
      title: 'Criar ou alterar etiqueta',
      description: 'Cria uma etiqueta, renomeia ou troca a cor de uma existente. Não exclui.',
      inputSchema: z.object({
        acao: z.enum(['criar', 'renomear', 'mudar_cor']),
        nome: z.string().max(30).describe('Nome da etiqueta nova, ou da etiqueta a alterar (nome exato).'),
        novo_nome: z.string().max(30).optional().describe('O novo nome, ao renomear.'),
        cor: z.string().max(7).optional().describe('Cor hexadecimal, como #3b82f6.'),
      }),
      annotations: WRITE,
    },
    async (args, ctx) => run(ctx.http?.authInfo, (c) => configurarEtiqueta(c, args)),
  );

  server.registerTool(
    'enviar_mensagem',
    {
      title: 'Enviar mensagem a um lead',
      description:
        'Envia um texto de verdade ao lead, pelo WhatsApp ou Instagram da conversa dele. Não pode ser desfeito. Só use quando a pessoa pedir e depois de confirmar com ela o destinatário e o texto exato. Fora da janela de 24 horas do WhatsApp o envio é recusado. Começa desligada: um administrador liga no painel do CRM.',
      inputSchema: z.object({
        id: z.string().describe('O id do lead, como devolvido por buscar_leads.'),
        texto: z.string().min(1).max(4096).describe('O texto exato da mensagem.'),
      }),
      annotations: SEND,
    },
    async (args, ctx) => run(ctx.http?.authInfo, (c) => enviarMensagem(c, args)),
  );
}
