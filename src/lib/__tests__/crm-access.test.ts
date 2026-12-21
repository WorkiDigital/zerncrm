import { describe, expect, it } from 'vitest';
import {
  canMove,
  canSeeChannel,
  canSend,
  canViewResults,
  memberName,
  restrictionSummary,
  seesAllChannels,
  seesAllLeads,
} from '../crm-access';

const member = (over = {}) => ({
  role: 'member' as const,
  approved: true,
  only_own_leads: false,
  can_send_messages: true,
  can_move_leads: true,
  can_view_results: true,
  can_see_whatsapp: true,
  can_see_instagram: true,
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
      'sem Dashboard',
    ]);
    expect(memberName({ full_name: ' Ana ', email: 'a@x.com' })).toBe('Ana');
    expect(memberName({ full_name: null, email: 'ana.souza@x.com' })).toBe('ana.souza');
  });
});

describe('canais por pessoa', () => {
  it('padrão: vê WhatsApp e Instagram', () => {
    expect(canSeeChannel(member(), 'whatsapp')).toBe(true);
    expect(canSeeChannel(member(), 'instagram')).toBe(true);
    expect(seesAllChannels(member())).toBe(true);
  });
  it('cada canal liga e desliga sozinho', () => {
    const onlyWa = member({ can_see_instagram: false });
    expect(canSeeChannel(onlyWa, 'whatsapp')).toBe(true);
    expect(canSeeChannel(onlyWa, 'instagram')).toBe(false);
    expect(seesAllChannels(onlyWa)).toBe(false);
    const onlyIg = member({ can_see_whatsapp: false });
    expect(canSeeChannel(onlyIg, 'whatsapp')).toBe(false);
    expect(canSeeChannel(onlyIg, 'instagram')).toBe(true);
  });
  it('admin vê todos os canais, mesmo com as caixas desligadas', () => {
    const admin = member({ role: 'admin', can_see_whatsapp: false, can_see_instagram: false });
    expect(canSeeChannel(admin, 'whatsapp') && canSeeChannel(admin, 'instagram')).toBe(true);
    expect(restrictionSummary(admin)).toEqual([]);
  });
  it('canal que o CRM não mostra nunca é liberado a membro', () => {
    expect(canSeeChannel(member(), 'facebook')).toBe(false);
    expect(canSeeChannel(member(), undefined)).toBe(false);
  });
  it('quem não está aprovado ou não existe não vê canal nenhum', () => {
    expect(canSeeChannel(member({ approved: false }), 'whatsapp')).toBe(false);
    expect(canSeeChannel(null, 'instagram')).toBe(false);
  });
  it('linha antiga sem as colunas novas mantém os dois canais', () => {
    expect(canSeeChannel({ role: 'member', approved: true }, 'whatsapp')).toBe(true);
    expect(canSeeChannel({ role: 'member', approved: true }, 'instagram')).toBe(true);
  });
  it('resume os canais bloqueados', () => {
    expect(restrictionSummary(member({ can_see_instagram: false }))).toEqual(['sem Instagram']);
    expect(restrictionSummary(member({ can_see_whatsapp: false, can_see_instagram: false }))).toEqual([
      'sem WhatsApp',
      'sem Instagram',
    ]);
  });
});
