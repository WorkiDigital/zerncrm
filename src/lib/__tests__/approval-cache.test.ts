import { beforeEach, describe, expect, it } from 'vitest';
import {
  APPROVAL_TTL_MS,
  approvalCacheSize,
  forgetApproval,
  isRecentlyApproved,
  rememberApproved,
} from '../approval-cache';

beforeEach(() => forgetApproval());

describe('approval-cache', () => {
  it('quem nunca foi conferido não está guardado', () => {
    expect(isRecentlyApproved('u1')).toBe(false);
  });

  it('vale dentro do prazo e deixa de valer no prazo', () => {
    rememberApproved('u1', 1000);
    expect(isRecentlyApproved('u1', 1000)).toBe(true);
    expect(isRecentlyApproved('u1', 1000 + APPROVAL_TTL_MS - 1)).toBe(true);
    expect(isRecentlyApproved('u1', 1000 + APPROVAL_TTL_MS)).toBe(false);
  });

  it('o prazo é curto (no máximo 30 s)', () => {
    expect(APPROVAL_TTL_MS).toBeLessThanOrEqual(30_000);
  });

  it('uma pessoa não vale pela outra, e esquecer uma não esquece a outra', () => {
    rememberApproved('u1', 0);
    expect(isRecentlyApproved('u2', 0)).toBe(false);
    rememberApproved('u2', 0);
    forgetApproval('u1');
    expect(isRecentlyApproved('u1', 0)).toBe(false);
    expect(isRecentlyApproved('u2', 0)).toBe(true);
  });

  it('anotar de novo renova o prazo', () => {
    rememberApproved('u1', 0);
    rememberApproved('u1', APPROVAL_TTL_MS - 1);
    expect(isRecentlyApproved('u1', APPROVAL_TTL_MS + 1)).toBe(true);
  });

  it('a memória tem teto: não cresce sem limite e esquece as mais antigas', () => {
    for (let i = 0; i < 1200; i++) rememberApproved(`u${i}`, 0);
    expect(approvalCacheSize()).toBeLessThanOrEqual(500);
    expect(isRecentlyApproved('u1199', 0)).toBe(true);
    expect(isRecentlyApproved('u0', 0)).toBe(false);
  });

  it('antes de esquecer as válidas, limpa as vencidas', () => {
    for (let i = 0; i < 500; i++) rememberApproved(`old${i}`, 0);
    rememberApproved('novo', APPROVAL_TTL_MS + 1);
    expect(approvalCacheSize()).toBe(1);
    expect(isRecentlyApproved('novo', APPROVAL_TTL_MS + 1)).toBe(true);
  });
});
