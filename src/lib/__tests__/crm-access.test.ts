import { describe, expect, it } from 'vitest';
import { canMove, canSend, canViewResults, memberName, restrictionSummary, seesAllLeads } from '../crm-access';

const member = (over = {}) => ({
  role: 'member' as const,
  approved: true,
  only_own_leads: false,
  can_send_messages: true,
  can_move_leads: true,
  can_view_results: true,
  ...over,
});

describe('permissões', () => {
  it('admin ignora as restrições', () => {
    const admin = member({ role: 'admin', only_own_leads: true, can_send_messages: false, can_move_leads: false, can_view_results: false });
    expect(canSend(admin) && canMove(admin) && canViewResults(admin) && seesAllLeads(admin)).toBe(true);
    expect(restrictionSummary(admin)).toEqual([]);
  });
  it('membro segue cada permissão', () => {
    expect(canSend(member({ can_send_messages: false }))).toBe(false);
    expect(canMove(member({ can_move_leads: false }))).toBe(false);
    expect(canViewResults(member({ can_view_results: false }))).toBe(false);
    expect(seesAllLeads(member({ only_own_leads: true }))).toBe(false);
    expect(canSend(member())).toBe(true);
  });
  it('quem não está aprovado ou não existe não pode nada', () => {
    expect(canSend(member({ approved: false }))).toBe(false);
    expect(canMove(null)).toBe(false);
    expect(canViewResults(undefined)).toBe(false);
    expect(seesAllLeads(null)).toBe(false);
  });
  it('linha antiga sem as colunas novas mantém o acesso', () => {
    expect(canSend({ role: 'member', approved: true })).toBe(true);
    expect(seesAllLeads({ role: 'member', approved: true })).toBe(true);
  });
  it('resume as restrições e escolhe o nome', () => {
    expect(restrictionSummary(member({ only_own_leads: true, can_view_results: false }))).toEqual([
      'só os próprios leads',
      'sem Resultados',
    ]);
    expect(memberName({ full_name: ' Ana ', email: 'a@x.com' })).toBe('Ana');
    expect(memberName({ full_name: null, email: 'ana.souza@x.com' })).toBe('ana.souza');
  });
});
