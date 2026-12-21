'use client';

import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { DEFAULT_LOGIN_BRAND, brandPatch, normalizeLoginBrand, type LoginBrand } from '@/lib/brand';
import { createClient } from '@/lib/supabase/client';

export const brandKeys = {
  login: ['crm', 'brand', 'login'] as const,
};

async function fetchLoginBrand(): Promise<LoginBrand> {
  const { data, error } = await createClient()
    .from('brand_settings')
    .select('login_title, login_subtitle')
    .maybeSingle();
  if (error) throw new Error('Não foi possível ler o texto da tela de entrada.');
  return normalizeLoginBrand(data);
}

/**
 * Texto da tela de entrada, para a própria tela de login (que roda antes do login, sem o cache
 * do app). `null` enquanto carrega; se não conseguir ler, cai no texto padrão para a tela nunca
 * ficar sem nome.
 */
export function useLoginBrand(): LoginBrand | null {
  const [brand, setBrand] = useState<LoginBrand | null>(null);
  useEffect(() => {
    let alive = true;
    fetchLoginBrand().then(
      (b) => alive && setBrand(b),
      () => alive && setBrand(DEFAULT_LOGIN_BRAND),
    );
    return () => {
      alive = false;
    };
  }, []);
  return brand;
}

/** Painel de Integrações: o texto atual, para o administrador editar. */
export function useLoginBrandSettings(enabled = true) {
  return useQuery({
    queryKey: brandKeys.login,
    enabled,
    staleTime: 30_000,
    queryFn: fetchLoginBrand,
  });
}

export function useSaveLoginBrand() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (input: LoginBrand): Promise<LoginBrand> => {
      const patch = brandPatch(input);
      if (!patch) throw new Error('Escreva um título.');
      const supabase = createClient();
      const { data: userData } = await supabase.auth.getUser();
      const { data, error } = await supabase
        .from('brand_settings')
        .update({ ...patch, updated_at: new Date().toISOString(), updated_by: userData.user?.id ?? null })
        .eq('id', true)
        .select('login_title, login_subtitle');
      if (error) throw new Error('Não foi possível salvar.');
      // A regra do banco não devolve erro para quem não é administrador: só não altera nada.
      const row = data?.[0];
      if (!row) throw new Error('Só o administrador pode mudar este texto.');
      return normalizeLoginBrand(row);
    },
    onSuccess: (saved) => qc.setQueryData(brandKeys.login, saved),
    onError: () => void qc.invalidateQueries({ queryKey: brandKeys.login }),
  });
}
