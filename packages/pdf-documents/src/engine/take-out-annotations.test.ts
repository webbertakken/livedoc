// files-print-and-sync.md "Taken out of the file": an annotation taken out is named by nothing in the file, and the
// structure tree, the lists and the marks around it are whole without it.
import { PdfArray, PdfDict, PdfNumber, PdfString, type PDF, type PdfObject } from '@libpdf/core';
import { describe, expect, it } from 'vitest';
import { hidingPage } from '../testing/hidden-ways';
import { resolved } from './page-content';
import {
  annotationsHeld,
  describeMarks,
  takeOutAnnotations,
  unlistedMarks,
} from './take-out-annotations';
import { openWriter } from './writer';

const PLACE = '/Rect [20 240 60 260] /P 3 0 R';
const note = (entries = '') => `<< /Type /Annot /Subtype /Text ${PLACE} ${entries} >>`;
const highlight = (entries = '') => `<< /Type /Annot /Subtype /Highlight ${PLACE} ${entries} >>`;
const objr = (object: number) => `<< /Type /OBJR /Obj ${object} 0 R /Pg 3 0 R >>`;

/** A page whose annotations are objects 6 and on, with the objects after them; the tree's root is `tree`. */
async function opened(
  annots: string,
  more: readonly string[],
  { tree, catalogue = '', page = '' }: { tree?: number; catalogue?: string; page?: string } = {},
): Promise<PDF> {
  const pdf = await openWriter(
    hidingPage('', {
      annots,
      more,
      page,
      catalogue: `${catalogue} ${tree ? `/StructTreeRoot ${tree} 0 R` : ''}`,
    }),
    null,
  );
  if (!pdf) throw new Error('the file did not open');
  return pdf;
}

/** Object `number` of the file, a dictionary. */
function at(pdf: PDF, value: PdfObject | undefined): PdfDict {
  const read = resolved(pdf, value);
  if (!(read instanceof PdfDict)) throw new Error('not a dictionary');
  return read;
}

function listAt(pdf: PDF, value: PdfObject | undefined): PdfObject[] {
  const read = resolved(pdf, value);
  if (!(read instanceof PdfArray)) throw new Error('not a list');
  return read.toArray();
}

const listed = (pdf: PDF): PdfDict[] =>
  listAt(pdf, pdf.getPage(0)!.dict.get('Annots')).map((each) => at(pdf, each));

const root = (pdf: PDF) => at(pdf, pdf.getCatalog().get('StructTreeRoot'));
const kinds = (dicts: Iterable<PdfDict>) =>
  [...dicts].map((dict) => dict.getName('Subtype')?.value);

describe('taking annotations out', () => {
  it('takes the pop-up and the replies of each, and the replies to those', async () => {
    const pdf = await opened('6 0 R 7 0 R 8 0 R 9 0 R 10 0 R', [
      highlight('/Popup 7 0 R'),
      `<< /Type /Annot /Subtype /Popup ${PLACE} /Parent 6 0 R >>`,
      note('/IRT 6 0 R'),
      note('/IRT 8 0 R /RT /R'),
      note(),
    ]);
    const [mark] = listed(pdf);

    const gone = takeOutAnnotations(pdf, [mark!]);

    expect(kinds(gone).toSorted()).toEqual(['Highlight', 'Popup', 'Text', 'Text']);
    expect(listed(pdf)).toHaveLength(1);
  });

  it('leaves a mark grouped with one standing by itself', async () => {
    const pdf = await opened('6 0 R 7 0 R', [note(), highlight('/IRT 6 0 R /RT /Group')]);
    const [taken, grouped] = listed(pdf);

    takeOutAnnotations(pdf, [taken!]);

    expect(listed(pdf)).toEqual([grouped]);
    expect(grouped!.has('IRT') || grouped!.has('RT')).toBe(false);
  });

  it('changes nothing where nothing leaves', async () => {
    const pdf = await opened('6 0 R', [note()]);
    expect(takeOutAnnotations(pdf, []).size).toBe(0);
    expect(listed(pdf)).toHaveLength(1);
  });

  it('keeps an action that showed one, which shows nothing then, and what follows it', async () => {
    const pdf = await opened('6 0 R', [note()], {
      catalogue: '/OpenAction << /S /Hide /T 6 0 R /Next << /S /Named /N /NextPage >> >>',
    });

    takeOutAnnotations(pdf, listed(pdf));

    const action = at(pdf, pdf.getCatalog().get('OpenAction'));
    expect(listAt(pdf, action.get('T'))).toEqual([]);
    expect(at(pdf, action.get('Next')).getName('N')?.value).toBe('NextPage');
  });

  it('takes a tag that held nothing else, its entries in the trees with it, and moves no other', async () => {
    const pdf = await opened(
      '6 0 R',
      [
        note('/StructParent 1'),
        '<< /Type /StructTreeRoot /K 8 0 R /ParentTree << /Nums [0 [9 0 R null 9 0 R] 1 10 0 R] >> /IDTree << /Names [(a) 9 0 R (n) 10 0 R (z) 9 0 R] >> >>',
        '<< /Type /StructElem /S /Document /P 7 0 R /K [9 0 R 10 0 R] >>',
        '<< /Type /StructElem /S /P /P 8 0 R /Pg 3 0 R /K [0 2] /Ref [10 0 R] >>',
        `<< /Type /StructElem /S /Annot /P 8 0 R /Alt (Said) /K [${objr(6)}] >>`,
      ],
      { tree: 7, page: '/StructParents 0' },
    );

    takeOutAnnotations(pdf, listed(pdf));

    const document = at(pdf, root(pdf).get('K'));
    const [paragraph, ...others] = listAt(pdf, document.get('K'));
    expect(others).toEqual([]);
    const parents = listAt(pdf, at(pdf, root(pdf).get('ParentTree')).get('Nums'));
    expect(parents).toHaveLength(2);
    expect(listAt(pdf, parents[1])).toHaveLength(3);
    const names = listAt(pdf, at(pdf, root(pdf).get('IDTree')).get('Names'));
    expect(names.map((each) => (each instanceof PdfString ? each.asString() : 'P'))).toEqual([
      'a',
      'P',
      'z',
      'P',
    ]);
    expect(listAt(pdf, at(pdf, paragraph).get('Ref'))).toEqual([]);
  });

  it('keeps a table’s cell in its row though it held a note alone, its role by its own name or mapped', async () => {
    const pdf = await opened(
      '6 0 R 7 0 R',
      [
        note(),
        note(),
        '<< /Type /StructTreeRoot /K 9 0 R /RoleMap << /Cell /TD >> >>',
        '<< /Type /StructElem /S /TR /P 8 0 R /K [10 0 R 11 0 R] >>',
        `<< /Type /StructElem /S /TD /P 9 0 R /ActualText (Said) /K ${objr(6)} >>`,
        `<< /Type /StructElem /S /Cell /P 9 0 R /K [${objr(7)}] >>`,
      ],
      { tree: 8 },
    );

    takeOutAnnotations(pdf, listed(pdf));

    const cells = listAt(pdf, at(pdf, root(pdf).get('K')).get('K')).map((each) => at(pdf, each));
    expect(cells.map((cell) => cell.getName('S')?.value)).toEqual(['TD', 'Cell']);
    expect(cells[0]!.has('ActualText')).toBe(false);
  });

  it('takes a comment’s words from the tags round it, and leaves what else they say', async () => {
    const pdf = await opened(
      '6 0 R',
      [
        note('/Contents (Too dear)'),
        '<< /Type /StructTreeRoot /K 8 0 R >>',
        '<< /Type /StructElem /S /Sect /P 7 0 R /Alt (Too dear) /T (Prices: Too dear) /ActualText (Prices) /K 9 0 R >>',
        `<< /Type /StructElem /S /P /P 8 0 R /Pg 3 0 R /Alt (Another thing) /K [0 ${objr(6)}] >>`,
      ],
      { tree: 7 },
    );

    takeOutAnnotations(pdf, listed(pdf));

    const section = at(pdf, root(pdf).get('K'));
    expect(section.has('Alt')).toBe(false);
    expect(section.getString('T')?.asString()).toBe('Prices:');
    expect(section.getString('ActualText')?.asString()).toBe('Prices');
    // The paragraph named the note itself: its words may have been the note's.
    const paragraph = at(pdf, section.get('K'));
    expect(paragraph.has('Alt')).toBe(false);
    expect(listAt(pdf, paragraph.get('K'))).toHaveLength(1);
  });

  it('leaves the words of a link’s tag, which speak for the text it stood on', async () => {
    const pdf = await opened(
      '6 0 R',
      [
        `<< /Type /Annot /Subtype /Link ${PLACE} /Contents (The rules) >>`,
        '<< /Type /StructTreeRoot /K 8 0 R >>',
        `<< /Type /StructElem /S /Link /P 7 0 R /Pg 3 0 R /Alt (The rules) /K [0 ${objr(6)}] >>`,
      ],
      { tree: 7 },
    );

    takeOutAnnotations(pdf, listed(pdf));

    expect(at(pdf, root(pdf).get('K')).getString('Alt')?.asString()).toBe('The rules');
  });

  it('finds the marks a file still names and no page lists, never a field or a link', async () => {
    const pdf = await opened(
      '6 0 R',
      [
        note(),
        highlight(),
        `<< /Subtype /Square ${PLACE} >>`,
        `<< /Type /Annot /Subtype /Link ${PLACE} >>`,
        '<< /Subtype /Square /Name (No annotation) >>',
      ],
      { catalogue: '/Held [6 0 R 7 0 R 8 0 R 9 0 R 10 0 R]' },
    );
    expect(kinds(unlistedMarks(annotationsHeld(pdf))).toSorted()).toEqual(['Highlight', 'Square']);
  });
});

describe('describing marks', () => {
  const described = async (kids: string, tag = '') => {
    const pdf = await opened(
      '6 0 R',
      [
        highlight('/StructParent 1'),
        '<< /Type /StructTreeRoot /K 8 0 R /ParentTree << /Nums [0 [8 0 R] 1 8 0 R] >> >>',
        `<< /Type /StructElem /S /Annot /P 7 0 R /Pg 3 0 R /T (Said) ${tag} /K ${kids} >>`,
      ],
      { tree: 7 },
    );
    const words = describeMarks(pdf, new Map([[listed(pdf)[0]!, ['Said']]]));
    return { pdf, words, element: at(pdf, root(pdf).get('K')) };
  };

  it('has a mark’s tag say its kind in place of its words', async () => {
    const { words, element } = await described(objr(6), '/Alt (Said)');
    expect(words).toEqual(['Highlight']);
    expect(element.getString('Alt')?.asString()).toBe('Highlight');
    expect(element.has('T')).toBe(false);
  });

  it('gives a mark a tag of its own where its tag holds the marked text too', async () => {
    const { pdf, words, element } = await described(`[0 ${objr(6)}]`);
    expect(words).toEqual(['Highlight']);
    expect(element.has('Alt')).toBe(false);
    const [text, own] = listAt(pdf, element.get('K'));
    expect(text).toBeInstanceOf(PdfNumber);
    const tag = at(pdf, own);
    expect(tag.getName('S')?.value).toBe('Annot');
    expect(tag.getString('Alt')?.asString()).toBe('Highlight');
    expect(at(pdf, tag.get('P'))).toBe(element);
    const parents = listAt(pdf, at(pdf, root(pdf).get('ParentTree')).get('Nums'));
    expect(at(pdf, parents[3])).toBe(tag);
  });

  it('writes nothing in a file with no tags', async () => {
    const pdf = await opened('6 0 R', [highlight()]);
    expect(describeMarks(pdf, new Map([[listed(pdf)[0]!, []]]))).toEqual([]);
  });
});
