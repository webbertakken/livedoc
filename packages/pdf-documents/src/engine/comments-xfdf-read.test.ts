// docs/specs/035-pdf-documents/comments.md "Import comments": XFDF read as XML in its own namespace, each annotation a
// bounded record; refused where it is not XFDF or holds none; security.md "Abuse cases": a hostile file is bounded.
import { describe, expect, it } from 'vitest';
import { blankAnnotation, XFDF_NAMESPACE } from '../comments-file';
import { boundedNumber, colourOf, flagsOf, numberList, readXfdf } from './comments-xfdf-read';
import { PDF_IMPORT_COMMENTS_MAX, PDF_MAX_COORDINATE, PDF_NAME_MAX_CHARS } from '../limits';

const xfdf = (annots: string, root = `xmlns="${XFDF_NAMESPACE}"`) =>
  `<?xml version="1.0" encoding="UTF-8"?><xfdf ${root} xml:space="preserve"><annots>${annots}</annots></xfdf>`;

const read = (annots: string) => {
  const result = readXfdf(xfdf(annots));
  if (!result.ok) throw new Error(result.refusal);
  return result;
};

describe('readXfdf', () => {
  it('reads a highlight, its reply and its state, as Acrobat writes them', () => {
    const { annotations, skipped } = read(
      '<highlight page="0" rect="72,700,180,730" color="#FFFF00" opacity="0.5" name="h1" title="Kim"' +
        ' subject="Highlight" date="D:20261121140001Z" creationdate="D:20261121140000Z" flags="print,norotate"' +
        ' coords="72,730,180,730,72,700,180,700"><contents>Check this figure</contents>' +
        '<popup page="0" rect="0,0,1,1"/></highlight>' +
        '<text page="0" rect="72,700,180,730" name="r1" inreplyto="h1" replyType="reply" icon="Comment"' +
        ' title="Lee"><contents>Fixed now</contents></text>' +
        '<text page="0" rect="72,700,180,730" name="s1" inreplyto="h1" state="Accepted" statemodel="Review"/>',
    );
    expect(skipped).toBe(0);
    expect(annotations).toEqual([
      {
        ...blankAnnotation('Highlight', 0, [72, 700, 180, 730]),
        name: 'h1',
        colour: [1, 1, 0],
        opacity: 0.5,
        flags: 4 | 16,
        title: 'Kim',
        subject: 'Highlight',
        contents: 'Check this figure',
        modified: 'D:20261121140001Z',
        created: 'D:20261121140000Z',
        quads: [72, 730, 180, 730, 72, 700, 180, 700],
      },
      {
        ...blankAnnotation('Text', 0, [72, 700, 180, 730]),
        name: 'r1',
        irt: 'h1',
        icon: 'Comment',
        title: 'Lee',
        contents: 'Fixed now',
      },
      {
        ...blankAnnotation('Text', 0, [72, 700, 180, 730]),
        name: 's1',
        irt: 'h1',
        state: 'Accepted',
        stateModel: 'Review',
      },
    ]);
  });

  it("reads a mark's look: line, strokes, corners, border, text box and group", () => {
    const { annotations } = read(
      '<line page="1" rect="0,0,10,10" start="1,2" end="3,4" head="None" tail="OpenArrow" width="2"' +
        ' style="dash" dashes="3,1" interior-color="#808080"/>' +
        '<ink page="0" rect="0,0,10,10"><inklist><gesture>1,2;3,4;5</gesture><gesture>x</gesture>' +
        '<gesture>6,7</gesture></inklist></ink>' +
        '<polygon page="0" rect="0,0,10,10"><vertices>1,1;2,2;3,3</vertices></polygon>' +
        '<freetext page="0" rect="0,0,10,10" justification="centered" rotation="90">' +
        '<defaultappearance>/Helv 12 Tf 0 g</defaultappearance><defaultstyle>font: Helvetica</defaultstyle>' +
        '<contents-richtext><body xmlns="http://www.w3.org/1999/xhtml"><p>Rich words</p></body></contents-richtext>' +
        '</freetext>' +
        '<square page="0" rect="0,0,10,10" inreplyto="h1" replyType="group" style="cloudy"/>',
    );
    const [line, ink, polygon, box, square] = annotations;
    expect(line).toMatchObject({
      kind: 'Line',
      page: 1,
      line: [1, 2, 3, 4],
      ends: ['None', 'OpenArrow'],
      width: 2,
      style: 'D',
      dashes: [3, 1],
      interior: [128 / 255, 128 / 255, 128 / 255],
    });
    expect(ink!.ink).toEqual([
      [1, 2, 3, 4],
      [6, 7],
    ]);
    expect(polygon!.vertices).toEqual([1, 1, 2, 2, 3, 3]);
    expect(box).toMatchObject({
      justification: 1,
      rotation: 90,
      appearance: '/Helv 12 Tf 0 g',
      textStyle: 'font: Helvetica',
      contents: 'Rich words',
    });
    expect(square).toMatchObject({ irt: 'h1', grouped: true, style: null });
  });

  it('skips and counts what it cannot read: a kind it does not carry, no page, no box', () => {
    const { annotations, skipped } = read(
      '<sound page="0" rect="0,0,1,1"/><fileattachment page="0" rect="0,0,1,1"/>' +
        '<square rect="0,0,1,1"/><square page="-1" rect="0,0,1,1"/><square page="1.5" rect="0,0,1,1"/>' +
        '<square page="0" rect="0,0,1"/><square page="0" rect="0,a,1,1"/>' +
        `<square xmlns="urn:other" page="0" rect="0,0,1,1"/><square page="0" rect="0,0,1,1"/>`,
    );
    expect(annotations).toHaveLength(1);
    expect(skipped).toBe(8);
  });

  it('refuses a file that is not XFDF, and one that holds no annotation', () => {
    expect(readXfdf('%FDF-1.2')).toEqual({ ok: false, refusal: 'format' });
    expect(readXfdf('<xfdf><annots/></xfdf>')).toEqual({ ok: false, refusal: 'format' });
    expect(readXfdf(xfdf('<square page="0" rect="0,0,1,1"/>', 'xmlns="urn:x"'))).toEqual({
      ok: false,
      refusal: 'format',
    });
    expect(readXfdf(xfdf(''))).toEqual({ ok: false, refusal: 'empty' });
    expect(readXfdf(xfdf('<caret page="0"/>'))).toEqual({ ok: false, refusal: 'empty' });
  });

  it('never resolves an entity: a file declaring any is refused', () => {
    const bomb =
      '<?xml version="1.0"?><!DOCTYPE x [<!ENTITY a "aaaaaaaaaa"><!ENTITY b "&a;&a;&a;&a;&a;">]>' +
      `<xfdf xmlns="${XFDF_NAMESPACE}"><annots><square page="0" rect="0,0,1,1"><contents>&b;</contents>` +
      '</square></annots></xfdf>';
    expect(readXfdf(bomb)).toEqual({ ok: false, refusal: 'format' });
  });

  it('reads at most so many annotations, counting the rest', () => {
    const one = '<square page="0" rect="0,0,1,1"/>';
    const result = read(one.repeat(PDF_IMPORT_COMMENTS_MAX + 3));
    expect(result.annotations).toHaveLength(PDF_IMPORT_COMMENTS_MAX);
    expect(result.skipped).toBe(3);
  });

  it('cuts every string at its bound', () => {
    const long = 'x'.repeat(PDF_NAME_MAX_CHARS + 5);
    const [square] = read(
      `<square page="0" rect="0,0,1,1" title="${long}" name="${long}"/>`,
    ).annotations;
    expect(square!.title).toHaveLength(PDF_NAME_MAX_CHARS);
    expect(square!.name).toHaveLength(PDF_NAME_MAX_CHARS);
  });
});

describe('the values XFDF writes', () => {
  it('holds numbers within a page’s reach', () => {
    expect(boundedNumber('1e300')).toBe(PDF_MAX_COORDINATE);
    expect(boundedNumber('-1e300')).toBe(-PDF_MAX_COORDINATE);
    expect(boundedNumber('Infinity')).toBeNull();
    expect(boundedNumber('NaN')).toBeNull();
    expect(boundedNumber(' ')).toBeNull();
    expect(boundedNumber(undefined)).toBeNull();
  });

  it('reads a list up to its bound, and none where a part is no number', () => {
    expect(numberList('1, 2;3 4', 3)).toEqual([1, 2, 3]);
    expect(numberList('1,x', 3)).toBeNull();
    expect(numberList(undefined, 3)).toBeNull();
  });

  it('reads a colour as #RRGGBB only, and flags by name', () => {
    expect(colourOf('#ff0000')).toEqual([1, 0, 0]);
    expect(colourOf('red')).toBeNull();
    expect(colourOf(undefined)).toBeNull();
    expect(flagsOf('Print, hidden,unknown')).toBe(4 | 2);
    expect(flagsOf(undefined)).toBe(0);
  });
});
