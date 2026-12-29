// A face named and flagged by its own weight and slant (docs/specs/035-pdf-documents/marks.md "In the file").
import { describe, expect, it } from 'vitest';
import { markFaceFiles } from '../testing/fixtures';
import { styledByWeight } from './face-style';
import { Sfnt, type SfntTables } from './sfnt';
import { woff2Tables } from './woff2';

const view = (bytes: Uint8Array) => new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);

/** A face's Windows name of `id`. */
function nameOf(tables: SfntTables, id: number): string | undefined {
  const name = tables.get('name')!;
  const data = view(name);
  for (let n = 0; n < data.getUint16(2); n += 1) {
    const at = 6 + n * 12;
    if (data.getUint16(at) !== 3 || data.getUint16(at + 6) !== id) continue;
    const from = data.getUint16(4) + data.getUint16(at + 10);
    return Array.from({ length: data.getUint16(at + 8) / 2 }, (_, c) =>
      String.fromCharCode(data.getUint16(from + c * 2)),
    ).join('');
  }
  return undefined;
}

const styleBits = (tables: SfntTables) => ({
  selection: view(tables.get('OS/2')!).getUint16(62) & 0x61,
  mac: view(tables.get('head')!).getUint16(44),
});

/** A face of these names, each on the given platform, its weight and `fsSelection` as said. */
function made(
  names: readonly (readonly [platform: number, id: number, text: string])[],
  weight = 400,
  selection = 0x40,
): SfntTables {
  const strings = names.map(([platform, , text]) =>
    [...text].flatMap((c) => (platform === 1 ? [c.charCodeAt(0)] : [0, c.charCodeAt(0)])),
  );
  const start = 6 + names.length * 12;
  const name = new Uint8Array(start + strings.flat().length);
  const data = view(name);
  data.setUint16(2, names.length);
  data.setUint16(4, start);
  let offset = 0;
  names.forEach(([platform, id], n) => {
    data.setUint16(6 + n * 12, platform);
    data.setUint16(6 + n * 12 + 6, id);
    data.setUint16(6 + n * 12 + 8, strings[n]!.length);
    data.setUint16(6 + n * 12 + 10, offset);
    name.set(strings[n]!, start + offset);
    offset += strings[n]!.length;
  });
  const os2 = new Uint8Array(96);
  view(os2).setUint16(4, weight);
  view(os2).setUint16(62, selection);
  return new Map([
    ['name', name],
    ['OS/2', os2],
    ['head', new Uint8Array(54)],
  ]);
}

describe('a face styled by its weight and slant', () => {
  // Fontsource 6 names a bold face Regular and a Hebrew one Thin; Roboto Serif 5 carries its optical size.
  it.each([
    ['noto-sans/files/noto-sans-latin-700-normal', 'Noto Sans', 'Bold', 'NotoSans-Bold'],
    ['arimo/files/arimo-latin-700-italic', 'Arimo', 'Bold Italic', 'Arimo-BoldItalic'],
    ['lora/files/lora-latin-400-italic', 'Lora', 'Italic', 'Lora-Italic'],
    [
      'roboto-serif/files/roboto-serif-latin-400-normal',
      'Roboto Serif',
      'Regular',
      'RobotoSerif-Regular',
    ],
    [
      'noto-sans-hebrew/files/noto-sans-hebrew-hebrew-400-normal',
      'Noto Sans Hebrew',
      'Regular',
      'NotoSansHebrew-Regular',
    ],
  ])('is how %s is read', async (face, family, style, postScript) => {
    const tables = await woff2Tables(await markFaceFiles(`${face}.woff2`));

    expect([1, 2, 4, 6].map((id) => nameOf(tables, id))).toEqual([
      family,
      style,
      `${family} ${style}`,
      postScript,
    ]);
    expect(Sfnt.metrics(tables).postScriptName).toBe(postScript);
    expect(styleBits(tables)).toEqual({
      selection:
        (style.includes('Bold') ? 0x20 : 0) |
        (style.includes('Italic') ? 0x01 : 0) |
        (style === 'Regular' ? 0x40 : 0),
      mac: (style.includes('Bold') ? 1 : 0) | (style.includes('Italic') ? 2 : 0),
    });
  });

  it('rewrites a Macintosh name in its own bytes, and leaves every other name', () => {
    const tables = styledByWeight(
      made(
        [
          [1, 2, 'Regular'],
          [3, 1, 'Comfortaa Light'],
          [3, 0, 'A copyright'],
        ],
        700,
      ),
    );

    expect([...tables.get('name')!].join()).toContain(
      [...'Bold'].map((c) => c.charCodeAt(0)).join(),
    );
    expect(nameOf(tables, 1)).toBe('Comfortaa');
    expect(nameOf(tables, 0)).toBe('A copyright');
  });

  it('leaves a face it cannot tell: no family name, a later name format, or a table missing', () => {
    const nameless = made([[3, 0, 'A copyright']]);
    const later = made([[3, 1, 'Lora']]);
    view(later.get('name')!).setUint16(0, 1);
    const bare = new Map([['name', made([]).get('name')!]]);

    for (const tables of [nameless, later, bare]) expect(styledByWeight(tables)).toBe(tables);
  });
});
