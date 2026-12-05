// A file's own comment threads as the writer reads them (docs/specs/035-pdf-documents/comments.md "In the file"): from
// every page's annotations, no page drawn. A markup annotation with words, or answered by a reply, begins a thread; a
// Text box's, a Callout's and a stamp's words are their own. A `Text` answering it with `RT /R` or none is a reply, by
// date; each `Review` state it names is its history, the latest resolving it on Completed or Accepted. Every comment "From the file": the file's name
// for its author, never a person. What a bake of LiveDoc's wrote carries its private entry and is said so.
import { PdfDict, PdfName, PdfRef, PdfString, type PDF, type PdfObject } from '@libpdf/core';
import { FILE_AUTHOR_COLOUR, type OfficeComment } from '@livedoc/document';
import { COMMENT_TEXT_MAX, THREAD_COMMENTS_MAX } from '@livedoc/live-updates';
import type { FileThread, FileThreadComment, FileThreadState } from '../file-threads';
import { PDF_NAME_MAX_CHARS, PDF_PAGE_MAX_MARKS } from '../limits';
import type { PageName } from '../page-name';
import { PdfDate } from '../pdf-date';
import { PDF_THREAD_MAX_STATES, PdfThreadStates } from '../thread-states';
import { nameOf } from './page-annotations';
import { LIVEDOC_ENTRY } from './write-threads';

/** Annotations that are never a mark a thread is on, nor a reply. */
const NOT_MARKUP = new Set(['Popup', 'Link', 'Widget']);

/** Annotations whose `Contents` are their own words, never a comment on them. */
const OWN_WORDS = new Set(['FreeText', 'Stamp']);

/** A text entry, as a string or a name: readers write a state either way. */
const textOf = (dict: PdfDict, key: string): string => {
  const value = dict.get(key);
  if (value instanceof PdfString) return value.asString();
  if (value instanceof PdfName) return value.value;
  return '';
};

const timeOf = (dict: PdfDict): number =>
  PdfDate.read(textOf(dict, 'CreationDate')) ?? PdfDate.read(textOf(dict, 'M')) ?? 0;

type Read = { readonly name: string; readonly dict: PdfDict; readonly objectNumber: number | null };

const commentOf = (read: Read, id: string): FileThreadComment => {
  const comment: OfficeComment = {
    id,
    text: textOf(read.dict, 'Contents').slice(0, COMMENT_TEXT_MAX),
    at: timeOf(read.dict),
    author: {
      name: textOf(read.dict, 'T').slice(0, PDF_NAME_MAX_CHARS),
      colour: FILE_AUTHOR_COLOUR,
      fromFile: true,
    },
  };
  return { comment, written: read.dict.has(LIVEDOC_ENTRY) };
};

/** A state reply as a state of its thread's history, or null where it names none LiveDoc reads; the id a bake gave
 *  it where it wrote it. */
const stateOf = (read: Read): FileThreadState | null => {
  const state = textOf(read.dict, 'State');
  if (!PdfThreadStates.isState(state)) return null;
  const own = read.dict.getDict(LIVEDOC_ENTRY)?.getString('State')?.asString();
  return {
    state: {
      id: own ?? read.name,
      state,
      at: timeOf(read.dict),
      by: { name: textOf(read.dict, 'T').slice(0, PDF_NAME_MAX_CHARS), fromFile: true },
    },
    written: read.dict.has(LIVEDOC_ENTRY),
  };
};

/** A page's threads: each mark with words or replies, its replies by date, its latest state. */
function pageThreads(pdf: PDF, entries: readonly PdfObject[], page: PageName): FileThread[] {
  const read: Read[] = [];
  for (const entry of entries.slice(0, PDF_PAGE_MAX_MARKS)) {
    const dict = entry instanceof PdfRef ? pdf.getObject(entry) : entry;
    const name = nameOf(pdf, entry);
    if (!(dict instanceof PdfDict) || !name) continue;
    if (NOT_MARKUP.has(dict.getName('Subtype')?.value ?? '')) continue;
    read.push({ name, dict, objectNumber: entry instanceof PdfRef ? entry.objectNumber : null });
  }
  const byObject = new Map(
    read.flatMap((r) => (r.objectNumber === null ? [] : [[r.objectNumber, r]])),
  );
  const replies = new Map<string, Read[]>();
  const states = new Map<string, Read[]>();
  const answering = new Set<string>();
  for (const r of read) {
    const irt = r.dict.get('IRT');
    if (!(irt instanceof PdfRef)) continue;
    answering.add(r.name);
    const rt = r.dict.getName('RT')?.value;
    const target = byObject.get(irt.objectNumber);
    if (!target || (rt !== undefined && rt !== 'R')) continue;
    const into = r.dict.has('StateModel') ? states : replies;
    const list = into.get(target.name);
    if (list) list.push(r);
    else into.set(target.name, [r]);
  }
  const threads: FileThread[] = [];
  for (const r of read) {
    if (answering.has(r.name)) continue;
    const kind = r.dict.getName('Subtype')?.value ?? '';
    const words = OWN_WORDS.has(kind) ? '' : textOf(r.dict, 'Contents').trim();
    const answers = [...(replies.get(r.name) ?? [])].sort(
      (a, b) => timeOf(a.dict) - timeOf(b.dict),
    );
    if (!words && answers.length === 0) continue;
    // The first comment a bake wrote in the mark's words keeps its comment's id (its private entry).
    const own = r.dict.getDict(LIVEDOC_ENTRY)?.getString('Comment')?.asString();
    const comments = [
      ...(words ? [commentOf(r, own ?? r.name)] : []),
      ...answers.map((a) => commentOf(a, a.name)),
    ].slice(0, THREAD_COMMENTS_MAX);
    const history = [...(states.get(r.name) ?? [])]
      .filter((s) => textOf(s.dict, 'StateModel') === 'Review')
      .sort((a, b) => timeOf(a.dict) - timeOf(b.dict))
      .flatMap((s) => stateOf(s) ?? [])
      .slice(-PDF_THREAD_MAX_STATES);
    const latest = PdfThreadStates.latest(history.map((s) => s.state));
    threads.push({
      mark: r.name,
      page,
      resolved: latest !== undefined && PdfThreadStates.resolves(latest.state),
      comments,
      states: history,
    });
  }
  return threads;
}

/** Every thread the file holds, page by page, each page by the name the live changes give it. */
export function readThreads(pdf: PDF, pages: readonly PageName[]): FileThread[] {
  return pdf.getPages().flatMap((page, at) => {
    const name = pages[at];
    const list = page.dict.getArray('Annots', pdf.getObject.bind(pdf));
    return name && list ? pageThreads(pdf, list.toArray(), name) : [];
  });
}
