'use client';

// Cut, copy and paste of pages on the thumbnails (docs/specs/035-pdf-documents/organising-pages.md "Moving and
// duplicating"): an Editor's, in Editing. ⌘X or ⌘C on a page's thumbnail holds that page, said politely; ⌘V on a page's
// thumbnail puts what is held after that page: a cut moves it, a copy duplicates it there. What is held stays until
// the next cut or copy, in any tab of this browser; a cut is held once. A page held that has since been deleted is
// left out. Pages held in another PDF document are pasted as copies of them, and a cut pasted so is taken from there;
// a cut of this one pasted elsewhere deletes its pages here, as Delete does.
import { useCallback, useEffect, useMemo } from 'react';
import type { PageInfo, PageName } from '@livedoc/pdf-documents';
import { useToast } from '@/hooks/ui/useToast';
import { debugLog } from '@/lib/debug-log';
import { keyLabel } from '@/lib/key-label';
import {
  browserPagesHeld,
  type HeldPages,
  type PdfPagesHeld,
  type PdfPagesSource,
} from './pdf-pages-held';
import type { PdfPagesBetween } from './usePdfPagesBetween';

/** What holding and pasting say `(default)` (organising-pages.md "Moving and duplicating", "Errors"). */
export const PdfPageClipboardCopy = {
  held: (op: 'cut' | 'copy', count: number, first: number) => {
    const what = count === 1 ? `Page ${first + 1}` : `${count} pages`;
    const verb = op === 'cut' ? 'cut' : 'copied';
    const put =
      op === 'cut'
        ? count === 1
          ? 'puts it after that page'
          : 'puts them after that page'
        : count === 1
          ? 'puts a copy after that page'
          : 'puts copies after that page';
    return `${what} ${verb}. ${keyLabel('Mod-V')} on a page ${put}.`;
  },
  nothingHeld: 'Cut a page or copy one first.',
} as const;

export type PdfPageClipboard = {
  /** Holds the pages named, to be moved (a cut) or copied (a copy) by the next paste. */
  readonly hold: (op: 'cut' | 'copy', pages: readonly PageName[]) => void;
  /** Puts what is held after the page named. */
  readonly paste: (after: PageName) => void;
  /** The pages named, held as a cut for another PDF document a drag reaches. */
  readonly carry: (pages: readonly PageName[]) => HeldPages;
  /** Puts pages dragged in at the gap `to`: moved, or copies where `copy`. */
  readonly drop: (held: HeldPages, to: number, copy: boolean) => void;
};

/** This PDF document, as held pages name where they came from, and whether its pages may be copied out of it. */
export type PdfPagesHere = PdfPagesSource & { readonly copyOut: boolean };

const NOWHERE: PdfPagesHere = {
  ownerId: '',
  documentId: '',
  tabId: '',
  shareCode: null,
  name: '',
  copyOut: false,
};

export function usePdfPageClipboard({
  pages,
  move,
  duplicate,
  here = NOWHERE,
  between = null,
  onTaken = null,
  store: storeGiven,
}: {
  /** The pages in the live order; null while none is shown. */
  pages: readonly Pick<PageInfo, 'name'>[] | null;
  /** Moves the pages named to the gap `to`; null where pages may not be moved here. */
  move: ((pages: readonly PageName[], to: number) => void) | null;
  /** Duplicates the pages named to the gap `to`; null where pages may not be inserted here. */
  duplicate: ((pages: readonly PageName[], to: number) => void) | null;
  /** This PDF document; held pages from another are pasted by `between`. */
  here?: PdfPagesHere;
  /** Pastes pages held in another PDF document; null where they may not be pasted here. */
  between?: PdfPagesBetween;
  /** Deletes this document's pages a cut pasted elsewhere took; null where they may not be deleted here. */
  onTaken?: ((pages: readonly PageName[]) => void) | null;
  /** Where held pages are kept; this browser's where none is given. */
  store?: PdfPagesHeld;
}): PdfPageClipboard {
  const toast = useToast();
  const store = useMemo(() => storeGiven ?? browserPagesHeld(), [storeGiven]);
  const { documentId, tabId } = here;
  const isHere = useCallback(
    (from: PdfPagesSource) => from.documentId === documentId && from.tabId === tabId,
    [documentId, tabId],
  );

  // organising-pages.md "Moving and duplicating": a cut of this document pasted in another leaves here.
  useEffect(() => {
    if (!onTaken || !documentId) return;
    return store.onTake({ documentId, tabId }, (taken) => {
      debugLog(`[pdf] pages-taken count=${taken.pages.length}`);
      onTaken(taken.pages);
    });
  }, [store, onTaken, documentId, tabId]);

  const hold = useCallback(
    (op: 'cut' | 'copy', named: readonly PageName[]) => {
      if (!pages || (op === 'cut' ? !move : !duplicate)) return;
      const chosen = new Set(named);
      const picked = pages.flatMap(({ name }) => (chosen.has(name) ? [name] : []));
      if (picked.length === 0) return;
      const { copyOut, ...from } = here;
      store.hold({ id: crypto.randomUUID(), op, from, pages: picked, copyOut });
      debugLog(`[pdf] pages-held op=${op} count=${picked.length}`);
      const first = pages.findIndex(({ name }) => name === picked[0]);
      toast.info(PdfPageClipboardCopy.held(op, picked.length, first));
    },
    [pages, move, duplicate, toast, store, here],
  );

  const paste = useCallback(
    (after: PageName) => {
      if (!pages) return;
      const now = store.read();
      if (now && !isHere(now.from)) {
        const to = pages.findIndex(({ name }) => name === after) + 1;
        if (between && to > 0) return void between(now, to);
        debugLog('[pdf] pages-refused reason=nothing-held');
        return toast.info(PdfPageClipboardCopy.nothingHeld);
      }
      const at = pages.findIndex(({ name }) => name === after);
      const shown = new Set(pages.map(({ name }) => name));
      const standing = now?.pages.filter((name) => shown.has(name)) ?? [];
      const act = now?.op === 'cut' ? move : duplicate;
      if (!now || standing.length === 0 || at < 0 || !act) {
        debugLog('[pdf] pages-refused reason=nothing-held');
        toast.info(PdfPageClipboardCopy.nothingHeld);
        return;
      }
      // A cut is held once: the pages it moved are where they belong now.
      if (now.op === 'cut') store.drop(now.id);
      act(standing, at + 1);
    },
    [pages, move, duplicate, toast, store, isHere, between],
  );

  const carry = useCallback(
    (named: readonly PageName[]): HeldPages => {
      const { copyOut, ...from } = here;
      return { id: crypto.randomUUID(), op: 'cut', from, pages: named, copyOut };
    },
    [here],
  );

  // organising-pages.md "Moving and duplicating": a drag from another PDF document lands as a paste from it does.
  const drop = useCallback(
    (held: HeldPages, to: number, copy: boolean) => {
      if (!isHere(held.from)) {
        if (between) void between({ ...held, op: copy ? 'copy' : 'cut' }, to);
        return;
      }
      // The same document dragged from another window: its pages that stand here move or are copied.
      const shown = new Set(pages?.map(({ name }) => name));
      const standing = held.pages.filter((name) => shown.has(name));
      const act = copy ? duplicate : move;
      if (standing.length > 0 && act) act(standing, to);
    },
    [isHere, between, pages, move, duplicate],
  );

  return { hold, paste, carry, drop };
}
