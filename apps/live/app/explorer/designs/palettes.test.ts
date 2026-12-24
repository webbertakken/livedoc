import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

// docs/specs/013-workspace/explorer-designs.md "Palettes": every ramp keeps the theme's rules, light and dark.
const DESIGNS = {
  daybook: './daybook/daybook.css',
  index: './index/index-design.css',
  lightbox: './lightbox/lightbox.css',
} as const;

const luminance = (hex: string) => {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = Number.parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
};
const contrast = (a: string, b: string) => {
  const [high, low] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (high! + 0.05) / (low! + 0.05);
};

function tokens(file: string, selector: string): Record<string, string> {
  const css = readFileSync(new URL(file, import.meta.url), 'utf8');
  const at = css.indexOf(`${selector} {`);
  const body = css.slice(at, css.indexOf('\n}', at));
  return Object.fromEntries(
    [...body.matchAll(/--(?:color-)?([\w-]+): (#[0-9a-f]{6});/g)].map((m) => [m[1]!, m[2]!]),
  );
}

const WHITE = '#ffffff';
/** [ink, ground, least] by token name; `white` is white. */
const LIGHT: [string, string, number][] = [
  ['slate-500', 'slate-50', 4.5],
  ['slate-600', 'slate-100', 4.5],
  ['slate-600', 'slate-200', 4.5],
  ['slate-500', 'white', 4.5],
  ['brand-700', 'white', 4.5],
  ['brand-700', 'brand-100', 4.5],
  ['brand-800', 'brand-100', 4.5],
  ['white', 'brand-700', 4.5],
  ['brand-500', 'white', 3],
  ['brand-500', 'slate-100', 3],
];
const DARK: [string, string, number][] = [
  ['slate-400', 'slate-900', 4.5],
  ['slate-400', 'slate-800', 4.5],
  ['slate-300', 'slate-800', 4.5],
  ['brand-300', 'slate-900', 4.5],
  ['brand-400', 'slate-800', 4.5],
  ['white', 'brand-600', 4.5],
  ['brand-500', 'slate-900', 3],
];

describe.each(Object.entries(DESIGNS))('%s', (design, file) => {
  const light = tokens(file, `:root[data-explorer-design='${design}']`);
  const dark = tokens(file, `.dark[data-explorer-design='${design}']`);
  const of = (set: Record<string, string>, name: string) => (name === 'white' ? WHITE : set[name]!);

  it.each(LIGHT)('light: %s on %s reads at %s to 1', (ink, ground, least) => {
    expect(contrast(of(light, ink), of(light, ground))).toBeGreaterThanOrEqual(least);
  });
  it.each(DARK)('dark: %s on %s reads at %s to 1', (ink, ground, least) => {
    expect(contrast(of(dark, ink), of(dark, ground))).toBeGreaterThanOrEqual(least);
  });
});

describe('daybook’s marks', () => {
  it('tell generated weeks from the page at 3 to 1', () => {
    const light = tokens(DESIGNS.daybook, ":root[data-explorer-design='daybook']");
    const dark = tokens(DESIGNS.daybook, ".dark[data-explorer-design='daybook']");
    expect(contrast(light['daybook-generated']!, light['slate-50']!)).toBeGreaterThanOrEqual(3);
    expect(contrast(dark['daybook-generated']!, dark['slate-900']!)).toBeGreaterThanOrEqual(3);
  });
});
