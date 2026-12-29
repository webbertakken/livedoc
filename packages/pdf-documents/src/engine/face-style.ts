// A face named and flagged as its own weight and slant say (docs/specs/035-pdf-documents/marks.md "In the file"). A
// static face may keep the words of the variable font it was cut from (Fontsource 6 names a bold one Regular, and a
// Hebrew one Thin), while what writes it into a PDF, and what reads that PDF again, LiveDoc's too, takes a font's
// weight and slant from its name and style bits. Only the weight class and the italic bit are believed. Pure.
import type { SfntTables } from './sfnt';

/** `OS/2`'s weight class a face is bold from. */
const BOLD_WEIGHT = 600;
/** Where `OS/2` keeps the weight class and `fsSelection`, and `head` `macStyle`. */
const WEIGHT_CLASS = 4;
const SELECTION = 62;
const MAC_STYLE = 44;
/** `fsSelection`'s bits for italic, bold and regular; `macStyle`'s for bold and italic. */
const SELECTED_ITALIC = 0x01;
const SELECTED_BOLD = 0x20;
const SELECTED_REGULAR = 0x40;
const MAC_BOLD = 0x01;
const MAC_ITALIC = 0x02;

/** The names rewritten: family, subfamily, full name and PostScript name. */
const FAMILY = 1;
const SUBFAMILY = 2;
const FULL = 4;
const POSTSCRIPT = 6;
const WINDOWS = 3;

/** The words of a family's name that say a style, or an optical size (`20pt`), rather than name the family. */
const STYLE_WORDS = new Set(
  'Thin ExtraLight Light Regular Medium SemiBold Bold ExtraBold Black Italic'.split(' '),
);

const view = (bytes: Uint8Array) => new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);

function familyOf(name: string): string {
  const words = name.split(' ');
  const styles = (word: string) =>
    STYLE_WORDS.has(word) || (word.endsWith('pt') && Number.isInteger(Number(word.slice(0, -2))));
  while (words.length > 1 && styles(words.at(-1)!)) words.pop();
  return words.join(' ');
}

type NameRecord = { readonly key: Uint8Array; readonly id: number; readonly text: Uint8Array };

function nameRecords(name: Uint8Array): NameRecord[] {
  const data = view(name);
  const strings = data.getUint16(4);
  return Array.from({ length: data.getUint16(2) }, (_, n) => {
    const at = 6 + n * 12;
    const from = strings + data.getUint16(at + 10);
    return {
      // Platform, encoding, language and name id, kept as they are.
      key: name.subarray(at, at + 8),
      id: data.getUint16(at + 6),
      text: name.subarray(from, from + data.getUint16(at + 8)),
    };
  });
}

const platformOf = (record: NameRecord) => view(record.key).getUint16(0);

/** A string as a record's platform writes it: two bytes a character on Windows and Unicode, one on the Macintosh. */
function encoded(record: NameRecord, text: string): Uint8Array {
  const wide = platformOf(record) !== 1;
  const bytes = new Uint8Array(text.length * (wide ? 2 : 1));
  for (let n = 0; n < text.length; n += 1) {
    if (wide) view(bytes).setUint16(n * 2, text.charCodeAt(n));
    else bytes[n] = text.charCodeAt(n);
  }
  return bytes;
}

/** A `name` table of format 0 holding these records. */
function nameTable(records: readonly NameRecord[]): Uint8Array {
  const strings = 6 + records.length * 12;
  const bytes = new Uint8Array(records.reduce((sum, record) => sum + record.text.length, strings));
  const data = view(bytes);
  data.setUint16(2, records.length);
  data.setUint16(4, strings);
  let offset = 0;
  records.forEach((record, n) => {
    const at = 6 + n * 12;
    bytes.set(record.key, at);
    data.setUint16(at + 8, record.text.length);
    data.setUint16(at + 10, offset);
    bytes.set(record.text, strings + offset);
    offset += record.text.length;
  });
  return bytes;
}

/** `tables` with their names and style bits as the weight and slant say; as they were without all three tables. */
export function styledByWeight(tables: SfntTables): SfntTables {
  const [name, os2, head] = [tables.get('name'), tables.get('OS/2'), tables.get('head')];
  if (!name || !os2 || !head || view(name).getUint16(0) !== 0) return tables;
  const records = nameRecords(name);
  const family = records.find((r) => r.id === FAMILY && platformOf(r) === WINDOWS);
  if (!family) return tables;
  const familyName = familyOf(
    String.fromCharCode(
      ...Array.from({ length: family.text.length / 2 }, (_, n) =>
        view(family.text).getUint16(n * 2),
      ),
    ),
  );
  const bold = view(os2).getUint16(WEIGHT_CLASS) >= BOLD_WEIGHT;
  const italic = (view(os2).getUint16(SELECTION) & SELECTED_ITALIC) !== 0;
  const style = [bold ? 'Bold' : '', italic ? 'Italic' : ''].filter(Boolean).join(' ') || 'Regular';
  const names: Readonly<Record<number, string>> = {
    [FAMILY]: familyName,
    [SUBFAMILY]: style,
    [FULL]: `${familyName} ${style}`,
    [POSTSCRIPT]: `${familyName.replaceAll(' ', '')}-${style.replaceAll(' ', '')}`,
  };

  const selection = os2.slice();
  view(selection).setUint16(
    SELECTION,
    (view(os2).getUint16(SELECTION) & ~(SELECTED_BOLD | SELECTED_REGULAR)) |
      (bold ? SELECTED_BOLD : 0) |
      (bold || italic ? 0 : SELECTED_REGULAR),
  );
  const flagged = head.slice();
  view(flagged).setUint16(MAC_STYLE, (bold ? MAC_BOLD : 0) | (italic ? MAC_ITALIC : 0));
  const renamed = records.map((record) =>
    names[record.id] === undefined
      ? record
      : { ...record, text: encoded(record, names[record.id]!) },
  );
  return new Map(tables)
    .set('name', nameTable(renamed))
    .set('OS/2', selection)
    .set('head', flagged);
}
