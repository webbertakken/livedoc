// docs/specs/035-pdf-documents/files-print-and-sync.md "PDF without comments": a copy of the bake with the comments
// taken out, LiveDoc's and the file's own alike: notes, replies, state replies and pop-ups leave, and each mark keeps
// no comment words; a mark whose words are its look keeps them; links, fields and every other mark stay.
import { PdfDict, PdfRef } from '@libpdf/core';
import { describe, expect, it } from 'vitest';
import { protectedPdf, rawPdf } from '../testing/fixtures';
import { withoutComments } from './without-comments';
import { openWriter } from './writer';

/** One page of marks with comments, each kind once, and what is no comment beside them. */
const commented = () =>
  rawPdf([
    '<< /Type /Catalog /Pages 2 0 R /AcroForm << /Fields [13 0 R] >> >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Annots [4 0 R 5 0 R 6 0 R 7 0 R 8 0 R 9 0 R 10 0 R 11 0 R 12 0 R 13 0 R 14 0 R 15 0 R] >>',
    // A highlight with its first comment, rich text, a pop-up and LiveDoc's private entry.
    '<< /Type /Annot /Subtype /Highlight /NM (hl) /Rect [72 700 272 720] /QuadPoints [72 720 272 720 72 700 272 700] /Contents (Check this) /RC (<body>Check this</body>) /Popup 5 0 R /LiveDoc << /Comment (c1) >> >>',
    '<< /Type /Annot /Subtype /Popup /NM (pop) /Rect [280 600 460 720] /Parent 4 0 R >>',
    // A reply and a state reply to the highlight.
    '<< /Type /Annot /Subtype /Text /NM (reply) /Rect [72 700 272 720] /IRT 4 0 R /RT /R /Contents (Agreed) >>',
    '<< /Type /Annot /Subtype /Text /NM (state) /Rect [72 700 272 720] /IRT 4 0 R /StateModel /Review /State /Completed >>',
    // A note of the file's own.
    '<< /Type /Annot /Subtype /Text /NM (note) /Rect [300 300 320 320] /Contents (A note) >>',
    // A text box and a captioned line: their words are their look.
    '<< /Type /Annot /Subtype /FreeText /NM (box) /Rect [72 500 272 520] /Contents (Typed words) /DA (/Helv 12 Tf 0 g) >>',
    '<< /Type /Annot /Subtype /Line /NM (line) /Rect [72 400 272 420] /L [72 410 272 410] /Cap true /Contents (12 cm) >>',
    // A square grouped with the highlight, its words a comment.
    '<< /Type /Annot /Subtype /Square /NM (sq) /Rect [72 300 172 350] /IRT 4 0 R /RT /Group /Contents (Grouped words) >>',
    '<< /Type /Annot /Subtype /Link /NM (link) /Rect [72 200 172 220] /Contents (A link) >>',
    '<< /Type /Annot /Subtype /Widget /FT /Tx /T (name) /V (Ada) /Rect [72 100 272 120] /P 3 0 R >>',
    // A line with no caption shown: its words are a comment.
    '<< /Type /Annot /Subtype /Line /NM (bare) /Rect [72 450 272 470] /L [72 460 272 460] /Contents (A comment) >>',
    // An ink mark that carries no words.
    '<< /Type /Annot /Subtype /Ink /NM (ink) /Rect [72 600 172 650] /InkList [[72 600 172 650]] >>',
  ]);

/** The page's annotations, by name, each with its dictionary. */
async function annotationsOf(bytes: Uint8Array, password: string | null = null) {
  const pdf = (await openWriter(bytes, password))!;
  const list = pdf.getPages()[0]!.dict.getArray('Annots')?.toArray() ?? [];
  return new Map(
    list.map((entry) => {
      const dict = (entry instanceof PdfRef ? pdf.getObject(entry) : entry) as PdfDict;
      return [dict.getString('NM')?.asString() ?? dict.getString('T')!.asString(), dict] as const;
    }),
  );
}

describe('withoutComments', () => {
  it('takes out notes, replies, state replies and pop-ups, and keeps every other mark', async () => {
    const left = (await withoutComments(commented(), null))!;
    expect([...(await annotationsOf(left.bytes)).keys()]).toEqual([
      'hl',
      'box',
      'line',
      'sq',
      'link',
      'name',
      'bare',
      'ink',
    ]);
    expect(left).toMatchObject({ notes: 1, replies: 2 });
  });

  it('takes the comment words from a mark, with its rich text, pop-up and LiveDoc entry', async () => {
    const left = (await withoutComments(commented(), null))!;
    const marks = await annotationsOf(left.bytes);
    const highlight = marks.get('hl')!;
    for (const key of ['Contents', 'RC', 'Popup', 'LiveDoc'])
      expect(highlight.has(key)).toBe(false);
    expect(highlight.has('QuadPoints')).toBe(true);
    expect(marks.get('sq')!.has('Contents')).toBe(false);
    expect(marks.get('bare')!.has('Contents')).toBe(false);
    // The highlight, the grouped square and the uncaptioned line.
    expect(left.words).toBe(3);
  });

  it('keeps the words of a text box, a captioned line, a link and a field', async () => {
    const marks = await annotationsOf((await withoutComments(commented(), null))!.bytes);
    expect(marks.get('box')!.getString('Contents')?.asString()).toBe('Typed words');
    expect(marks.get('line')!.getString('Contents')?.asString()).toBe('12 cm');
    expect(marks.get('link')!.getString('Contents')?.asString()).toBe('A link');
    expect(marks.get('name')!.getString('V')?.asString()).toBe('Ada');
  });

  it('leaves the bytes handed in as they were', async () => {
    const file = commented();
    const before = file.slice();
    await withoutComments(file, null);
    expect(file).toEqual(before);
  });

  it('counts nothing on a file with no comments', async () => {
    const left = (await withoutComments(await protectedPdf({ userPassword: 'open' }), 'open'))!;
    expect(left).toMatchObject({ notes: 0, replies: 0, words: 0 });
    expect(await openWriter(left.bytes, null)).toBeNull();
    expect(await openWriter(left.bytes, 'open')).not.toBeNull();
  });

  it('keeps a page with no annotations, and an entry that is no annotation', async () => {
    const file = rawPdf([
      '<< /Type /Catalog /Pages 2 0 R >>',
      '<< /Type /Pages /Kids [3 0 R 4 0 R] /Count 2 >>',
      '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] >>',
      '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Annots [5 0 R 6 0 R] >>',
      '42',
      '<< /Type /Annot /Rect [0 0 10 10] /Contents (No kind) >>',
    ]);
    const left = (await withoutComments(file, null))!;
    const pdf = (await openWriter(left.bytes, null))!;
    expect(pdf.getPages()[1]!.dict.getArray('Annots')?.toArray()).toHaveLength(2);
    expect(left).toMatchObject({ notes: 0, replies: 0, words: 0 });
  });

  it('is null where the file cannot be read', async () => {
    expect(await withoutComments(new Uint8Array([1, 2, 3]), null)).toBeNull();
  });
});
