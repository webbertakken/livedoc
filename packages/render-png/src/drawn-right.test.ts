import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { Sfnt } from '@livedoc/pdf-documents/sfnt';
import { drawnRight, LEGIBLE_PX } from './drawn-right';

// docs/specs/006-document/document-snapshots.md "Where the server leaves it to the browser", against the typeface itself.
const inter = Sfnt.characters(
  Sfnt.tables(readFileSync(new URL('../fonts/Inter-Regular.ttf', import.meta.url))),
);
const covers = (code: number) => inter.has(code);
const text = (words: string, size = 16) =>
  `<svg><text x="1" y="2" font-size="${size}">${words}</text></svg>`;

describe('drawnRight', () => {
  it('holds for what Inter draws: Latin, Greek, Cyrillic, arrows and ticks', () => {
    expect(drawnRight(text('Ship it → é ř Жук λ ✓ &amp; more'), 1, covers)).toBe(true);
  });

  it.each(['🚀', '日本語', 'こんにちは', 'مرحبا', 'שלום'])(
    'fails for %s, which Inter lacks',
    (words) => {
      expect(drawnRight(text(`Plan ${words}`), 1, covers)).toBe(false);
    },
  );

  it('lets a character go that is too small to read in the picture', () => {
    const scale = LEGIBLE_PX / 16;
    expect(drawnRight(text('🚀'), scale, covers)).toBe(false);
    expect(drawnRight(text('🚀'), scale * 0.99, covers)).toBe(true);
  });

  it('goes by the tallest run of a text, and takes one that names no size as read', () => {
    const runs = '<text font-size="8"><tspan font-size="40">🚀</tspan></text>';
    expect(drawnRight(runs, 0.2, covers)).toBe(false);
    expect(drawnRight('<text>🚀</text>', 0.01, covers)).toBe(false);
  });

  it('reads every text, not the first alone, and asks nothing of a character that draws nothing', () => {
    expect(drawnRight(text('one') + text('two 🚀'), 1, covers)).toBe(false);
    expect(drawnRight(text('a\u200d\ufe0f\u00a0\nb'), 1, covers)).toBe(true);
  });

  it('reads the words of a text, never its markup', () => {
    const named = '<text font-size="16" font-family="明朝"><tspan data-x="🚀">plain</tspan></text>';
    expect(drawnRight(named, 1, covers)).toBe(true);
  });

  it('ends at a text that never closes', () => {
    expect(drawnRight('<text font-size="16">🚀', 1, covers)).toBe(true);
  });

  it.each([
    ['png', true],
    ['jpeg', true],
    ['gif', true],
    ['svg+xml', true],
    ['webp', false],
    ['avif', false],
    ['pngish', false],
  ])('a picture in %s: %s', (type, right) => {
    const picture = `<image href="data:image/png;base64,AA"/><image href="data:image/${type};base64,AA"/>`;
    expect(drawnRight(picture, 1, covers)).toBe(right);
  });
});
