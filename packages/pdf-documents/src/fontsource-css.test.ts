// A Fontsource stylesheet read as its faces (docs/specs/035-pdf-documents/marks.md "Words in every script").
import { describe, expect, it } from 'vitest';
import { fontsourceFaces } from './fontsource-css';

const face = (name: string, range: string) =>
  `/* a comment or none */\n@font-face {\n  font-family: 'A';\n  src: url(./files/${name}.woff2) format(woff2);\n${range}}\n`;

describe('a Fontsource stylesheet', () => {
  it('names each face’s file and its unicode range, in its order', () => {
    const css =
      face('a-japanese-400-normal-2', '  unicode-range: U+4E00, U+4E02-4E03;\n') +
      face('a-latin-400-normal', '') +
      '@font-face { font-family: elsewhere; src: url(https://example.com/a.woff2); }';

    expect([...fontsourceFaces(css)]).toEqual([
      ['a-japanese-400-normal-2', 'U+4E00, U+4E02-4E03'],
      ['a-latin-400-normal', ''],
    ]);
  });
});
