'use client';

// Deleting pages on a PDF's surface (docs/specs/035-pdf-documents/organising-pages.md "Deleting, extracting and
// replacing", "Keyboard and accessibility"): an Editor's, in Editing. Pages > Delete and ⌘⇧D delete the pages
// selected in the organise view, or the page in view, Delete on a thumbnail its page. A delete of more than `PDF_DELETE_CONFIRM_PAGES` pages, or of pages bookmarks or
// links lead to, is asked first; any other is made at once. Each is one undo step, said politely, and the view goes
// to the page that followed. Deleting every page is refused. On a signed file, Editing's question comes first
// (signing.md "Changes after a signature").
import { useCallback, useMemo, useRef, useState } from 'react';
import { PDF_DELETE_CONFIRM_PAGES, type NamedPlace, type PageName } from '@livedoc/pdf-documents';
import { useToast } from '@/hooks/ui/useToast';
import { debugLog } from '@/lib/debug-log';
import type { OfficeActions } from '@/lib/office/office-catalogue';
import { PdfEditAnyway } from './pdf-edit-anyway';
import { PAGES_DELETE } from './pdf-menus';
import { deletePdfPages } from './pdf-page-delete';
import { pdfPagesPointing, pdfPagesPointingSentence } from './pdf-pages-pointing';
import type { PdfDocumentOpen } from './usePdfDocument';

type Ready = Extract<PdfDocumentOpen, { phase: 'ready' }>;

const NONE: readonly PageName[] = [];

/** What a delete says `(default)` (organising-pages.md "Deleting, extracting and replacing", "Errors"). */
export const PdfPageDeletesCopy = {
  title: (count: number, first: number) =>
    count === 1 ? `Delete page ${first + 1}?` : `Delete ${count} pages?`,
  undoable: 'Undo brings them back.',
  action: 'Delete',
  lastPage: 'A PDF needs at least one page.',
  deleted: (count: number, first: number) =>
    count === 1 ? `Page ${first + 1} deleted.` : `${count} pages deleted.`,
} as const;

export type PdfPageDeletes = {
  readonly actions: OfficeActions;
  /** Whether pages may be deleted here: an Editor's, in Editing. */
  readonly canDelete: boolean;
  /** The question asked before a delete; null while none is. */
  readonly asking: { readonly title: string; readonly sentence: string } | null;
  /** Editing's question on a signed file, before the delete; null otherwise. */
  readonly invalidating: string | null;
  /** What the last delete said, for the polite announcement. */
  readonly said: string;
  /** Deletes the pages named, asking first where it should. */
  readonly remove: (pages: readonly PageName[]) => void;
  /** The question's Delete. */
  readonly confirm: () => void;
  readonly editAnyway: () => void;
  readonly cancel: () => void;
};

export function usePdfPageDeletes({
  ready,
  editing,
  page,
  author,
  places,
  onLanded,
  chosen = NONE,
}: {
  ready: Ready | null;
  // An Editor in Editing.
  editing: boolean;
  // The page in view, by its index: what Pages > Delete deletes where no page is selected.
  page: number;
  // The pages selected in the organise view, in the live order: what the menu acts on where any are.
  chosen?: readonly PageName[];

  // The display name the delete is made by.
  author: string;
  // The named places, for a link to a place on a page deleted.
  places: readonly Pick<NamedPlace, 'id' | 'page'>[];
  // Keeps the view on the page that followed the first deleted.
  onLanded: (name: PageName) => void;
}): PdfPageDeletes {
  const toast = useToast();
  const [asking, setAsking] = useState<{
    readonly pages: readonly PageName[];
    readonly title: string;
    readonly sentence: string;
  } | null>(null);
  // A delete held while Editing's question is open on a signed file.
  const [held, setHeld] = useState<{
    readonly pages: readonly PageName[];
    readonly sentence: string;
  } | null>(null);
  const [said, setSaid] = useState('');
  // The delete being weighed: one that is cancelled or replaced is never asked about.
  const weighing = useRef(0);
  const canDelete = editing && ready !== null;

  const run = useCallback(
    (pages: readonly PageName[]) => {
      if (!ready) return;
      const deleted = deletePdfPages(
        { doc: ready.binding.doc, undo: ready.undo, pages: ready.pages },
        pages,
        author,
      );
      if (!deleted) return;
      if (!deleted.ok) {
        if (deleted.refusal === 'last-page') toast.error(PdfPageDeletesCopy.lastPage);
        return;
      }
      setSaid(PdfPageDeletesCopy.deleted(deleted.count, deleted.first));
      onLanded(deleted.next);
    },
    [ready, author, toast, onLanded],
  );

  // Asks first where the delete takes many pages or what leads to them; else deletes at once.
  const weigh = useCallback(
    async (pages: readonly PageName[]) => {
      if (!ready) return;
      const asked = (weighing.current += 1);
      const named = new Set(pages);
      const shown = ready.pages.filter(({ name }) => named.has(name));
      const first = ready.pages.findIndex(({ name }) => named.has(name));
      if (shown.length === ready.pages.length) return run(pages);
      const read = await ready.engine.pointingAt(pages);
      if (asked !== weighing.current) return;
      const pointing = pdfPagesPointing(read, ready.binding.doc, pages, places);
      const sentence = pdfPagesPointingSentence(pointing, shown.length);
      debugLog(
        `[pdf] pages-pointing count=${shown.length} bookmarks=${pointing.bookmarks} links=${pointing.links}`,
      );
      if (!sentence && shown.length <= PDF_DELETE_CONFIRM_PAGES) return run(pages);
      setAsking({
        pages,
        title: PdfPageDeletesCopy.title(shown.length, first),
        sentence: sentence ?? PdfPageDeletesCopy.undoable,
      });
    },
    [ready, places, run],
  );

  const remove = useCallback(
    (pages: readonly PageName[]) => {
      if (!canDelete || !ready || pages.length === 0) return;
      const sentence = PdfEditAnyway.asks(ready.binding.doc, ready.storedFile);
      if (sentence) setHeld({ pages, sentence });
      else void weigh(pages);
    },
    [canDelete, ready, weigh],
  );

  const actions: OfficeActions = useMemo(() => {
    const here = ready?.pages[page];
    if (!canDelete || !here) return {};
    return { [PAGES_DELETE]: { run: () => remove(chosen.length > 0 ? chosen : [here.name]) } };
  }, [canDelete, ready, page, chosen, remove]);

  const confirm = useCallback(() => {
    if (!asking) return;
    setAsking(null);
    run(asking.pages);
  }, [asking, run]);
  const editAnyway = useCallback(() => {
    if (!held || !ready) return;
    PdfEditAnyway.keep(ready.storedFile);
    setHeld(null);
    void weigh(held.pages);
  }, [held, ready, weigh]);
  const cancel = useCallback(() => {
    weighing.current += 1;
    setAsking(null);
    setHeld(null);
  }, []);

  return {
    actions,
    canDelete,
    asking: asking ? { title: asking.title, sentence: asking.sentence } : null,
    invalidating: held?.sentence ?? null,
    said,
    remove,
    confirm,
    editAnyway,
    cancel,
  };
}
