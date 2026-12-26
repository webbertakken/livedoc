// Content the reader redacts on a page of its own (docs/specs/035-pdf-documents/redaction-and-protection.md "What
// applying does to the content"). It finds text and pixels where a page draws them; what a form, a pattern or a soft
// mask draws is laid on a page at the end of the file, where it lies on its own page, under the same boxes, so it is
// redacted as any page is, its colours kept as any page's are. Then what is left is put back where it was drawn from,
// and the page goes.
import { PdfArray, PdfDict, PdfName, PdfNumber, PdfStream, type PDF } from '@libpdf/core';
import { Mark, type Box } from '../mark';
import { PageView } from '../page-view';
import { inherited } from './inherited';
import { contentStreamsOf, joinedContent, resolved } from './page-content';
import type { RedactionPage } from './redaction-annotations-file';
import { reachedFrom } from './reached-objects';
import { arrayOf } from './scale-annotations';
import type { Aside } from './drawn-under';
import { cm } from './whole-states';

/** The entry a stream carries while its content is on a page of its own, that page's number among them. */
const ASIDE_KEY = 'LiveDocAside';
/** Drawn meanwhile: something no redaction removes, so the reader keeps what waits. */
const WAITING = new TextEncoder().encode('0 0 1 1 re f');

const bytesOf = (text: string): Uint8Array => new TextEncoder().encode(text);

const around = (boxes: readonly Box[]): Box => [
  Math.min(0, ...boxes.map((box) => box[0])),
  Math.min(0, ...boxes.map((box) => box[1])),
  Math.max(1, ...boxes.map((box) => box[2])),
  Math.max(1, ...boxes.map((box) => box[3])),
];

/** Puts each aside on a page of its own after the file's; answers those pages, by their place. */
export function layAsides(pdf: PDF, asides: readonly Aside[]): Map<number, RedactionPage> {
  const pages = new Map<number, RedactionPage>();
  const first = pdf.getPageCount();
  asides.forEach(({ stream, content, resources, boxes, tags }, number) => {
    const marks = boxes.map((box) =>
      pdf.register(
        PdfDict.of({
          Type: PdfName.of('Annot'),
          Subtype: PdfName.of('Redact'),
          Rect: arrayOf(box),
          QuadPoints: arrayOf(Mark.quadOf(box)),
        }),
      ),
    );
    const page = PdfDict.of({
      Type: PdfName.of('Page'),
      MediaBox: arrayOf(around(boxes)),
      Contents: pdf.register(new PdfStream(undefined, content)),
      Resources: pdf.register(resources),
      Annots: new PdfArray(marks),
    });
    // So the reader takes what the structure tree says of the text it removes, as on any page.
    if (tags !== null) page.set('StructParents', PdfNumber.of(tags));
    pdf.insertPage(first + number, page);
    pages.set(first + number, { boxes, marks: 0 });
    if (!stream) return;
    stream.setData(WAITING);
    stream.set('Resources', new PdfDict());
    stream.set(ASIDE_KEY, PdfNumber.of(number));
  });
  return pages;
}

/** Puts what the reader left of each aside back where it is drawn from, and takes the asides' pages out again. */
export function putAsidesBack(pdf: PDF, asides: readonly Aside[], first: number): void {
  if (asides.length === 0) return;
  const waiting = new Map<number, PdfStream[]>();
  for (const each of reachedFrom(pdf, pdf.getCatalog())) {
    if (!(each instanceof PdfStream)) continue;
    const number = each.get(ASIDE_KEY);
    if (!(number instanceof PdfNumber)) continue;
    const streams = waiting.get(number.value);
    if (streams) streams.push(each);
    else waiting.set(number.value, [each]);
  }
  const pages = pdf.getPages();
  asides.forEach(({ matrix }, number) => {
    const streams = waiting.get(number) ?? [];
    const page = pages[first + number];
    const content = page && joinedContent(contentStreamsOf(pdf, page.dict));
    if (!content) throw new Error('an aside was not written');
    const back = PageView.undone(matrix);
    const resources = resolved(pdf, inherited(pdf, page.dict, 'Resources'));
    const before = bytesOf(`q ${back ? cm(back) : '0 0 0 0 0 0 cm'}\n`);
    const after = bytesOf('\nQ');
    const whole = new Uint8Array(before.length + content.length + after.length);
    whole.set(before);
    whole.set(content, before.length);
    whole.set(after, before.length + content.length);
    for (const stream of streams) {
      stream.setData(whole);
      stream.set('Resources', resources instanceof PdfDict ? resources : new PdfDict());
      stream.delete(ASIDE_KEY);
    }
  });
  for (let number = asides.length - 1; number >= 0; number -= 1) pdf.removePage(first + number);
}
