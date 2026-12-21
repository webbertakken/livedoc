// The label ranges a page operation passes on (docs/specs/035-pdf-documents/organising-pages.md "Page labels"): the
// changes that keep each range whose first page an operation moved or deleted starting where it should, over the
// file's own ranges and the entries set here. Pure: the editor and an agent's changeset make them alike, each in the
// operation's own transaction.
import type * as Y from 'yjs';
import { PdfLiveChanges } from './live-changes';
import { PageLabels, type PageLabelEntry, type PageLabelStarts } from './page-labels';
import type { PageName } from './page-name';
import { PdfChange } from './pdf-change';

/** The changes that make the ranges `wanted`, over the file's ranges `file` and the entries `entries`. */
export function labelEntriesFor(
  doc: Y.Doc,
  file: PageLabelStarts,
  entries: ReadonlyMap<PageName, PageLabelEntry>,
  wanted: PageLabelStarts,
): PdfChange[] {
  return [...PageLabels.entryChanges(file, entries, wanted)].flatMap(([name, entry]) => {
    const change = PdfChange.labelPage(name, PdfLiveChanges.pageEntry(doc, name), entry);
    return change ? [change] : [];
  });
}

/**
 * The changes that pass on the ranges whose first pages an operation moved or deleted (`operated`), `before` the order
 * it was made on and `after` the order now. Where the file's own ranges are not read (`file` null), only those set
 * here are passed on.
 */
export function labelsPassedOn(
  doc: Y.Doc,
  file: PageLabelStarts | null,
  before: readonly PageName[],
  after: readonly PageName[],
  operated: readonly PageName[],
): PdfChange[] {
  const entries = new Map(
    [...PdfLiveChanges.pageLabels(doc)].filter(([, entry]) => file || entry !== false),
  );
  const starts = PageLabels.starts(file ?? new Map(), entries);
  const wanted = PageLabels.passedOn(before, after, starts, new Set(operated));
  return labelEntriesFor(doc, file ?? new Map(), entries, wanted);
}
