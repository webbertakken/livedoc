import { describe, expect, it } from 'vitest';
import { contrastRatio } from './colour-math';
import { getBuiltInTheme, THEMES } from './themes';
import { PEN_INK } from './pen-colours';
import { defaultPageBackground, STEEL_GRADIENT, themeAccent } from './page-default-background';

// docs/specs/034-text-documents/migration.md "Pages mode removed".
describe("a new infographic page's background", () => {
  it("is the theme's Dusk gradient, dark enough that light ink reads on every built-in theme", () => {
    for (const t of THEMES) {
      const theme = getBuiltInTheme(t.id);
      const fill = defaultPageBackground(theme).fill!;
      expect(fill.kind).toBe('gradient');
      if (fill.kind !== 'gradient') continue;
      for (const tone of [fill.from, fill.to]) {
        expect(contrastRatio(PEN_INK.dark, tone), `${t.id} ${tone}`).toBeGreaterThanOrEqual(4.5);
      }
    }
  });

  it('starts a slide on Steel, light enough that dark ink reads at 7:1', () => {
    const fill = defaultPageBackground(getBuiltInTheme(undefined), 'slide').fill!;
    expect(fill).toMatchObject({ kind: 'gradient', ...STEEL_GRADIENT });
    for (const tone of [STEEL_GRADIENT.from, STEEL_GRADIENT.to])
      expect(contrastRatio(PEN_INK.light, tone)).toBeGreaterThanOrEqual(7);
  });

  it('follows the theme accent', () => {
    const a = defaultPageBackground({ elementStroke: '#dc2626' });
    const b = defaultPageBackground({ elementStroke: '#2563eb' });
    expect(a).not.toEqual(b);
    expect(themeAccent({ palette: [{ fill: '#fff', stroke: '#16a34a', text: '#000' }] })).toBe(
      '#16a34a',
    );
    expect(themeAccent({})).toBe('#0ea5e9');
  });
});
