// docs/specs/035-pdf-documents/comments.md "Import comments" (FDF read by LiveDoc's own bounded reader of PDF syntax),
// "Limits"; security.md "Abuse cases": nesting, strings and objects bounded, anything unreadable refused by name.
import { describe, expect, it } from 'vitest';
import { PDF_FDF_MAX_DEPTH, PDF_FDF_MAX_OBJECTS, PDF_FDF_MAX_STRING_BYTES } from '../limits';
import { readPdfSyntax, textOfBytes, type SyntaxValue } from './pdf-syntax-read';

const bytes = (text: string) => Uint8Array.from([...text].map((c) => c.charCodeAt(0)));
const read = (text: string) => readPdfSyntax(bytes(text));
const objectOne = (text: string): SyntaxValue => {
  const result = read(`1 0 obj\n${text}\nendobj`);
  if (!result.ok) throw new Error(result.refusal);
  return result.objects.get(1)!;
};
const stringText = (value: SyntaxValue) =>
  value.kind === 'string' ? String.fromCharCode(...value.bytes) : null;

describe('readPdfSyntax', () => {
  it('reads objects, a trailer and every kind of value', () => {
    const result = read(
      '%FDF-1.2\n%\xe2\xe3\xcf\xd3\n1 0 obj\n<</FDF <</Annots [2 0 R] /F (a.pdf)>> /N null /T true /Fa false>>\nendobj\n' +
        '2 0 obj [ -1.5 +2 .5 3. /A#20B <414> ] endobj\ntrailer\n<</Root 1 0 R>>\n%%EOF\n',
    );
    if (!result.ok) throw new Error(result.refusal);
    expect(result.trailer?.entries.get('Root')).toEqual({ kind: 'ref', object: 1, generation: 0 });
    const one = result.objects.get(1);
    expect(one?.kind === 'dict' && [...one.entries.keys()]).toEqual(['FDF', 'N', 'T', 'Fa']);
    expect(one?.kind === 'dict' && one.entries.get('T')).toEqual({ kind: 'bool', value: true });
    expect(result.objects.get(2)).toEqual({
      kind: 'array',
      items: [
        { kind: 'number', value: -1.5 },
        { kind: 'number', value: 2 },
        { kind: 'number', value: 0.5 },
        { kind: 'number', value: 3 },
        { kind: 'name', value: 'A B' },
        { kind: 'string', bytes: Uint8Array.of(0x41, 0x40) },
      ],
    });
  });

  it('reads a literal string’s escapes, nested brackets and line ends', () => {
    expect(
      stringText(objectOne('(a\\(b\\)\\\\ (in) \\101\\7\\n\\r\\t\\b\\f\\q x\\\ny\r\nz\\\r\nw)')),
    ).toBe('a(b)\\ (in) A\x07\n\r\t\b\fq xy\nzw');
  });

  it('steps past a stream’s body and a cross-reference', () => {
    const result = read(
      '1 0 obj <</Length 3>> stream\n)(]\nendstream endobj\nxref\n0 2\n0000000000 65535 f \ntrailer <</Size 2>>\n' +
        'startxref\n9\n%%EOF',
    );
    expect(result.ok && result.objects.get(1)?.kind).toBe('dict');
    expect(result.ok && result.trailer?.entries.get('Size')).toEqual({ kind: 'number', value: 2 });
    expect(read('xref\n0 1\n').ok).toBe(true);
  });

  it.each([
    ['an unterminated literal string', '1 0 obj (open endobj'],
    ['an unterminated hex string', '1 0 obj <41'],
    ['a hex string with a stray character', '1 0 obj <4z> endobj'],
    ['an unterminated array', '1 0 obj [1 2'],
    ['an unterminated dictionary', '1 0 obj <</A 1'],
    ['a dictionary key that is no name', '1 0 obj <<(A) 1>> endobj'],
    ['an object without endobj', '1 0 obj 1 2 obj'],
    ['an object without its generation', '1 obj 1 endobj'],
    ['a keyword it does not know', 'begin'],
    ['a number that is none', '1 0 obj 1.2.3 endobj'],
    ['a stream without its end', '1 0 obj <<>> stream\nabc'],
    ['a trailer that is no dictionary', 'trailer 1'],
    ['a startxref without its place', 'startxref x'],
    ['a cross-reference with a delimiter', 'xref (x)'],
    ['a word longer than any keyword', `1 0 obj ${'9'.repeat(100)} endobj`],
  ])('refuses %s', (_, text) => {
    expect(read(text)).toEqual({ ok: false, refusal: 'syntax' });
  });

  it('refuses arrays and dictionaries nested past its depth', () => {
    const deep = (n: number) => `1 0 obj ${'['.repeat(n)}${']'.repeat(n)} endobj`;
    expect(read(deep(PDF_FDF_MAX_DEPTH)).ok).toBe(true);
    expect(read(deep(PDF_FDF_MAX_DEPTH + 1))).toEqual({ ok: false, refusal: 'depth' });
    expect(read(`1 0 obj ${'<</A '.repeat(1000)}`)).toEqual({ ok: false, refusal: 'depth' });
  });

  it('refuses more objects than it reads', () => {
    const many = Array.from(
      { length: PDF_FDF_MAX_OBJECTS + 1 },
      (_, n) => `${n} 0 obj 1 endobj`,
    ).join('\n');
    expect(read(many)).toEqual({ ok: false, refusal: 'objects' });
  });

  it('refuses a string, a hex string or a name past its bound', () => {
    const long = 'a'.repeat(PDF_FDF_MAX_STRING_BYTES + 2);
    expect(read(`1 0 obj (${long}) endobj`)).toEqual({ ok: false, refusal: 'string' });
    expect(read(`1 0 obj <${long}${long}> endobj`)).toEqual({ ok: false, refusal: 'string' });
    expect(read(`1 0 obj /${long} endobj`)).toEqual({ ok: false, refusal: 'string' });
  });

  it('reads a number followed by others as numbers, not a reference', () => {
    expect(objectOne('[1 2 3]')).toEqual({
      kind: 'array',
      items: [1, 2, 3].map((value) => ({ kind: 'number', value })),
    });
    expect(objectOne('[1 0 R 4]')).toEqual({
      kind: 'array',
      items: [
        { kind: 'ref', object: 1, generation: 0 },
        { kind: 'number', value: 4 },
      ],
    });
  });
});

describe('textOfBytes', () => {
  it('reads UTF-16BE and UTF-8 by their marks, and PDFDocEncoding otherwise', () => {
    expect(textOfBytes(Uint8Array.of(0xfe, 0xff, 0x00, 0x48, 0x00, 0xe9))).toBe('Hé');
    expect(textOfBytes(Uint8Array.of(0xef, 0xbb, 0xbf, 0xc3, 0xa9))).toBe('é');
    expect(textOfBytes(Uint8Array.of(0x41, 0x80, 0x92, 0xa0, 0xe9, 0x18))).toBe('A•™€é˘');
  });
});
