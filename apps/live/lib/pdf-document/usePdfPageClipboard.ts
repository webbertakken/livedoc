'use client';

// Cut, copy and paste of pages on the thumbnails (docs/specs/035-pdf-documents/organising-pages.md "Moving and
// duplicating"): an Editor's, in Editing. ⌘X or ⌘C on a page's thumbnail holds that page, said politely; ⌘V on a page's
// thumbnail puts what is held after that page: a cut moves it, a copy duplicates it there. What is held stays until
// the next cut or copy, in this tab only; a cut is held once. A page held that has since been deleted is left out.
import { useCallback, useRef } from 'react';
import type { PageInfo, PageName } from '@livedoc/pdf-documents';
import { useToast } from '@/hooks/ui/useToast';
import { debugLog } from '@/lib/debug-log';
import { keyLabel } from '@/lib/key-label';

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
};

export function usePdfPageClipboard({
  pages,
  move,
  duplicate,
}: {
  /** The pages in the live order; null while none is shown. */
  pages: readonly Pick<PageInfo, 'name'>[] | null;
  /** Moves the pages named to the gap `to`; null where pages may not be moved here. */
  move: ((pages: readonly PageName[], to: number) => void) | null;
  /** Duplicates the pages named to the gap `to`; null where pages may not be inserted here. */
  duplicate: ((pages: readonly PageName[], to: number) => void) | null;
}): PdfPageClipboard {
  const toast = useToast();
  const held = useRef<{ readonly op: 'cut' | 'copy'; readonly pages: readonly PageName[] } | null>(
    null,
  );

  const hold = useCallback(
    (op: 'cut' | 'copy', named: readonly PageName[]) => {
      if (!pages || (op === 'cut' ? !move : !duplicate)) return;
      const chosen = new Set(named);
      const picked = pages.flatMap(({ name }) => (chosen.has(name) ? [name] : []));
      if (picked.length === 0) return;
      held.current = { op, pages: picked };
      debugLog(`[pdf] pages-held op=${op} count=${picked.length}`);
      const first = pages.findIndex(({ name }) => name === picked[0]);
      toast.info(PdfPageClipboardCopy.held(op, picked.length, first));
    },
    [pages, move, duplicate, toast],
  );

  const paste = useCallback(
    (after: PageName) => {
      if (!pages) return;
      const at = pages.findIndex(({ name }) => name === after);
      const shown = new Set(pages.map(({ name }) => name));
      const now = held.current;
      const standing = now?.pages.filter((name) => shown.has(name)) ?? [];
      const act = now?.op === 'cut' ? move : duplicate;
      if (!now || standing.length === 0 || at < 0 || !act) {
        debugLog('[pdf] pages-refused reason=nothing-held');
        toast.info(PdfPageClipboardCopy.nothingHeld);
        return;
      }
      // A cut is held once: the pages it moved are where they belong now.
      if (now.op === 'cut') held.current = null;
      act(standing, at + 1);
    },
    [pages, move, duplicate, toast],
  );

  return { hold, paste };
}
