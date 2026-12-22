import { describe, expect, it } from 'vitest';
import { PALETTES, appearanceTokens, contrastRatio, normalizeAppearance, type Appearance } from '@/lib/appearance';

describe('CRM appearance', () => {
  const appearances: Appearance[] = [
    ...PALETTES.map(({ id }) => ({ palette: id, custom_color: null })),
    ...['#FFFFFF', '#000000', '#FF0000', '#00FF00', '#808080', '#FFFF00'].map((custom_color): Appearance => ({ palette: 'custom', custom_color })),
  ];
  it('accepts only supported palettes and valid hexadecimal colors', () => {
    expect(normalizeAppearance({ palette: 'gold', custom_color: '#000000' })).toEqual({ palette: 'gold', custom_color: null });
    expect(normalizeAppearance({ palette: 'custom', custom_color: '#123abc' })).toEqual({ palette: 'custom', custom_color: '#123ABC' });
    for (const color of ['red', '#123', 'url(bad)', null]) expect(normalizeAppearance({ palette: 'custom', custom_color: color })).toBeNull();
    expect(normalizeAppearance({ palette: 'unsupported' })).toBeNull();
  });
  it('preserves readable foreground contrast in every preset and extreme custom colors, both modes', () => {
    for (const appearance of appearances) {
      for (const dark of [false, true]) {
        const tokens = appearanceTokens(appearance, dark);
        const surface = dark ? '#202420' : '#FFFFFF';
        expect(contrastRatio(tokens['--brand-primary'], surface)).toBeGreaterThanOrEqual(4.5);
        expect(contrastRatio(tokens['--brand-primary'], tokens['--brand-selected'])).toBeGreaterThanOrEqual(4.5);
        expect(contrastRatio(tokens['--brand-primary'], tokens['--brand-primary-fg'])).toBeGreaterThanOrEqual(4.5);
        expect(contrastRatio(tokens['--brand-action'], tokens['--brand-action-fg'])).toBeGreaterThanOrEqual(4.5);
        expect(contrastRatio(tokens['--brand-mark'], surface)).toBeGreaterThanOrEqual(3);
      }
    }
  });
});
