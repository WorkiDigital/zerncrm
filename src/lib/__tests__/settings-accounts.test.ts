import { describe, expect, it } from 'vitest';
import { readSettings, serializeSettingsCookie, SETTINGS_COOKIE_NAME } from '../server/settings';
import type { Account } from '../types';

const wa = { _id: 'wa1', platform: 'whatsapp' } as Account;
const ig = { _id: 'ig1', platform: 'instagram' } as Account;
const accounts = [wa, ig];

/** Cabeçalho Cookie como o navegador manda, a partir do Set-Cookie que o servidor gerou. */
function cookieOf(selected: string[], known?: string[]): string {
  return serializeSettingsCookie(selected, known).split(';')[0];
}
function oldCookie(selected: string[]): string {
  return `${SETTINGS_COOKIE_NAME}=${encodeURIComponent(JSON.stringify({ selectedAccountIds: selected }))}`;
}

describe('readSettings', () => {
  it('sem cookie, marca todas as contas', () => {
    expect(readSettings({ accounts, cookieHeader: null }).selectedAccountIds).toEqual(['wa1', 'ig1']);
  });
  it('cookie antigo (sem lista de conhecidas) só com WhatsApp: o Instagram novo entra marcado', () => {
    expect(readSettings({ accounts, cookieHeader: oldCookie(['wa1']) }).selectedAccountIds).toEqual(['wa1', 'ig1']);
  });
  it('quem desmarcou o Instagram depois de salvar continua sem ele', () => {
    const cookie = cookieOf(['wa1'], ['wa1', 'ig1']);
    expect(readSettings({ accounts, cookieHeader: cookie }).selectedAccountIds).toEqual(['wa1']);
  });
  it('conta que o cookie nunca viu entra marcada', () => {
    const cookie = cookieOf(['wa1'], ['wa1']);
    expect(readSettings({ accounts, cookieHeader: cookie }).selectedAccountIds).toEqual(['wa1', 'ig1']);
  });
  it('ignora conta que não existe mais', () => {
    const cookie = cookieOf(['wa1', 'gone'], ['wa1', 'gone', 'ig1']);
    expect(readSettings({ accounts, cookieHeader: cookie }).selectedAccountIds).toEqual(['wa1']);
  });
});
