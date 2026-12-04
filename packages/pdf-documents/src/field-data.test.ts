// fields.md "Field data": a PDF's field values written as XFDF or FDF, each field once by its full name, nested by
// its parts; read back from either, a file's own nesting joined with dots; untrusted input read as data, bounded.
import { describe, expect, it } from 'vitest';
import { FieldData, type FieldDataEntry } from './field-data';
import { PDF_FIELD_VALUE_MAX_CHARS, PDF_MAX_FIELDS } from './limits';

const ENTRIES: readonly FieldDataEntry[] = [
  { name: 'applicant.given', value: 'Ada' },
  { name: 'applicant.city', value: 'Łódź (north)' },
  { name: 'agree', value: 'Yes', asName: true },
  { name: 'languages', value: ['English', 'Dutch'] },
  { name: 'notes', value: '' },
];

const text = (bytes: Uint8Array) => new TextDecoder().decode(bytes);

describe('FieldData.write', () => {
  it('writes XFDF in its namespace, naming the PDF, each field nested by its parts', () => {
    const xfdf = text(FieldData.write(ENTRIES, 'xfdf', 'Form & co.pdf'));
    expect(xfdf).toContain('<xfdf xmlns="http://ns.adobe.com/xfdf/" xml:space="preserve">');
    expect(xfdf).toContain('<f href="Form &amp; co.pdf"/>');
    expect(xfdf).toContain(
      '<field name="applicant"><field name="given"><value>Ada</value></field><field name="city"><value>Łódź (north)</value></field></field>',
    );
    expect(xfdf).toContain(
      '<field name="languages"><value>English</value><value>Dutch</value></field>',
    );
    expect(xfdf).toContain('<field name="notes"><value></value></field>');
  });

  it('writes FDF in ASCII alone: a button value as a name, other text as strings, nested as Kids', () => {
    const fdf = FieldData.write(ENTRIES, 'fdf', 'Form.pdf');
    expect([...fdf].every((byte) => byte < 0x80)).toBe(true);
    const written = text(fdf);
    expect(written.startsWith('%FDF-1.2\n')).toBe(true);
    expect(written).toContain('/F (Form.pdf)');
    expect(written).toContain(
      '<</T (applicant) /Kids [<</T (given) /V (Ada)>> <</T (city) /V <FEFF',
    );
    expect(written).toContain('<</T (agree) /V /Yes>>');
    expect(written).toContain('<</T (languages) /V [(English) (Dutch)]>>');
    expect(written).toContain('<</T (notes) /V ()>>');
  });
});

describe('FieldData.read', () => {
  it.each(['xfdf', 'fdf'] as const)('reads back what it writes as %s', (format) => {
    const read = FieldData.read(FieldData.write(ENTRIES, format, 'Form.pdf'));
    expect(read).toEqual({
      ok: true,
      entries: [
        { name: 'applicant.given', value: 'Ada' },
        { name: 'applicant.city', value: 'Łódź (north)' },
        { name: 'agree', value: 'Yes' },
        { name: 'languages', value: ['English', 'Dutch'] },
        { name: 'notes', value: '' },
      ],
    });
  });

  it('reads an XFDF that names a field by its full name, and one by reference objects in FDF', () => {
    const xfdf = new TextEncoder().encode(
      '<?xml version="1.0"?><xfdf xmlns="http://ns.adobe.com/xfdf/"><fields><field name="a.b"><value>1</value></field></fields></xfdf>',
    );
    expect(FieldData.read(xfdf)).toEqual({ ok: true, entries: [{ name: 'a.b', value: '1' }] });
    const fdf = new TextEncoder().encode(
      '%FDF-1.2\n1 0 obj\n<</FDF <</Fields 2 0 R>>>>\nendobj\n2 0 obj\n[3 0 R]\nendobj\n3 0 obj\n<</T (city) /V (Leiden)>>\nendobj\ntrailer\n<</Root 1 0 R>>\n%%EOF\n',
    );
    expect(FieldData.read(fdf)).toEqual({ ok: true, entries: [{ name: 'city', value: 'Leiden' }] });
  });

  it('refuses what is neither format, and a file that holds no field value', () => {
    expect(FieldData.read(new TextEncoder().encode('just words'))).toEqual({
      ok: false,
      refusal: 'format',
    });
    expect(
      FieldData.read(
        new TextEncoder().encode(
          '<xfdf xmlns="http://ns.adobe.com/xfdf/"><annots></annots></xfdf>',
        ),
      ),
    ).toEqual({ ok: false, refusal: 'empty' });
    expect(
      FieldData.read(
        new TextEncoder().encode(
          '%FDF-1.2\n1 0 obj\n<</FDF <<>>>>\nendobj\ntrailer\n<</Root 1 0 R>>',
        ),
      ),
    ).toEqual({ ok: false, refusal: 'empty' });
  });

  it('reads at most PDF_MAX_FIELDS values, each cut at the longest value a field holds', () => {
    const many = Array.from({ length: PDF_MAX_FIELDS + 5 }, (_, at) => ({
      name: `f${at}`,
      value: at === 0 ? 'x'.repeat(PDF_FIELD_VALUE_MAX_CHARS + 10) : 'v',
    }));
    const read = FieldData.read(FieldData.write(many, 'xfdf', 'Form.pdf'));
    if (!read.ok) throw new Error(read.refusal);
    expect(read.entries).toHaveLength(PDF_MAX_FIELDS);
    expect((read.entries[0]!.value as string).length).toBe(PDF_FIELD_VALUE_MAX_CHARS);
  });

  it('never follows a field nested past its depth, nor a loop of references', () => {
    const fdf = new TextEncoder().encode(
      '%FDF-1.2\n1 0 obj\n<</FDF <</Fields [2 0 R]>>>>\nendobj\n2 0 obj\n<</T (loop) /Kids [2 0 R]>>\nendobj\ntrailer\n<</Root 1 0 R>>\n',
    );
    expect(FieldData.read(fdf)).toEqual({ ok: false, refusal: 'empty' });
  });
});

describe('FieldData.read on hostile numbers', () => {
  it('refuses a long run of digits that is no number at once, never backtracking', () => {
    const word = `0${'00'.repeat(200_000)}.x`;
    const started = performance.now();
    const read = FieldData.read(
      new TextEncoder().encode(`%FDF-1.2\n1 0 obj\n<</FDF <</Fields [${word}]>>>>\nendobj\n`),
    );
    expect(read).toEqual({ ok: false, refusal: 'format' });
    expect(performance.now() - started).toBeLessThan(200);
  });
});
