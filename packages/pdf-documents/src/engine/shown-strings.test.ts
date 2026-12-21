// document-tools.md "Smallest, in the file": the strings a content stream shows, by the font each is shown in; literal
// and hexadecimal strings, escapes, arrays of `TJ`; `q` and `Q` saving the font; inline pictures and comments skipped.
import { describe, expect, it } from 'vitest';
import { shownStrings } from './shown-strings';

const read = (content: string) =>
  Object.fromEntries(
    [...shownStrings(Uint8Array.from(content, (c) => c.charCodeAt(0)))].map(([font, list]) => [
      font,
      list.map((bytes) => [...bytes]),
    ]),
  );

describe('shownStrings', () => {
  it('reads each string by the font set before it', () => {
    expect(read('BT /F1 12 Tf (ab) Tj /F2 9 Tf <0001 0002> Tj ET')).toEqual({
      F1: [[97, 98]],
      F2: [[0, 1, 0, 2]],
    });
  });

  it('reads every string of TJ, and of quote and double quote', () => {
    expect(read('BT /F 1 Tf [(a) -20 (b)] TJ (c) \' 1 2 (d) " ET')).toEqual({
      F: [[97], [98], [99], [100]],
    });
  });

  it('reads escapes and nested brackets in a literal string', () => {
    expect(read('/F 1 Tf (\\(x\\)\\101\\n(y)) Tj')).toEqual({
      F: [[40, 120, 41, 65, 10, 40, 121, 41]],
    });
  });

  it('brings the font back at Q', () => {
    expect(read('/A 1 Tf q /B 1 Tf (b) Tj Q (a) Tj')).toEqual({ A: [[97]], B: [[98]] });
  });

  it('steps over inline pictures, dictionaries and comments', () => {
    expect(
      read('/F 1 Tf BI /W 2 /H 1 ID \x00(Tj)\xff EI % (no) Tj\n/P <</MCID 3>> BDC (z) Tj EMC'),
    ).toEqual({ F: [[122]] });
  });

  it('counts nothing shown before a font is set', () => {
    expect(read('(a) Tj')).toEqual({});
  });
});
