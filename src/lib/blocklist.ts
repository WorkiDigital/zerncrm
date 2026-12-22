import { phoneKey } from '@/lib/meta-capi';

/** Lista de bloqueio: telefone (phoneKey) -> momento da exclusão, em milissegundos. */
export type Blocklist = ReadonlyMap<string, number>;

/**
 * Um telefone excluído só fica escondido enquanto não houver atividade DEPOIS da exclusão.
 * Se a pessoa escrever de novo (ou preencher outro formulário), a conversa volta e vira lead novo.
 * Sem data de atividade válida, continua bloqueado (o lado seguro: não traz de volta por engano).
 */
export function isBlocked(blocked: Blocklist, phone: string | null | undefined, lastActivity: string | null | undefined): boolean {
  const key = phoneKey(phone);
  if (!key) return false;
  const deletedAt = blocked.get(key);
  if (deletedAt === undefined) return false;
  const at = lastActivity ? Date.parse(lastActivity) : NaN;
  return !(Number.isFinite(at) && at > deletedAt);
}
