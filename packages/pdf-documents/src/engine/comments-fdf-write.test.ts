// docs/specs/035-pdf-documents/comments.md "Export comments": FDF in PDF syntax, written in ASCII alone so it reads
// back the same; what ties an annotation to its PDF left out; security.md: no file can make the writing blow up.
import {
  PdfArray,
  PdfBool,
  PdfDict,
  PdfName,
  PdfNull,
  PdfNumber,
  PdfRef,
  PdfStream,
  PdfString,
  type PdfObject,
} from '@libpdf/core';
import { describe, expect, it } from 'vitest';
import { FDF_ANNOTATION_VALUES_MAX, FDF_VALUE_DEPTH, writeFdf } from './comments-fdf-write';
import { LIVEDOC_ENTRY } from './write-threads';

const written = (dict: PdfDict, resolve: (ref: PdfRef) => PdfObject | null = () => null) =>
  new TextDecoder().decode(writeFdf([{ page: 3, name: 'n', dict, irt: null }], 'a.pdf', resolve));

const objectTwo = (text: string) => text.split('\n')[5]!;

describe('writeFdf', () => {
  it('writes strings, names, numbers, booleans and arrays as PDF syntax in ASCII', () => {
    const text = written(
      PdfDict.of({
        Contents: PdfString.fromString('(a) \\ é\n'),
        'Odd name': PdfName.of('A/B#'),
        Third: PdfNumber.of(1 / 3),
        Whole: PdfNumber.of(-2),
        Wild: PdfNumber.of(Number.NaN),
        Open: PdfBool.of(true),
        Shut: PdfBool.of(false),
        List: PdfArray.of(PdfNumber.of(1.5), PdfNull.instance),
      }),
    );
    expect([...text].every((char) => char.charCodeAt(0) < 0x80)).toBe(true);
    expect(objectTwo(text)).toBe(
      '<</Contents (\\(a\\) \\\\ \\351\\012) ' +
        '/Odd#20name /A#2fB#23 /Third 0.3333 /Whole -2 /Wild 0 /Open true /Shut false /List [1.5 null] /Page 3>>',
    );
  });

  it("leaves out the page, pop-up, parent, appearance, structure and LiveDoc's entry, and null values", () => {
    const ref = PdfRef.of(9, 0);
    const text = written(
      PdfDict.of({
        P: ref,
        Popup: ref,
        Parent: ref,
        AP: PdfDict.of({ N: ref }),
        IRT: ref,
        StructParent: PdfNumber.of(4),
        Page: PdfNumber.of(7),
        [LIVEDOC_ENTRY]: PdfDict.of({ Comment: PdfString.fromString('c') }),
        Gone: ref,
        Kept: PdfName.of('Yes'),
      }),
    );
    expect(objectTwo(text)).toBe('<</Kept /Yes /Page 3>>');
  });

  it('follows a reference and writes its value in place, a stream as nothing', () => {
    const border = PdfRef.of(5, 0);
    const look = PdfRef.of(6, 0);
    const objects = new Map<number, PdfObject>([
      [5, PdfDict.of({ W: PdfNumber.of(2) })],
      [6, PdfStream.fromDict({}, new Uint8Array([1]))],
    ]);
    const text = written(
      PdfDict.of({ BS: border, RC: look }),
      (ref) => objects.get(ref.objectNumber) ?? null,
    );
    expect(objectTwo(text)).toBe('<</BS <</W 2>> /Page 3>>');
  });

  it('stops following references past its depth, so a loop ends', () => {
    const loop = PdfRef.of(5, 0);
    const objects = new Map<number, PdfObject>([[5, PdfArray.of(loop)]]);
    const text = written(
      PdfDict.of({ Loop: loop }),
      (ref) => objects.get(ref.objectNumber) ?? null,
    );
    expect(objectTwo(text)).toMatch(/^<<\/Loop (\[+)null\]+ \/Page 3>>$/);
    expect(objectTwo(text).split('[').length - 1).toBeLessThan(FDF_VALUE_DEPTH);
  });

  it('writes at most so many values of one annotation, the rest as null', () => {
    const wide = PdfRef.of(5, 0);
    const many = PdfArray.of(...Array.from({ length: 1000 }, () => wide));
    const objects = new Map<number, PdfObject>([[5, many]]);
    const text = written(
      PdfDict.of({ Wide: wide }),
      (ref) => objects.get(ref.objectNumber) ?? null,
    );
    // Past the budget each value is a bare null, and no array is opened: the writing stays near the budget.
    expect(objectTwo(text).length).toBeLessThan(FDF_ANNOTATION_VALUES_MAX * 10);
    expect(objectTwo(text)).toContain('null');
  });
});
