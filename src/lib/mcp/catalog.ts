/**
 * O que o assistente (MCP) sabe fazer, em palavras de quem usa o CRM. É o que o painel de
 * Integrações e a tela de consentimento mostram. Um teste confere que esta lista bate com as
 * ferramentas registradas em `server.ts`, então ferramenta nova obriga a atualizar aqui.
 */
export type McpToolKind = 'read' | 'write' | 'send';

export interface McpToolInfo {
  /** Nome técnico da ferramenta no servidor MCP. */
  name: string;
  kind: McpToolKind;
  /** O que ela faz, em uma linha. */
  label: string;
  /** Quem pode usar, quando não é todo mundo. */
  who?: string;
}

export const MCP_TOOLS: McpToolInfo[] = [
  { name: 'visao_geral', kind: 'read', label: 'Ver os pipelines, as etapas e quantos leads há em cada uma' },
  { name: 'buscar_leads', kind: 'read', label: 'Buscar leads por nome, telefone, etapa, etiqueta ou responsável' },
  { name: 'ver_lead', kind: 'read', label: 'Abrir um lead: etapa, origem, respostas, etiquetas, notas e histórico' },
  { name: 'leads_que_precisam_de_atencao', kind: 'read', label: 'Listar quem está esperando resposta ou esfriando' },
  { name: 'metas_do_mes', kind: 'read', label: 'Ver as metas do mês', who: 'quem vê Resultados' },
  { name: 'resultados_do_periodo', kind: 'read', label: 'Ver os resultados de um período', who: 'quem vê Resultados' },
  { name: 'listar_fluxos', kind: 'read', label: 'Listar os fluxos e o que cada um já trouxe', who: 'administrador' },
  { name: 'ver_fluxo', kind: 'read', label: 'Abrir um fluxo e conferir o que falta', who: 'administrador' },
  { name: 'resultados_do_fluxo', kind: 'read', label: 'Ver quantas pessoas passaram em cada bloco', who: 'administrador' },
  { name: 'opcoes_para_fluxos', kind: 'read', label: 'Ver as contas, etapas, etiquetas e modelos que um fluxo pode usar', who: 'administrador' },
  { name: 'testar_fluxo', kind: 'read', label: 'Ensaiar a conversa de um fluxo, sem enviar nada', who: 'administrador' },
  { name: 'listar_modelos_whatsapp', kind: 'read', label: 'Ver os modelos do WhatsApp, a biblioteca da Meta e os rascunhos', who: 'administrador' },
  { name: 'mover_lead', kind: 'write', label: 'Mover um lead de etapa, com motivo e valor no ganho', who: 'quem pode mover leads' },
  { name: 'etiquetar_lead', kind: 'write', label: 'Colocar e tirar etiquetas de um lead' },
  { name: 'configurar_etiqueta', kind: 'write', label: 'Criar etiqueta, renomear ou trocar a cor' },
  { name: 'configurar_pipeline', kind: 'write', label: 'Criar ou renomear pipeline', who: 'administrador' },
  { name: 'configurar_etapa', kind: 'write', label: 'Criar etapa, renomear ou trocar a cor', who: 'administrador' },
  { name: 'devolver_ao_robo', kind: 'write', label: 'Devolver ao robô a conversa que a equipe assumiu' },
  { name: 'salvar_fluxo', kind: 'write', label: 'Criar um fluxo ou mudar o rascunho', who: 'administrador' },
  { name: 'tirar_fluxo_do_ar', kind: 'write', label: 'Tirar um fluxo do ar', who: 'administrador' },
  { name: 'salvar_modelo_whatsapp', kind: 'write', label: 'Criar ou mudar um rascunho de modelo do WhatsApp', who: 'administrador' },
  { name: 'enviar_mensagem', kind: 'send', label: 'Enviar um texto ao lead pelo WhatsApp ou Instagram', who: 'quem pode enviar mensagens' },
  { name: 'publicar_fluxo', kind: 'send', label: 'Publicar um fluxo, que passa a responder clientes', who: 'administrador' },
  { name: 'enviar_modelo_para_analise', kind: 'send', label: 'Mandar um modelo do WhatsApp para a Meta analisar', who: 'administrador' },
];

export const MCP_KIND_TITLE: Record<McpToolKind, string> = {
  read: 'Consultar',
  write: 'Alterar',
  send: 'Enviar e publicar',
};

/** O que o assistente não faz de jeito nenhum (não existe ferramenta para isso). */
export const MCP_NEVER = 'Excluir leads, etapas, pipelines, etiquetas ou fluxos, e ver ou mudar o que o seu login não permite.';

export interface McpSwitches {
  enabled: boolean;
  allow_write: boolean;
  allow_send: boolean;
}

/** Um grupo de ferramentas está valendo? A chave geral desliga todos. */
export function kindEnabled(kind: McpToolKind, s: McpSwitches): boolean {
  if (!s.enabled) return false;
  if (kind === 'write') return s.allow_write;
  if (kind === 'send') return s.allow_send;
  return true;
}

/** Resumo de uma linha do estado, para o selo do painel. */
export function switchesSummary(s: McpSwitches): { text: string; tone: 'off' | 'read' | 'write' | 'send' } {
  if (!s.enabled) return { text: 'Desligado', tone: 'off' };
  if (s.allow_send) return { text: s.allow_write ? 'Consulta, altera, envia e publica' : 'Consulta, envia e publica', tone: 'send' };
  if (s.allow_write) return { text: 'Consulta e altera', tone: 'write' };
  return { text: 'Só consulta', tone: 'read' };
}
