import { describe, expect, it } from 'vitest';
import {
  DEFAULT_LOGIN_BRAND,
  LOGIN_SUBTITLE_MAX,
  LOGIN_TITLE_MAX,
  brandPatch,
  normalizeLoginBrand,
} from '../brand';

describe('normalizeLoginBrand', () => {
  it('sem linha no banco usa o texto padrão', () => {
    expect(normalizeLoginBrand(null)).toEqual(DEFAULT_LOGIN_BRAND);
    expect(normalizeLoginBrand(undefined)).toEqual(DEFAULT_LOGIN_BRAND);
  });

  it('usa o texto salvo, sem espaços nas pontas nem quebras de linha', () => {
    expect(normalizeLoginBrand({ login_title: '  Instituto  Ritchie ', login_subtitle: 'Bem-vindo\n de volta ' })).toEqual({
      title: 'Instituto Ritchie',
      subtitle: 'Bem-vindo de volta',
    });
  });

  it('título vazio volta ao padrão, mas a frase pode ficar vazia', () => {
    expect(normalizeLoginBrand({ login_title: '   ', login_subtitle: '' })).toEqual({
      title: DEFAULT_LOGIN_BRAND.title,
      subtitle: '',
    });
  });

  it('corta no limite e ignora valores que não são texto', () => {
    const out = normalizeLoginBrand({ login_title: 'a'.repeat(100), login_subtitle: 'b'.repeat(500) });
    expect(out.title).toHaveLength(LOGIN_TITLE_MAX);
    expect(out.subtitle).toHaveLength(LOGIN_SUBTITLE_MAX);
    expect(normalizeLoginBrand({ login_title: 42, login_subtitle: {} })).toEqual({
      title: DEFAULT_LOGIN_BRAND.title,
      subtitle: '',
    });
  });
});

describe('brandPatch', () => {
  it('recusa título vazio', () => {
    expect(brandPatch({ title: '  ', subtitle: 'x' })).toBeNull();
  });

  it('prepara os dois campos para gravar', () => {
    expect(brandPatch({ title: ' Meu CRM ', subtitle: ' Entre aqui. ' })).toEqual({
      login_title: 'Meu CRM',
      login_subtitle: 'Entre aqui.',
    });
  });
});
