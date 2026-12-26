// files-print-and-sync.md "Taken out of the file": the file written is looked through for the words of each comment
// taken out, and refused where it still says one; the same words said elsewhere by themselves refuse nothing.
import { PdfDict, type PDF } from '@libpdf/core';
import { describe, expect, it } from 'vitest';
import { COMMENTS_LEFT } from '../comments-taken';
import { hidingPage } from '../testing/hidden-ways';
import { takeOutAnnotations } from './take-out-annotations';
import { TakenWords } from './taken-words';
import { openWriter } from './writer';

const noted = async (catalogue = ''): Promise<{ pdf: PDF; note: PdfDict }> => {
  const pdf = (await openWriter(
    hidingPage('', {
      annots: '6 0 R',
      more: ['<< /Type /Annot /Subtype /Text /Rect [0 0 9 9] /Contents (Too dear) >>'],
      catalogue,
    }),
    null,
  ))!;
  const note = pdf.getPage(0)!.getAnnotations()[0]!.dict;
  return { pdf, note };
};

describe('the words of comments taken out', () => {
  it('refuses a file that still holds one', async () => {
    const { pdf, note } = await noted();
    const words = new TakenWords(pdf);
    words.take(note);
    expect(await words.saved(null)).toBe(COMMENTS_LEFT);
  });

  it('hands over a file one was taken out of', async () => {
    const { pdf, note } = await noted();
    const words = new TakenWords(pdf);
    takeOutAnnotations(pdf, [note], { words });
    expect(await words.saved(null)).toBeInstanceOf(Uint8Array);
  });

  it('lets the same words said elsewhere stay, and refuses them said once more', async () => {
    const { pdf, note } = await noted('/Lang (Too dear)');
    const words = new TakenWords(pdf);
    takeOutAnnotations(pdf, [note], { words });
    expect(await words.saved(null)).toBeInstanceOf(Uint8Array);
    pdf.getCatalog().set('Held', PdfDict.of({ Title: note.getString('Contents')! }));
    expect(await words.saved(null)).toBe(COMMENTS_LEFT);
  });

  it('counts what is kept of a mark, and what is written in its place, as allowed', async () => {
    const { pdf, note } = await noted('/Lang (en)');
    const kept = new TakenWords(pdf);
    kept.take(note);
    kept.keep(note);
    expect(await kept.saved(null)).toBeInstanceOf(Uint8Array);
    const written = new TakenWords(pdf);
    written.take(note);
    written.write(['Too dear']);
    expect(await written.saved(null)).toBeInstanceOf(Uint8Array);
  });
});
