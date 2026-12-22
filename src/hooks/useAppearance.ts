'use client';

import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useMe } from '@/hooks/useCrm';
import { applyAppearance, DEFAULT_APPEARANCE, normalizeAppearance, type Appearance } from '@/lib/appearance';
import { createClient } from '@/lib/supabase/client';
import { getStoredTheme, setTheme, watchSystemTheme, type Theme } from '@/lib/theme';

const orgKey = ['crm', 'appearance', 'organization'] as const;
const profileKey = (id?: string) => ['crm', 'appearance', 'profile', id] as const;
const deviceKey = (id: string) => `zerncrm-appearance-device:${id}`;
const DEVICE_EVENT = 'zerncrm-device-appearance';

function readDevice(id?: string) {
  if (!id || typeof window === 'undefined') return null;
  try { return normalizeAppearance(JSON.parse(localStorage.getItem(deviceKey(id)) ?? 'null')); }
  catch { return null; }
}
function writeDevice(id: string, value: Appearance | null) {
  if (value) localStorage.setItem(deviceKey(id), JSON.stringify(value));
  else localStorage.removeItem(deviceKey(id));
  window.dispatchEvent(new Event(DEVICE_EVENT));
}

export function useAppearance() {
  const { data: me } = useMe();
  const id = me?.approved ? me.user_id : undefined;
  const [device, setDevice] = useState<Appearance | null>(null);
  useEffect(() => {
    const read = () => setDevice(readDevice(id));
    read();
    window.addEventListener(DEVICE_EVENT, read);
    window.addEventListener('storage', read);
    return () => { window.removeEventListener(DEVICE_EVENT, read); window.removeEventListener('storage', read); };
  }, [id]);
  const org = useQuery({
    queryKey: orgKey, enabled: !!id, staleTime: 60_000, retry: false, refetchOnWindowFocus: true,
    queryFn: async () => {
      const { data, error } = await createClient().from('appearance_settings').select('palette, custom_color').eq('id', true).single();
      if (error) throw new Error('Configuração de aparência da organização indisponível.');
      return normalizeAppearance(data) ?? DEFAULT_APPEARANCE;
    },
  });
  const profile = useQuery({
    queryKey: profileKey(id), enabled: !!id, staleTime: 60_000, retry: false,
    queryFn: async () => {
      const { data, error } = await createClient().from('user_appearance_settings').select('palette, custom_color').eq('user_id', id!).maybeSingle();
      if (error) throw new Error('Preferência de aparência indisponível.');
      return normalizeAppearance(data);
    },
  });
  // Device fallback is explicitly chosen only if the migration is unavailable.
  const databaseReady = !!id && org.isSuccess && profile.isSuccess;
  const effective = !id ? DEFAULT_APPEARANCE : databaseReady ? (profile.data ?? org.data ?? DEFAULT_APPEARANCE) : (device ?? org.data ?? DEFAULT_APPEARANCE);
  const qc = useQueryClient();
  const saveProfile = useMutation({
    mutationFn: async (value: Appearance | null) => {
      if (!id) throw new Error('Entre novamente no CRM.');
      if (!databaseReady) {
        if (org.isPending || profile.isPending) throw new Error('Aguarde o carregamento.');
        writeDevice(id, value);
        return { deviceOnly: true, value };
      }
      const db = createClient();
      const query = value
        ? db.from('user_appearance_settings').upsert({ user_id: id, ...value }).select('user_id')
        : db.from('user_appearance_settings').delete().eq('user_id', id).select('user_id');
      const { data, error } = await query;
      if (error || (value && !data?.length)) throw new Error('Não foi possível salvar a preferência.');
      try { writeDevice(id, null); } catch { /* cached preference is not authoritative */ }
      return { deviceOnly: false, value };
    },
    onSuccess: (r) => { if (!r.deviceOnly) qc.setQueryData(profileKey(id), r.value); },
  });
  const saveOrg = useMutation({
    mutationFn: async (value: Appearance) => {
      if (!databaseReady || me?.role !== 'admin') throw new Error('Só administradores com a configuração disponível podem alterar o padrão.');
      const { data, error } = await createClient().from('appearance_settings').update(value).eq('id', true).select('palette, custom_color');
      if (error || !data?.length) throw new Error('O padrão da organização não foi salvo.');
      return normalizeAppearance(data[0]) ?? DEFAULT_APPEARANCE;
    },
    onSuccess: (value) => qc.setQueryData(orgKey, value),
  });
  return { effective, organization: org.data ?? DEFAULT_APPEARANCE, profile: databaseReady ? profile.data ?? null : device, databaseReady,
    loading: !!id && (org.isPending || profile.isPending), unavailable: !!id && (org.isError || profile.isError),
    isAdmin: me?.role === 'admin' && !!id, saveProfile, saveOrg };
}

/** Theme is a device preference, shared by top navigation and appearance settings. */
export function useThemeMode() {
  const [mode, setMode] = useState<Theme>('system');
  const [dark, setDark] = useState(false);
  useEffect(() => {
    const sync = () => { setMode(getStoredTheme()); setDark(document.documentElement.classList.contains('dark')); };
    sync();
    const stop = watchSystemTheme(() => { if (getStoredTheme() === 'system') setTheme('system'); });
    const onStorage = () => setTheme(getStoredTheme());
    window.addEventListener('zerncrm-theme', sync);
    window.addEventListener('storage', onStorage);
    return () => { stop(); window.removeEventListener('zerncrm-theme', sync); window.removeEventListener('storage', onStorage); };
  }, []);
  return { mode, dark, selectMode: setTheme };
}

export function AppearanceRuntime() {
  const { effective } = useAppearance();
  const { dark } = useThemeMode();
  useEffect(() => { applyAppearance(effective, document.documentElement.classList.contains('dark')); }, [effective.palette, effective.custom_color, dark, effective]);
  return null;
}
