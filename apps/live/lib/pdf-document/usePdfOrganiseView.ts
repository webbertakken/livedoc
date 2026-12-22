'use client';

// The organise view (docs/specs/035-pdf-documents/organising-pages.md "The organise view"): an Editor's, in Editing.
// Pages > Organise pages, or its toolbar button, fills the pages' place with a grid of thumbnails, and a second press
// leaves it, as Escape and Done do; leaving Editing leaves it too. It holds one person's selection of pages, by name,
// which opens on the page in view and is let go as the view leaves; the grid's zoom is kept while the tab is open.
import { useCallback, useMemo, useState } from 'react';
import {
  PDF_ORGANISE_BOX_PX,
  PDF_ORGANISE_MAX_BOX_PX,
  PDF_ORGANISE_MIN_BOX_PX,
  type PageInfo,
  type PageName,
} from '@livedoc/pdf-documents';
import { debugLog } from '@/lib/debug-log';
import type { OfficeActions } from '@/lib/office/office-catalogue';
import { track } from '@/lib/telemetry';
import { ORGANISE_PAGES } from './pdf-menus';
import { parsePageChoice } from './pdf-page-choice';
import { PageSelection, type PagePress } from './pdf-page-selection';

const NONE: readonly PageName[] = [];

/** What the organise view says `(default)` (organising-pages.md "The organise view"). */
export const PdfOrganiseViewCopy = {
  name: 'Organise pages',
  selected: (count: number, of: number) =>
    count === 0 ? 'No pages selected' : `${count} of ${of} ${of === 1 ? 'page' : 'pages'} selected`,
  field: 'Select pages',
  placeholder: '1-3, 8, odd',
  select: 'Select',
  size: 'Thumbnail size',
  done: 'Done',
} as const;

export type PdfOrganiseView = {
  readonly actions: OfficeActions;
  /** Whether the grid fills the pages' place. */
  readonly open: boolean;
  readonly selection: PageSelection;
  /** The pages selected, in the live order; none while the view is closed. */
  readonly chosen: readonly PageName[];
  /** The side of a thumbnail's box, in CSS pixels. */
  readonly boxPx: number;
  readonly setBoxPx: (px: number) => void;
  /** Leaves the organise view; with a page's index, opens that page in the reading view. */
  readonly leave: (open?: number) => void;
  readonly press: (name: PageName, how: PagePress) => void;
  readonly selectAll: () => void;
  /** The pages a box touches, alone or added to the selection. */
  readonly selectBox: (names: readonly PageName[], adding: boolean) => void;
  /** Selects the pages a typed range names; answers what to say where it names none. */
  readonly selectRange: (text: string) => string | null;
  /** A step taken back or made again puts back the pages selected as it began, while the view is open. */
  readonly putBack: (selection: PageSelection) => void;
};

export function usePdfOrganiseView({
  pages,
  editing,
  page,
  onOpenPage,
}: {
  /** The pages in the live order; null while none is shown. */
  pages: readonly PageInfo[] | null;
  // An Editor in Editing.
  editing: boolean;
  // The page in view, by its index: selected as the view opens.
  page: number;
  // Takes the reading view to a page, by index.
  onOpenPage: (index: number) => void;
}): PdfOrganiseView {
  const [shown, setShown] = useState(false);
  const [selection, setSelection] = useState<PageSelection>(PageSelection.empty);
  const [boxPx, setBox] = useState(PDF_ORGANISE_BOX_PX);
  const open = shown && editing && pages !== null;
  const order = useMemo(() => pages?.map(({ name }) => name) ?? [], [pages]);
  const chosen = useMemo(
    () => (open ? PageSelection.inOrder(selection, order) : NONE),
    [open, selection, order],
  );

  const show = useCallback(() => {
    const here = pages?.[page];
    if (!editing || !pages || !here) return;
    setSelection(PageSelection.only(here.name));
    setShown(true);
    debugLog(`[pdf] organise-view shown=true pages=${pages.length}`);
    track('Pdf', 'Opened', 'OrganiseView');
  }, [editing, pages, page]);

  const leave = useCallback(
    (index?: number) => {
      setShown(false);
      setSelection(PageSelection.empty);
      debugLog(`[pdf] organise-view shown=false pages=${pages?.length ?? 0}`);
      if (index !== undefined) onOpenPage(index);
    },
    [pages, onOpenPage],
  );

  const press = useCallback(
    (name: PageName, how: PagePress) =>
      setSelection((before) => PageSelection.press(before, order, name, how)),
    [order],
  );
  const selectAll = useCallback(() => {
    setSelection(PageSelection.all(order));
    debugLog(`[pdf] pages-chosen by=all count=${order.length}`);
  }, [order]);
  const selectBox = useCallback((names: readonly PageName[], adding: boolean) => {
    setSelection((before) => PageSelection.box(before, names, adding));
    debugLog(`[pdf] pages-chosen by=box count=${names.length}`);
  }, []);
  const selectRange = useCallback(
    (text: string): string | null => {
      const choice = parsePageChoice(text, pages ?? []);
      if (!choice.ok) {
        debugLog(`[pdf] pages-range-refused reason=${choice.reason}`);
        return choice.words;
      }
      setSelection(PageSelection.pick(choice.indexes.map((index) => order[index]!)));
      debugLog(`[pdf] pages-chosen by=range count=${choice.indexes.length}`);
      return null;
    },
    [pages, order],
  );
  const putBack = useCallback(
    (back: PageSelection) => {
      if (open) setSelection(back);
    },
    [open],
  );
  const setBoxPx = useCallback(
    (px: number) =>
      setBox(Math.min(PDF_ORGANISE_MAX_BOX_PX, Math.max(PDF_ORGANISE_MIN_BOX_PX, Math.round(px)))),
    [],
  );

  const actions: OfficeActions = useMemo(
    () =>
      editing && pages
        ? { [ORGANISE_PAGES]: { run: open ? () => leave() : show, checked: open } }
        : {},
    [editing, pages, open, leave, show],
  );

  return {
    actions,
    open,
    selection,
    chosen,
    boxPx,
    setBoxPx,
    leave,
    press,
    selectAll,
    selectBox,
    selectRange,
    putBack,
  };
}
