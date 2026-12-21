/**
 * Guarda por poucos segundos, na memória do servidor, que uma pessoa já foi conferida como aprovada.
 * Serve ao middleware, que roda em toda requisição (inclusive nas telas que consultam a cada 5 e 10 s).
 *
 * Regras de segurança:
 * - Só "aprovado" é guardado. Quem não está aprovado é conferido no banco a cada requisição, então
 *   a aprovação nova vale na hora.
 * - A chave é o id da pessoa já verificado pelo token de login, nunca algo que o visitante escolhe.
 * - Revogar alguém leva até `APPROVAL_TTL_MS` para valer no middleware. As rotas conferem de novo
 *   (`getAccess`) e o banco tem as regras de acesso (RLS), que sempre olham o estado real.
 * - Cada instância do servidor tem a sua memória; não há nada compartilhado nem gravado.
 */
export const APPROVAL_TTL_MS = 15_000;
const MAX_ENTRIES = 500;

const approvedUntil = new Map<string, number>();

/** A pessoa foi conferida como aprovada há menos de `APPROVAL_TTL_MS`? */
export function isRecentlyApproved(userId: string, now = Date.now()): boolean {
  const until = approvedUntil.get(userId);
  if (until === undefined) return false;
  if (until <= now) {
    approvedUntil.delete(userId);
    return false;
  }
  return true;
}

/** Anota que a pessoa acabou de ser conferida como aprovada. */
export function rememberApproved(userId: string, now = Date.now()): void {
  if (approvedUntil.size >= MAX_ENTRIES) {
    for (const [id, until] of approvedUntil) if (until <= now) approvedUntil.delete(id);
    // Ainda cheio de entradas válidas: esquece as mais antigas (o Map guarda a ordem de entrada).
    while (approvedUntil.size >= MAX_ENTRIES) {
      const oldest = approvedUntil.keys().next().value;
      if (oldest === undefined) break;
      approvedUntil.delete(oldest);
    }
  }
  approvedUntil.delete(userId);
  approvedUntil.set(userId, now + APPROVAL_TTL_MS);
}

/** Esquece a pessoa (ou todas): para testes e para quando se descobre que ela não é mais aprovada. */
export function forgetApproval(userId?: string): void {
  if (userId === undefined) approvedUntil.clear();
  else approvedUntil.delete(userId);
}

export function approvalCacheSize(): number {
  return approvedUntil.size;
}
