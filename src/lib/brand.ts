export const LOGIN_TITLE_MAX = 40;
export const LOGIN_SUBTITLE_MAX = 120;

export const DEFAULT_LOGIN_TITLE = 'Zerncrm';
export const DEFAULT_LOGIN_SUBTITLE = 'Entre para ver os leads e as conversas.';

export interface LoginBrand {
  title: string;
  subtitle: string;
}

export const DEFAULT_LOGIN_BRAND: LoginBrand = {
  title: DEFAULT_LOGIN_TITLE,
  subtitle: DEFAULT_LOGIN_SUBTITLE,
};

/** Limpa o que veio do banco ou da tela: tira espaços das pontas, junta quebras de linha e corta no limite. */
function clean(value: unknown, max: number): string {
  if (typeof value !== 'string') return '';
  return value.replace(/\s+/g, ' ').trim().slice(0, max);
}

/** Título vazio volta ao padrão (a tela nunca fica sem nome); a frase pode ficar vazia de propósito. */
export function normalizeLoginBrand(raw: { login_title?: unknown; login_subtitle?: unknown } | null | undefined): LoginBrand {
  if (!raw) return DEFAULT_LOGIN_BRAND;
  return {
    title: clean(raw.login_title, LOGIN_TITLE_MAX) || DEFAULT_LOGIN_TITLE,
    subtitle: clean(raw.login_subtitle, LOGIN_SUBTITLE_MAX),
  };
}

/** Texto que o administrador digitou, pronto para gravar. `null` quando o título está vazio. */
export function brandPatch(input: LoginBrand): { login_title: string; login_subtitle: string } | null {
  const title = clean(input.title, LOGIN_TITLE_MAX);
  if (!title) return null;
  return { login_title: title, login_subtitle: clean(input.subtitle, LOGIN_SUBTITLE_MAX) };
}
