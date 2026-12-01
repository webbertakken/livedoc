// docs/specs/035-pdf-documents/comments.md "Export comments": the listed marks and their threads as XFDF or FDF, each
// annotation naming its page from 0 and its name, every reply its mark; popups and the PDF's ties left out.
import { PDF, PdfArray, PdfDict, PdfName, PdfNumber, PdfString } from '@libpdf/core';
import { attributeOf, childElements, parseXml, textContent } from '@livedoc/office-packages';
import { describe, expect, it } from 'vitest';
import { protectedPdf, reviewedPdf, textPdf } from '../testing/fixtures';
import { exportComments, exportedAnnotations } from './comments-export';
import { XFDF_NAMESPACE } from './comments-xfdf-write';

const decode = (bytes: Uint8Array) => new TextDecoder().decode(bytes);

const xfdfOf = (bytes: Uint8Array) => {
  const parsed = parseXml(decode(bytes));
  if (!parsed.ok) throw new Error('not XML');
  const [, annots] = childElements(parsed.root);
  return { root: parsed.root, annotations: childElements(annots!) };
};

const attribute = (element: { attributes: unknown }, local: string) =>
  attributeOf(element as Parameters<typeof attributeOf>[0], '', local);

describe('exportedAnnotations', () => {
  it('holds every comment kind of every page, popups and the like left out', async () => {
    const pdf = await PDF.load(await reviewedPdf());
    const names = exportedAnnotations(pdf, null).map((a) => [a.page, a.name, a.irt]);
    expect(names).toEqual([
      [0, 'h1', null],
      [0, 'r-late', 'h1'],
      [0, 'r-early', 'h1'],
      [0, 'h1-state', 'h1'],
      [0, 'box', null],
      [0, 'box2', null],
      [0, 'box2-reply', 'box2'],
      [0, expect.stringMatching(/^o:\d+$/), null],
      [0, 'member', 'h1'],
      [0, 'empty', null],
      [1, 'sq2', null],
    ]);
  });

  it('holds the marks asked for with every reply, state and member answering them', async () => {
    const pdf = await PDF.load(await reviewedPdf());
    const names = exportedAnnotations(pdf, new Set(['h1', 'sq2', 'r-late'])).map((a) => a.name);
    expect(names).toEqual(['h1', 'r-late', 'r-early', 'h1-state', 'member', 'sq2']);
  });

  it('holds a loop of replies whole where any of it is asked for', async () => {
    const pdf = PDF.create();
    const page = pdf.addPage({ width: 200, height: 200 });
    const one = pdf.register(
      PdfDict.of({
        Type: PdfName.of('Annot'),
        Subtype: PdfName.of('Text'),
        NM: PdfString.fromString('a'),
      }),
    );
    const two = pdf.register(
      PdfDict.of({
        Type: PdfName.of('Annot'),
        Subtype: PdfName.of('Text'),
        NM: PdfString.fromString('b'),
        IRT: one,
      }),
    );
    (pdf.getObject(one) as PdfDict).set('IRT', two);
    page.dict.set('Annots', PdfArray.of(one, two, PdfNumber.of(1)));
    expect(exportedAnnotations(pdf, new Set(['a'])).map((a) => [a.name, a.irt])).toEqual([
      ['a', 'b'],
      ['b', 'a'],
    ]);
  });
});

describe('exportComments as XFDF', () => {
  it('writes each annotation as its kind, with its page, name, author, words and what it answers', async () => {
    const file = (await exportComments(
      await reviewedPdf(),
      'xfdf',
      ['h1', 'sq2'],
      'Report.pdf',
      null,
    ))!;
    expect(file.count).toBe(6);
    const { root, annotations } = xfdfOf(file.bytes);
    expect(root.uri).toBe(XFDF_NAMESPACE);
    expect(attribute(childElements(root)[0]!, 'href')).toBe('Report.pdf');
    expect(annotations.map((a) => a.local)).toEqual([
      'highlight',
      'text',
      'text',
      'text',
      'square',
      'square',
    ]);
    const [highlight, late, , state, member, square] = annotations;
    expect(attribute(highlight!, 'page')).toBe('0');
    expect(attribute(highlight!, 'rect')).toBe('72,700,180,730');
    expect(attribute(highlight!, 'name')).toBe('h1');
    expect(attribute(highlight!, 'title')).toBe('Kim');
    expect(attribute(highlight!, 'creationdate')).toBe('D:20261121140001Z');
    expect(textContent(childElements(highlight!)[0]!)).toBe('Check this figure');
    expect(attribute(late!, 'inreplyto')).toBe('h1');
    expect(attribute(late!, 'replyType')).toBe('reply');
    expect(attribute(state!, 'state')).toBe('Accepted');
    expect(attribute(state!, 'statemodel')).toBe('Review');
    expect(attribute(member!, 'replyType')).toBe('group');
    expect(attribute(square!, 'page')).toBe('1');
  });

  it("writes a mark's look: colour, opacity, flags, border, points, strokes, corners and line ends", async () => {
    const pdf = await PDF.load(await textPdf(1));
    const [page] = pdf.getPages();
    const numbers = (...n: number[]) => PdfArray.of(...n.map((v) => PdfNumber.of(v)));
    const add = (entries: Record<string, never>) => {
      const ref = pdf.register(
        PdfDict.of({ Type: PdfName.of('Annot'), Rect: numbers(0, 0, 10.123456, 10), ...entries }),
      );
      const list = page!.dict.getArray('Annots');
      if (list) list.push(ref);
      else page!.dict.set('Annots', PdfArray.of(ref));
    };
    const name = PdfName.of.bind(PdfName);
    add({
      Subtype: name('Ink'),
      C: numbers(1, 0, 0),
      IC: numbers(0.5),
      CA: PdfNumber.of(0.5),
      F: PdfNumber.of(4 | 16),
      BS: PdfDict.of({ W: PdfNumber.of(2), S: name('D'), D: numbers(3, 1) }),
      InkList: PdfArray.of(numbers(1, 2, 3, 4), numbers(5, 6)),
    } as never);
    add({
      Subtype: name('Line'),
      C: numbers(0, 0, 0, 1),
      L: numbers(1, 2, 3, 4),
      LE: PdfArray.of(name('None'), name('OpenArrow')),
      Border: numbers(0, 0, 3),
    } as never);
    add({ Subtype: name('Polygon'), C: numbers(), Vertices: numbers(1, 1, 2, 2, 3, 3) } as never);
    add({
      Subtype: name('FreeText'),
      Q: PdfNumber.of(1),
      DA: PdfString.fromString('/Helv 12 Tf 0 g'),
      DS: PdfString.fromString('font: Helvetica 12pt'),
      Rotate: PdfNumber.of(90),
      Contents: PdfString.fromString('a < b & "c"'),
    } as never);
    add({ Subtype: name('Stamp'), Name: name('Approved'), CA: PdfNumber.of(1) } as never);
    add({ Subtype: name('Highlight'), QuadPoints: numbers(0, 10, 10, 10, 0, 0, 10, 0) } as never);
    const file = (await exportComments(await pdf.save(), 'xfdf', null, 'a.pdf', null))!;
    const [ink, line, polygon, box, stamp, highlight] = xfdfOf(file.bytes).annotations;
    expect(attribute(ink!, 'rect')).toBe('0,0,10.1235,10');
    expect(attribute(ink!, 'color')).toBe('#FF0000');
    expect(attribute(ink!, 'interior-color')).toBe('#808080');
    expect(attribute(ink!, 'opacity')).toBe('0.5');
    expect(attribute(ink!, 'flags')).toBe('print,norotate');
    expect(attribute(ink!, 'width')).toBe('2');
    expect(attribute(ink!, 'style')).toBe('dash');
    expect(attribute(ink!, 'dashes')).toBe('3,1');
    const gestures = childElements(childElements(ink!)[0]!).map(textContent);
    expect(gestures).toEqual(['1,2;3,4', '5,6']);
    expect(attribute(line!, 'color')).toBe('#000000');
    expect(attribute(line!, 'start')).toBe('1,2');
    expect(attribute(line!, 'end')).toBe('3,4');
    expect(attribute(line!, 'head')).toBe('None');
    expect(attribute(line!, 'tail')).toBe('OpenArrow');
    expect(attribute(line!, 'width')).toBe('3');
    expect(attribute(polygon!, 'color')).toBeUndefined();
    expect(textContent(childElements(polygon!)[0]!)).toBe('1,1;2,2;3,3');
    expect(attribute(box!, 'justification')).toBe('centered');
    expect(attribute(box!, 'rotation')).toBe('90');
    expect(childElements(box!).map((c) => [c.local, textContent(c)])).toEqual([
      ['contents', 'a < b & "c"'],
      ['defaultappearance', '/Helv 12 Tf 0 g'],
      ['defaultstyle', 'font: Helvetica 12pt'],
    ]);
    expect(attribute(stamp!, 'icon')).toBe('Approved');
    expect(attribute(stamp!, 'opacity')).toBeUndefined();
    expect(attribute(highlight!, 'coords')).toBe('0,10,10,10,0,0,10,0');
  });

  it('is an empty list where nothing is asked for, and null where the file cannot be read', async () => {
    const file = (await exportComments(await reviewedPdf(), 'xfdf', [], 'a.pdf', null))!;
    expect(file.count).toBe(0);
    expect(xfdfOf(file.bytes).annotations).toEqual([]);
    expect(await exportComments(new Uint8Array([1, 2]), 'xfdf', null, 'a.pdf', null)).toBeNull();
  });

  it('opens a protected file with its password, never without', async () => {
    const file = await protectedPdf({ userPassword: 'open sesame' });
    expect(await exportComments(file, 'xfdf', null, 'a.pdf', 'open sesame')).not.toBeNull();
    expect(await exportComments(file, 'xfdf', null, 'a.pdf', 'wrong')).toBeNull();
  });
});

describe('exportComments as FDF', () => {
  it('writes a catalog listing each annotation as its own object, naming its page and what it answers', async () => {
    const file = (await exportComments(
      await reviewedPdf(),
      'fdf',
      ['h1'],
      'Report (1).pdf',
      null,
    ))!;
    expect(file.count).toBe(5);
    const text = decode(file.bytes);
    expect(text.startsWith('%FDF-1.2\n')).toBe(true);
    expect(text).toContain(
      '1 0 obj\n<</FDF <</Annots [2 0 R 3 0 R 4 0 R 5 0 R 6 0 R] /F (Report \\(1\\).pdf)>>>>',
    );
    expect(text).toContain('/NM (h1)');
    expect(text).toMatch(/3 0 obj\n<<[^\n]*\/NM \(r-late\)[^\n]* \/IRT 2 0 R \/Page 0>>/);
    expect(text).not.toMatch(/\/P \d|\/Popup|\/AP /);
    expect(text.endsWith('trailer\n<</Root 1 0 R>>\n%%EOF\n')).toBe(true);
  });
});
