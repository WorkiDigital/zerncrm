/** Automações por origem: o que o lead traz ao nascer decide o pipeline, as etiquetas e o responsável. */

export type AutomationOrigin = 'whatsapp_ad' | 'whatsapp_organic' | 'form' | 'instagram';

export interface LeadAutomation {
  id: string;
  name: string;
  origin: AutomationOrigin;
  /** Só para origem formulário: um formulário específico (nulo = qualquer). */
  form_id: string | null;
  tag_ids: string[];
  owner_id: string | null;
  /** Etapa (e portanto o pipeline) para onde o lead novo vai. */
  stage_id: string | null;
  enabled: boolean;
  created_at: string;
}

export const ORIGINS: AutomationOrigin[] = ['whatsapp_ad', 'whatsapp_organic', 'form', 'instagram'];

export const ORIGIN_LABEL: Record<AutomationOrigin, string> = {
  whatsapp_ad: 'WhatsApp de anúncio',
  whatsapp_organic: 'WhatsApp sem anúncio',
  form: 'Formulário da Meta',
  instagram: 'Instagram (Direct)',
};

export const ORIGIN_HINT: Record<AutomationOrigin, string> = {
  whatsapp_ad: 'O lead chegou com campanha, anúncio ou link de origem registrado.',
  whatsapp_organic: 'O lead escreveu no WhatsApp sem nenhum anúncio por trás.',
  form: 'O lead preencheu um formulário da Meta (com ou sem conversa no WhatsApp).',
  instagram: 'Conversa do Direct que a equipe enviou para o pipeline.',
};

/** Mesma regra do banco (`private.lead_origin`), para mostrar na tela de onde cada lead vem. */
export function leadOrigin(lead: {
  platform: string;
  conversation_id: string | null;
  source: { campaignName?: string; adId?: string; sourceUrl?: string; formId?: string } | null;
}): AutomationOrigin {
  if (lead.platform === 'instagram') return 'instagram';
  const s = lead.source ?? {};
  if (s.formId !== undefined || (lead.conversation_id ?? '').startsWith('form:')) return 'form';
  if (s.campaignName || s.adId || s.sourceUrl) return 'whatsapp_ad';
  return 'whatsapp_organic';
}

/** Uma regra só vale se faz alguma coisa: mover, etiquetar ou definir responsável. */
export function automationHasAction(
  rule: Pick<LeadAutomation, 'tag_ids' | 'owner_id'> & { stage_id?: string | null },
): boolean {
  return rule.tag_ids.length > 0 || rule.owner_id !== null || !!rule.stage_id;
}

/** Resumo em uma linha: "Formulário da Meta → etiquetas Quente, Turma SP · responsável Ana". */
export function automationSummary(
  rule: Pick<LeadAutomation, 'origin' | 'form_id' | 'tag_ids' | 'owner_id'> & { stage_id?: string | null },
  lookup: {
    tagName: (id: string) => string | null;
    ownerName: (id: string) => string | null;
    formName: (id: string) => string | null;
    stageName?: (id: string) => string | null;
  },
): string {
  const when =
    rule.origin === 'form' && rule.form_id
      ? `${ORIGIN_LABEL.form} (${lookup.formName(rule.form_id) ?? 'formulário escolhido'})`
      : ORIGIN_LABEL[rule.origin];
  const tags = rule.tag_ids.map((id) => lookup.tagName(id)).filter((n): n is string => n !== null);
  const parts: string[] = [];
  if (rule.stage_id) parts.push(`vai para ${lookup.stageName?.(rule.stage_id) ?? 'uma etapa removida'}`);
  if (tags.length > 0) parts.push(`${tags.length === 1 ? 'etiqueta' : 'etiquetas'} ${tags.join(', ')}`);
  if (rule.owner_id) parts.push(`responsável ${lookup.ownerName(rule.owner_id) ?? 'pessoa removida'}`);
  return `${when} → ${parts.length > 0 ? parts.join(' · ') : 'sem ação'}`;
}
