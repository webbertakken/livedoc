// docs/specs/035-pdf-documents/comments.md "Import comments": FDF read from its `%FDF-` header, the catalog's
// `/FDF /Annots` into the same records as XFDF; security.md "Abuse cases": a reference loop, a huge count, a value of
// the wrong kind are bounded or skipped, never followed for ever.
import { describe, expect, it } from 'vitest';
import { blankAnnotation } from '../comments-file';
import { isFdf, readFdf } from './comments-fdf-read';
import { PDF_IMPORT_COMMENTS_MAX, PDF_MAX_COORDINATE } from '../limits';

const fdf = (objects: string, root = '1 0 R') =>
  new TextEncoder().encode(`%FDF-1.2\n${objects}\ntrailer\n<</Root ${root}>>\n%%EOF\n`);
const catalog = (annots: string) => `1 0 obj\n<</FDF <</Annots [${annots}] /F (a.pdf)>>>>\nendobj`;
const read = (bytes: Uint8Array) => {
  const result = readFdf(bytes);
  if (!result.ok) throw new Error(result.refusal);
  return result;
};

describe('readFdf', () => {
  it('reads an annotation, its reply by its name or its object, and a grouped member', () => {
    const { annotations, skipped } = read(
      fdf(
        `${catalog('2 0 R 3 0 R 4 0 R 5 0 R')}
2 0 obj <</Type /Annot /Subtype /Highlight /Page 0 /Rect [72 700 180 730] /NM (h1) /T (Kim) /Contents (Check)
  /C [1 1 0] /CA 0.5 /F 4 /M (D:20261121140001Z) /CreationDate (D:20261121140000Z) /Subj (Highlight)
  /QuadPoints [72 730 180 730 72 700 180 700] /Popup 9 0 R /P 8 0 R>> endobj
3 0 obj <</Subtype /Text /Page 0 /Rect [0 0 1 1] /IRT 2 0 R /RT /R /Contents <FEFF00480069> /Name /Comment
  /State /Accepted /StateModel (Review)>> endobj
4 0 obj <</Subtype /Square /Page 1 /Rect [0 0 1 1] /IRT 2 0 R /RT /Group /IC [0.5] /BS <</W 2 /S /D /D [3 1]>>>> endobj
5 0 obj <</Subtype /Text /Page 0 /Rect [0 0 1 1] /IRT 4 0 R>> endobj`,
      ),
    );
    expect(skipped).toBe(0);
    expect(annotations).toEqual([
      {
        ...blankAnnotation('Highlight', 0, [72, 700, 180, 730]),
        name: 'h1',
        title: 'Kim',
        contents: 'Check',
        colour: [1, 1, 0],
        opacity: 0.5,
        flags: 4,
        modified: 'D:20261121140001Z',
        created: 'D:20261121140000Z',
        subject: 'Highlight',
        quads: [72, 730, 180, 730, 72, 700, 180, 700],
      },
      {
        ...blankAnnotation('Text', 0, [0, 0, 1, 1]),
        name: 'o:3',
        irt: 'h1',
        contents: 'Hi',
        icon: 'Comment',
        state: 'Accepted',
        stateModel: 'Review',
      },
      {
        ...blankAnnotation('Square', 1, [0, 0, 1, 1]),
        name: 'o:4',
        irt: 'h1',
        grouped: true,
        interior: [0.5],
        width: 2,
        style: 'D',
        dashes: [3, 1],
      },
      { ...blankAnnotation('Text', 0, [0, 0, 1, 1]), name: 'o:5', irt: 'o:4' },
    ]);
  });

  it("reads a mark's look: line, strokes, corners, text box, and a border's width the old way", () => {
    const { annotations } = read(
      fdf(
        `${catalog('2 0 R 3 0 R 4 0 R 5 0 R')}
2 0 obj <</Subtype /Line /Page 0 /Rect [0 0 1 1] /L [1 2 3 4] /LE [/None /OpenArrow] /Border [0 0 3]>> endobj
3 0 obj <</Subtype /Ink /Page 0 /Rect [0 0 1 1] /InkList [[1 2 3 4 5] [(x)] [6 7]]>> endobj
4 0 obj <</Subtype /Polygon /Page 0 /Rect [0 0 1 1] /Vertices [1 1 2 2 3 3] /C 6 0 R>> endobj
5 0 obj <</Subtype /FreeText /Page 0 /Rect [0 0 1 1] /Q 1 /DA (/Helv 12 Tf) /DS (font: x) /Rotate 90>> endobj
6 0 obj [0 0 0 1] endobj`,
      ),
    );
    const [line, ink, polygon, box] = annotations;
    expect(line).toMatchObject({ line: [1, 2, 3, 4], ends: ['None', 'OpenArrow'], width: 3 });
    expect(ink!.ink).toEqual([
      [1, 2, 3, 4],
      [6, 7],
    ]);
    expect(polygon).toMatchObject({ vertices: [1, 1, 2, 2, 3, 3], colour: [0, 0, 0, 1] });
    expect(box).toMatchObject({
      justification: 1,
      appearance: '/Helv 12 Tf',
      textStyle: 'font: x',
      rotation: 90,
    });
  });

  it('holds every number within a page’s reach, and reads a value of the wrong kind as none', () => {
    const [square] = read(
      fdf(
        `${catalog('2 0 R')}
2 0 obj <</Subtype /Square /Page 0 /Rect [0 0 999999999 1] /CA 7 /F -3 /T 5 /Q 9 /C [1 (x)] /LE [/A]>> endobj`,
      ),
    ).annotations;
    expect(square).toMatchObject({
      rect: [0, 0, PDF_MAX_COORDINATE, 1],
      opacity: 1,
      flags: 0,
      title: null,
      justification: null,
      colour: null,
      ends: null,
    });
  });

  it('finds the catalog without a trailer, and reads an annotation held inline', () => {
    const bytes = new TextEncoder().encode(
      '%FDF-1.2\n1 0 obj <</FDF <</Annots [<</Subtype /Square /Page 0 /Rect [0 0 1 1]>>]>>>> endobj',
    );
    expect(read(bytes).annotations).toEqual([blankAnnotation('Square', 0, [0, 0, 1, 1])]);
  });

  it('skips and counts what it cannot read: a kind it does not carry, no page, no box, a reference loop', () => {
    const { annotations, skipped } = read(
      fdf(
        `${catalog('2 0 R 3 0 R 4 0 R 5 0 R 6 0 R 7 0 R 8 0 R 99 0 R 10 0 R 11 0 R')}
2 0 obj <</Subtype /Sound /Page 0 /Rect [0 0 1 1]>> endobj
3 0 obj <</Subtype /Square /Rect [0 0 1 1]>> endobj
4 0 obj <</Subtype /Square /Page -1 /Rect [0 0 1 1]>> endobj
5 0 obj <</Subtype /Square /Page 0 /Rect [0 0 1]>> endobj
6 0 obj 7 0 R endobj
7 0 obj 6 0 R endobj
8 0 obj (no annotation) endobj
10 0 obj <</Subtype /Square /Page 0.5 /Rect [0 0 1 1]>> endobj
11 0 obj <</Subtype /Square /Page 0 /Rect [0 0 1 1]>> endobj`,
      ),
    );
    expect(annotations).toEqual([{ ...blankAnnotation('Square', 0, [0, 0, 1, 1]), name: 'o:11' }]);
    expect(skipped).toBe(9);
  });

  it('reads at most so many annotations, counting the rest', () => {
    const count = PDF_IMPORT_COMMENTS_MAX + 2;
    const inline = '<</Subtype /Square /Page 0 /Rect [0 0 1 1]>> '.repeat(count);
    const result = read(fdf(`1 0 obj <</FDF <</Annots [${inline}]>>>> endobj`));
    expect(result.annotations).toHaveLength(PDF_IMPORT_COMMENTS_MAX);
    expect(result.skipped).toBe(2);
  });

  it('refuses a file that is not FDF, cannot be read, or holds no annotation', () => {
    expect(readFdf(new TextEncoder().encode('%PDF-1.7'))).toEqual({ ok: false, refusal: 'format' });
    expect(readFdf(fdf('1 0 obj (open'))).toEqual({ ok: false, refusal: 'format' });
    expect(readFdf(fdf('1 0 obj <</FDF <<>>>> endobj'))).toEqual({ ok: false, refusal: 'empty' });
    expect(readFdf(fdf(catalog(''), '5 0 R'))).toEqual({ ok: false, refusal: 'empty' });
    expect(readFdf(fdf('1 0 obj <<>> endobj'))).toEqual({ ok: false, refusal: 'empty' });
    expect(readFdf(fdf(catalog('2 0 R')))).toEqual({ ok: false, refusal: 'empty' });
  });

  it('knows FDF by its header, white space aside', () => {
    expect(isFdf(new TextEncoder().encode('\n %FDF-1.2'))).toBe(true);
    expect(isFdf(new TextEncoder().encode('<xfdf'))).toBe(false);
  });
});
