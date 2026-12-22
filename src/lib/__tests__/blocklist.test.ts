import { describe, expect, it } from 'vitest';
import { isBlocked } from '../blocklist';

const deletedAt = Date.parse('2026-12-21T15:56:00Z');
const blocked = new Map([['8592494552', deletedAt]]);

describe('isBlocked', () => {
  it('conversa sem atividade depois da exclusão continua escondida', () => {
    expect(isBlocked(blocked, '+558592494552', '2026-12-21T15:50:00Z')).toBe(true);
  });
  it('mensagem nova depois da exclusão traz a conversa de volta', () => {
    expect(isBlocked(blocked, '+558592494552', '2026-12-22T01:14:42.799Z')).toBe(false);
  });
  it('mensagem no mesmo instante da exclusão ainda não conta como nova', () => {
    expect(isBlocked(blocked, '+558592494552', '2026-12-21T15:56:00Z')).toBe(true);
  });
  it('sem data de atividade, continua bloqueado', () => {
    expect(isBlocked(blocked, '+558592494552', null)).toBe(true);
    expect(isBlocked(blocked, '+558592494552', 'lixo')).toBe(true);
  });
  it('telefone que não está na lista nunca é bloqueado', () => {
    expect(isBlocked(blocked, '+5511999999999', '2020-01-01T00:00:00Z')).toBe(false);
    expect(isBlocked(blocked, null, '2020-01-01T00:00:00Z')).toBe(false);
  });
  it('escreve o telefone de outros jeitos e acha a mesma chave', () => {
    expect(isBlocked(blocked, '85992494552', '2026-12-21T10:00:00Z')).toBe(true);
    expect(isBlocked(blocked, '5585992494552', '2026-12-21T10:00:00Z')).toBe(true);
  });
});
