/** Brand palette, independent from the light/dark preference and semantic alert colors. */
export const PALETTES = [
  { id: 'gold', label: 'Dourado', colors: ['#B2924D', '#F4ECDA', '#282A25'] },
  { id: 'petrol', label: 'Azul petróleo', colors: ['#276D79', '#DCECEF', '#19363B'] },
  { id: 'blue', label: 'Azul clássico', colors: ['#3566B5', '#E4ECFA', '#263C62'] },
  { id: 'emerald', label: 'Verde esmeralda', colors: ['#24805D', '#DFF1E7', '#24473A'] },
  { id: 'violet', label: 'Violeta', colors: ['#7754B3', '#EBE5F7', '#392C52'] },
  { id: 'graphite', label: 'Grafite', colors: ['#4D596A', '#E7EAEE', '#272D34'] },
] as const;
export type PaletteId = (typeof PALETTES)[number]['id'] | 'custom';
export type Appearance = { palette: PaletteId; custom_color: string | null };
export const DEFAULT_APPEARANCE: Appearance = { palette: 'gold', custom_color: null };

export function normalizeAppearance(value: unknown): Appearance | null {
  if (!value || typeof value !== 'object') return null;
  const { palette, custom_color } = value as Partial<Appearance>;
  if (palette === 'custom') {
    return typeof custom_color === 'string' && /^#[0-9a-f]{6}$/i.test(custom_color) ? { palette, custom_color: custom_color.toUpperCase() } : null;
  }
  return PALETTES.some((p) => p.id === palette) ? { palette: palette as PaletteId, custom_color: null } : null;
}
export function paletteLabel(a: Appearance): string {
  return a.palette === 'custom' ? 'Personalizada' : PALETTES.find((p) => p.id === a.palette)?.label ?? 'Dourado';
}
function rgb(hex: string) {
  return [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
}
export function mixColors(a: string, b: string, t: number): string {
  const br = rgb(b);
  return '#' + rgb(a).map((x, i) => Math.round(x * (1 - t) + br[i] * t).toString(16).padStart(2, '0')).join('');
}
function luminance(hex: string): number {
  const c = rgb(hex).map((v) => v / 255).map((v) => v <= 0.04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4);
  return .2126 * c[0] + .7152 * c[1] + .0722 * c[2];
}
export function contrastRatio(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((a, b) => b - a);
  return (hi + .05) / (lo + .05);
}
function ensureContrast(color: string, against: string[], target: string, ratio = 4.5) {
  for (let i = 0; i <= 100; i += 2) {
    const candidate = mixColors(color, target, i / 100);
    if (against.every((bg) => contrastRatio(candidate, bg) >= ratio)) return candidate;
  }
  return target;
}
export function paletteColors(value: Appearance): [string, string, string] {
  const a = normalizeAppearance(value) ?? DEFAULT_APPEARANCE;
  if (a.palette === 'custom' && a.custom_color) return [a.custom_color, mixColors(a.custom_color, '#FFFFFF', .86), mixColors(a.custom_color, '#151A1B', .72)];
  return [...(PALETTES.find((p) => p.id === a.palette) ?? PALETTES[0]).colors];
}
export function appearanceTokens(value: Appearance, dark: boolean): Record<string, string> {
  const [brand, lightTint, ink] = paletteColors(value);
  const base = dark ? '#202420' : '#FFFFFF';
  const tint = dark ? mixColors(brand, base, .84) : lightTint;
  // A brand swatch can be nearly white or black. Contrast is computed for both
  // neutral and selected surfaces; status colors are not changed by themes.
  const primary = ensureContrast(brand, [base, tint, dark ? '#171A17' : '#F6F5F1'], dark ? '#FFFFFF' : '#000000');
  const action = dark ? primary : ensureContrast(ink, ['#FFFFFF'], '#000000');
  const line = dark ? mixColors(brand, base, .58) : mixColors(brand, '#FFFFFF', .57);
  return {
    '--brand-primary': primary,
    '--brand-primary-fg': contrastRatio(primary, '#FFFFFF') >= contrastRatio(primary, '#000000') ? '#FFFFFF' : '#000000',
    '--brand-mark': ensureContrast(brand, [base, tint], dark ? '#FFFFFF' : '#000000', 3),
    '--brand-selected': tint,
    '--brand-selected-border': line,
    '--brand-action': action,
    '--brand-action-fg': contrastRatio(action, '#FFFFFF') >= contrastRatio(action, '#000000') ? '#FFFFFF' : '#000000',
  };
}
export function applyAppearance(value: Appearance, dark: boolean) {
  if (typeof document === 'undefined') return;
  for (const [key, color] of Object.entries(appearanceTokens(value, dark))) document.documentElement.style.setProperty(key, color);
}
