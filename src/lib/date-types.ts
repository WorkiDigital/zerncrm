import type { Lead } from '@/lib/crm-types';

/** Tipo da data marcada no lead (Call, Reunião, Evento...). Lista editável pelo administrador. */
export interface DateType {
  id: string;
  name: string;
  /** true = só o dia (evento); false = dia e hora. */
  date_only: boolean;
  position: number;
}

/** Tipo do lead; sem tipo salvo vale o primeiro da lista (o padrão, Call). */
export function resolveDateType(
  lead: Pick<Lead, 'date_type_id'>,
  types: DateType[],
): DateType | undefined {
  return types.find((t) => t.id === lead.date_type_id) ?? types[0];
}

/** Título do campo no painel do lead. */
export function dateFieldLabel(type: DateType | undefined): string {
  if (!type) return 'Data e hora';
  return `${type.date_only ? 'Data' : 'Data e hora'} · ${type.name}`;
}
