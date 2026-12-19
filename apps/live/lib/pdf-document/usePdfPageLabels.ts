'use client';

// Page labels on a PDF's surface (docs/specs/035-pdf-documents/organising-pages.md "Page labels"): an Editor's, in
// Editing, once the file's own ranges are read. Pages > Page labels… and the organise view's More open Page labels for
// the pages selected there, or the page in view, its style and prefix those of the first page's range; Apply starts a
// range there as one undo step, said politely; what it cannot take is said under the fields.
import { useCallback, useMemo, useState } from 'react';
import { PageLabels, PdfLiveChanges, type PageName } from '@livedoc/pdf-documents';
import { debugLog } from '@/lib/debug-log';
import type { OfficeActions } from '@/lib/office/office-catalogue';
import { PAGES_LABELS } from './pdf-menus';
import {
  PdfPageLabelsCopy,
  readPdfLabelsFields,
  type PdfLabelsFields,
} from './pdf-page-labels-ask';
import { applyPdfPageLabels, PdfFileLabels } from './pdf-page-labels';
import type { PdfDocumentOpen } from './usePdfDocument';

type Ready = Extract<PdfDocumentOpen, { phase: 'ready' }>;

const NONE: readonly PageName[] = [];

/** What Page labels opens with: the fields, and how many pages there are. */
export type PdfLabelsAsking = { readonly fields: PdfLabelsFields; readonly count: number };

export type PdfPageLabels = {
  readonly actions: OfficeActions;
  /** Page labels, while it is open; null otherwise. */
  readonly asking: PdfLabelsAsking | null;
  /** What the last Apply said, for the polite announcement. */
  readonly said: string;
  readonly ask: () => void;
  /** Applies the fields; answers what refused them, or null once made and the dialog closed. */
  readonly apply: (fields: PdfLabelsFields) => string | null;
  readonly cancel: () => void;
};

export function usePdfPageLabels({
  ready,
  editing,
  page,
  chosen = NONE,
}: {
  ready: Ready | null;
  // An Editor in Editing.
  editing: boolean;
  // The page in view, by its index: what Page labels opens on where no page is selected.
  page: number;
  // The pages selected in the organise view, in the live order: what Page labels opens on where any are.
  chosen?: readonly PageName[];
}): PdfPageLabels {
  const [asking, setAsking] = useState<PdfLabelsAsking | null>(null);
  const [said, setSaid] = useState('');
  const doc = ready?.binding.doc ?? null;
  const order = useMemo(() => ready?.pages.map(({ name }) => name) ?? [], [ready]);
  // The file's own ranges are read once the first page shows: Page labels waits for them.
  const read = doc !== null && PdfFileLabels.held(doc) !== null;

  const ask = useCallback(() => {
    if (!editing || !doc || !read || !ready?.pages[page]) return;
    const at = new Map(order.map((name, index) => [name, index]));
    const picked = chosen.flatMap((name) => (at.has(name) ? [at.get(name)!] : []));
    const first = picked.length > 0 ? Math.min(...picked) : page;
    const last = picked.length > 0 ? Math.max(...picked) : page;
    const starts = PageLabels.starts(PdfFileLabels.held(doc)!, PdfLiveChanges.pageLabels(doc));
    const range = PageLabels.at(order, starts, first)?.range;
    setAsking({
      count: order.length,
      fields: {
        all: false,
        from: String(first + 1),
        to: String(last + 1),
        style: range?.style ?? '1',
        prefix: range?.prefix ?? '',
        start: '1',
      },
    });
  }, [editing, doc, read, ready, page, order, chosen]);

  const apply = useCallback(
    (fields: PdfLabelsFields): string | null => {
      if (!ready || !asking) return null;
      const typed = readPdfLabelsFields(fields, ready.pages.length);
      if (!typed.ok) {
        debugLog(`[pdf] page-labels-refused reason=${typed.reason}`);
        return typed.said;
      }
      const { first, last, range } = typed.applied;
      const count = applyPdfPageLabels(
        { doc: ready.binding.doc, undo: ready.undo, pages: order },
        typed.applied,
      );
      setAsking(null);
      if (count) {
        const label = (at: number) =>
          PageLabels.format(range, range.start + at - first) || String(at + 1);
        setSaid(PdfPageLabelsCopy.labelled(first + 1, last + 1, label(first), label(last)));
      }
      return null;
    },
    [ready, asking, order],
  );

  const actions: OfficeActions = useMemo(
    () => (editing && read && ready?.pages[page] ? { [PAGES_LABELS]: { run: ask } } : {}),
    [editing, read, ready, page, ask],
  );

  const cancel = useCallback(() => setAsking(null), []);

  return { actions, asking: editing ? asking : null, said, ask, apply, cancel };
}
