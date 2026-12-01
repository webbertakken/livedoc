// A PDF's threads written into the baked file as Acrobat writes them (docs/specs/035-pdf-documents/comments.md "In
// the file"): the first comment in its mark's `Contents` where the mark has no words of its own there and its maker
// wrote it, else the first reply; every reply a `Text` answering the mark, kept off the page by an empty appearance; a
// state given a hidden state reply, and a thread resolved with none given a Completed one; LiveDoc's mark given a closed `Popup`. Deterministic: every date and name comes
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
  type PdfObject,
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

/** LiveDoc's private entry in an annotation it writes for a thread: `Comment` names the comment a reply or a mark's
 *  `Contents` holds, `State` the state a state reply writes, `Resolved` marks a resolving one given no state
 *  (comments.md "In the file"). Other readers ignore and keep it. */
export const LIVEDOC_ENTRY = 'LiveDoc';

type Annotation = { readonly page: PDFPage; readonly ref: PdfRef; readonly dict: PdfDict };

/** Every annotation the pages hold, by the name the reader gives it. */
function annotationsOf(pdf: PDF, pages: ReadonlyMap<PageName, PDFPage>): Map<string, Annotation> {
  const annotations = new Map<string, Annotation>();
  for (const page of pages.values())
    for (const annotation of page.getAnnotations()) {
      if (!annotation.ref) continue;
      const name = nameOf(pdf, annotation.ref);
      if (name && !annotations.has(name))
        annotations.set(name, { page, ref: annotation.ref, dict: annotation.dict });
    }
  return annotations;
}

/** What LiveDoc's private entry in an annotation says, where it has one. */
function entryOf(dict: PdfDict): { comment?: string; resolved: boolean } | null {
  const entry = dict.getDict(LIVEDOC_ENTRY);
  if (!entry) return null;
  return { comment: entry.getString('Comment')?.asString(), resolved: entry.has('Resolved') };
}

/** Whether the annotation answers the anchor: compared by object, since a reference read twice is another. */
const answers = (dict: PdfDict, anchor: Annotation): boolean => {
  const irt = dict.get('IRT');
  return irt instanceof PdfRef && irt.objectNumber === anchor.ref.objectNumber;
};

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
function replyOf(pdf: PDF, anchor: Annotation, flags: number, entries: Record<string, PdfObject>) {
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
function popupOf(anchor: Annotation): PdfDict {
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

/** Sets each entry on the annotation, so what an earlier bake wrote is written over in place. */
function setEntries(dict: PdfDict, entries: Record<string, PdfObject>): void {
  for (const [key, value] of Object.entries(entries)) dict.set(key, value);
}

/** Removes an annotation from its page, the list held in the page first. */
function removeFromPage(pdf: PDF, { page, ref }: Annotation): void {
  holdList(pdf, page);
  const listed = page.getAnnotations().find((a) => a.ref?.objectNumber === ref.objectNumber);
  if (listed) page.removeAnnotation(listed);
}

/** Takes the first comment LiveDoc wrote out of a mark's `Contents`, with its private entry. */
function clearContents(anchor: Annotation): void {
  anchor.dict.delete('Contents');
  anchor.dict.delete(LIVEDOC_ENTRY);
}

/**
 * Writes every thread whose mark the file holds; answers what it wrote and what it could not. Over a file an earlier
 * bake wrote, each comment is written once: what LiveDoc wrote is found by its private entry and its `NM`, written
 * over, and removed where its comment or thread is gone; what the file's own software wrote is left as it is.
 */
export function writeThreads(
  pdf: PDF,
  pages: ReadonlyMap<PageName, PDFPage>,
  threads: readonly PdfThread[],
  marks: readonly Mark[],
): ThreadsWritten {
  const annotations = annotationsOf(pdf, pages);
  const ours = [...annotations].filter(([, { dict }]) => entryOf(dict) !== null);
  if (threads.length === 0 && ours.length === 0) return { count: 0, replies: 0, lost: 0 };
  const own = new Map(marks.map((mark) => [mark.id, mark]));
  const kept = new Set<string>();
  const withThread = new Set<string>();
  let count = 0;
  let replies = 0;
  let lost = 0;

  /** Writes a reply over the one LiveDoc wrote of that name, else adds it. */
  const write = (
    anchor: Annotation,
    name: string,
    flags: number,
    entries: Record<string, PdfObject>,
  ) => {
    kept.add(name);
    const written = annotations.get(name);
    if (written && entryOf(written.dict)) {
      if (answers(written.dict, anchor)) {
        setEntries(written.dict, { F: PdfNumber.of(flags), ...entries });
        return;
      }
      removeFromPage(pdf, written);
    }
    addToPage(pdf, anchor.page, replyOf(pdf, anchor, flags, entries));
  };

  for (const thread of threads) {
    const anchor = annotations.get(thread.mark);
    const [first] = thread.comments;
    if (!anchor || !first) {
      lost += 1;
      continue;
    }
    withThread.add(thread.mark);
    const mark = own.get(thread.mark);
    const inContents = entryOf(anchor.dict)?.comment === first.id || firstInContents(mark, first);
    if (inContents) {
      anchor.dict.set('Contents', PdfString.fromString(first.text));
      anchor.dict.set(LIVEDOC_ENTRY, PdfDict.of({ Comment: PdfString.fromString(first.id) }));
    } else if (entryOf(anchor.dict)?.comment !== undefined) clearContents(anchor);
    for (const comment of inContents ? thread.comments.slice(1) : thread.comments) {
      write(anchor, comment.id, REPLY_FLAGS, {
        RT: PdfName.of('R'),
        Name: PdfName.of('Comment'),
        NM: PdfString.fromString(comment.id),
        Contents: PdfString.fromString(comment.text),
        T: PdfString.fromString(comment.author.name),
        CreationDate: date(comment.at),
        M: date(comment.edited ?? comment.at),
        [LIVEDOC_ENTRY]: PdfDict.of({ Comment: PdfString.fromString(comment.id) }),
      });
      replies += 1;
    }
    for (const given of thread.states) {
      const name = `${thread.mark}/state/${given.id}`;
      write(anchor, name, STATE_FLAGS, {
        RT: PdfName.of('R'),
        Name: PdfName.of('Comment'),
        NM: PdfString.fromString(name),
        StateModel: PdfString.fromString('Review'),
        State: PdfString.fromString(given.state),
        T: PdfString.fromString(given.by.name),
        CreationDate: date(given.at),
        M: date(given.at),
        [LIVEDOC_ENTRY]: PdfDict.of({ State: PdfString.fromString(given.id) }),
      });
    }
    if (thread.resolved && thread.states.length === 0) {
      const latest = Math.max(...thread.comments.map((c) => c.at));
      write(anchor, `${thread.mark}/resolved`, STATE_FLAGS, {
        RT: PdfName.of('R'),
        Name: PdfName.of('Comment'),
        NM: PdfString.fromString(`${thread.mark}/resolved`),
        StateModel: PdfString.fromString('Review'),
        State: PdfString.fromString('Completed'),
        M: date(latest),
        [LIVEDOC_ENTRY]: PdfDict.of({ Resolved: PdfBool.of(true) }),
      });
    }
    if (mark && !anchor.dict.has('Popup'))
      anchor.dict.set('Popup', addToPage(pdf, anchor.page, popupOf(anchor)));
    count += 1;
  }

  // What LiveDoc wrote for a comment or a thread no longer there.
  for (const [name, annotation] of ours) {
    if (annotation.dict.has('IRT')) {
      if (!kept.has(name)) removeFromPage(pdf, annotation);
    } else if (!withThread.has(name)) clearContents(annotation);
  }
  return { count, replies, lost };
}
