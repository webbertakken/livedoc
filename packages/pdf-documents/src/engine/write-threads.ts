// A PDF's threads written into the baked file as Acrobat writes them (docs/specs/035-pdf-documents/comments.md "In
// the file"): the first comment in its mark's `Contents` where the mark has no words of its own there and its maker
// wrote it, else the first reply; every reply a `Text` answering the mark, kept off the page by an empty appearance; a
// resolved thread a hidden state reply; LiveDoc's mark given a closed `Popup`. Deterministic: every date and name comes
// from the threads. A thread whose mark is not in the file is not written, and counted.
import {
  PdfArray,
  PdfBool,
  PdfDict,
  PdfName,
  PdfNumber,
  PdfRef,
  PdfStream,
  PdfString,
  type PDF,
  type PDFPage,
} from '@libpdf/core';
import type { OfficeComment } from '@livedoc/document';
import { Mark } from '../mark';
import type { PageName } from '../page-name';
import { PdfDate } from '../pdf-date';
import type { PdfThread } from '../threads';
import { holdList, nameOf } from './page-annotations';

/** A reply's flags: Print, NoZoom and NoRotate, as Acrobat writes a reply (comments.md "In the file"). */
export const REPLY_FLAGS = 28;

/** A state reply's flags: a reply's, and Hidden, as Acrobat writes a review state (comments.md "In the file"). */
export const STATE_FLAGS = 30;

/** A mark's closed pop-up note: its width and height in points (comments.md "In the file", default). */
export const POPUP_SIZE_PT = [180, 120] as const;

/** What a thread's writing counts: threads written, replies written, threads whose mark the file lacks. */
export type ThreadsWritten = {
  readonly count: number;
  readonly replies: number;
  readonly lost: number;
};

type Anchor = { readonly page: PDFPage; readonly ref: PdfRef; readonly dict: PdfDict };

/** Every annotation the pages hold, by the name the reader gives it. */
function anchorsOf(pdf: PDF, pages: ReadonlyMap<PageName, PDFPage>): Map<string, Anchor> {
  const anchors = new Map<string, Anchor>();
  for (const page of pages.values())
    for (const annotation of page.getAnnotations()) {
      if (!annotation.ref) continue;
      const name = nameOf(pdf, annotation.ref);
      if (name && !anchors.has(name))
        anchors.set(name, { page, ref: annotation.ref, dict: annotation.dict });
    }
  return anchors;
}

/** Whether the thread's first comment is written in its mark's `Contents`: LiveDoc's mark, with no words of its own
 *  there, made by the person who wrote the comment. */
function firstInContents(mark: Mark | undefined, first: OfficeComment): boolean {
  if (!mark || Mark.isTyped(mark) || mark.kind === 'stamp') return false;
  return mark.authorKey !== undefined && mark.authorKey === first.author.key;
}

const date = (at: number) => PdfString.fromString(PdfDate.write(at));

/** An empty appearance, so no reader draws a reply on the page. */
function emptyAppearance(pdf: PDF): PdfDict {
  const stream = PdfStream.fromDict(
    {
      Type: PdfName.of('XObject'),
      Subtype: PdfName.of('Form'),
      BBox: new PdfArray([0, 0, 0, 0].map((n) => PdfNumber.of(n))),
    },
    new Uint8Array(),
  );
  return PdfDict.of({ N: pdf.register(stream) });
}

/** Adds an annotation to its page's list, the list held in the page first. */
function addToPage(pdf: PDF, page: PDFPage, dict: PdfDict): PdfRef {
  holdList(pdf, page);
  const ref = pdf.register(dict);
  const list = page.dict.getArray('Annots');
  if (list) list.push(ref);
  else page.dict.set('Annots', PdfArray.of(ref));
  return ref;
}

/** A `Text` answering the anchor, kept off the page, with the entries every reply carries. */
function replyOf(
  pdf: PDF,
  anchor: Anchor,
  flags: number,
  entries: Record<string, PdfName | PdfString>,
) {
  const rect = anchor.dict.getArray('Rect');
  return PdfDict.of({
    Type: PdfName.of('Annot'),
    Subtype: PdfName.of('Text'),
    IRT: anchor.ref,
    F: PdfNumber.of(flags),
    ...(rect ? { Rect: PdfArray.of(...rect.toArray()) } : {}),
    AP: emptyAppearance(pdf),
    ...entries,
  });
}

/** The mark's closed pop-up note at its top right, held inside the page. */
function popupOf(anchor: Anchor): PdfDict {
  const [, , right = 0, top = 0] = (anchor.dict.getArray('Rect')?.toArray() ?? []).map((n) =>
    n instanceof PdfNumber ? n.value : 0,
  );
  const [width, height] = POPUP_SIZE_PT;
  const { width: pageWidth, height: pageHeight } = anchor.page;
  const left = Math.max(0, Math.min(right, pageWidth - width));
  const bottom = Math.max(0, Math.min(top - height, pageHeight - height));
  return PdfDict.of({
    Type: PdfName.of('Annot'),
    Subtype: PdfName.of('Popup'),
    Parent: anchor.ref,
    Open: PdfBool.of(false),
    Rect: PdfArray.of(...[left, bottom, left + width, bottom + height].map((n) => PdfNumber.of(n))),
  });
}

/** Writes every thread whose mark the file holds; answers what it wrote and what it could not. */
export function writeThreads(
  pdf: PDF,
  pages: ReadonlyMap<PageName, PDFPage>,
  threads: readonly PdfThread[],
  marks: readonly Mark[],
): ThreadsWritten {
  if (threads.length === 0) return { count: 0, replies: 0, lost: 0 };
  const anchors = anchorsOf(pdf, pages);
  const own = new Map(marks.map((mark) => [mark.id, mark]));
  let count = 0;
  let replies = 0;
  let lost = 0;
  for (const thread of threads) {
    const anchor = anchors.get(thread.mark);
    const [first] = thread.comments;
    if (!anchor || !first) {
      lost += 1;
      continue;
    }
    const mark = own.get(thread.mark);
    const inContents = firstInContents(mark, first);
    if (inContents) anchor.dict.set('Contents', PdfString.fromString(first.text));
    for (const comment of inContents ? thread.comments.slice(1) : thread.comments) {
      addToPage(
        pdf,
        anchor.page,
        replyOf(pdf, anchor, REPLY_FLAGS, {
          RT: PdfName.of('R'),
          Name: PdfName.of('Comment'),
          NM: PdfString.fromString(comment.id),
          Contents: PdfString.fromString(comment.text),
          T: PdfString.fromString(comment.author.name),
          CreationDate: date(comment.at),
          M: date(comment.edited ?? comment.at),
        }),
      );
      replies += 1;
    }
    if (thread.resolved) {
      const latest = Math.max(...thread.comments.map((c) => c.at));
      addToPage(
        pdf,
        anchor.page,
        replyOf(pdf, anchor, STATE_FLAGS, {
          RT: PdfName.of('R'),
          Name: PdfName.of('Comment'),
          NM: PdfString.fromString(`${thread.mark}/resolved`),
          StateModel: PdfString.fromString('Review'),
          State: PdfString.fromString('Completed'),
          M: date(latest),
        }),
      );
    }
    if (mark) anchor.dict.set('Popup', addToPage(pdf, anchor.page, popupOf(anchor)));
    count += 1;
  }
  return { count, replies, lost };
}
