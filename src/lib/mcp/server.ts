import type { McpServer } from '@modelcontextprotocol/server';
import { z } from 'zod';
import { clientForToken } from '@/lib/server/mcp-auth';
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

export const MCP_SERVER_INFO = { name: 'zerncrm', version: '1.0.0' } as const;

export const MCP_INSTRUCTIONS =
  'Zerncrm: CRM de vendas por conversa (WhatsApp e Instagram). Estas ferramentas são só de leitura e mostram exatamente o que a pessoa logada vê no CRM. ' +
  'Comece por visao_geral para conhecer os pipelines e as etapas. Use buscar_leads para achar pessoas e ver_lead (com o id) para os detalhes. ' +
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
    const data = await work({ db, me, now: new Date() });
    return { content: [{ type: 'text', text: JSON.stringify(data) }] };
  } catch (err) {
    const message = err instanceof McpToolError ? err.message : 'Não foi possível consultar o Zerncrm agora. Tente de novo.';
    if (!(err instanceof McpToolError)) console.error('[mcp] erro em ferramenta:', err);
    return { content: [{ type: 'text', text: message }], isError: true };
  }
}

const READ_ONLY = { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false } as const;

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
}
