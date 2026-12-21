'use client';

// Inserting, duplicating and reversing pages on a PDF's surface (docs/specs/035-pdf-documents/organising-pages.md
// "Moving and duplicating", "Inserting"): an Editor's, in Editing. Pages > Duplicate copies the pages selected in the
// organise view after the last of them, or the page in view after it,
// a thumbnail dropped with ⌥ copies its page to the gap, and a paste of a copy copies its pages after a page; Pages >
// Insert ▸ Blank page and ⌘⇧T ask where a blank page goes; Pages > Reverse order reverses the pages selected, or every page. Each is one undo
// step, said politely, and the view goes to the first new page. On a signed file, Editing's question comes first
// (signing.md "Changes after a signature").
import { useCallback, useMemo, useRef, useState } from 'react';
import type { PageName } from '@livedoc/pdf-documents';
import { useToast } from '@/hooks/ui/useToast';
import type { OfficeActions } from '@/lib/office/office-catalogue';
import { PdfEditAnyway } from './pdf-edit-anyway';
import { PAGES_DUPLICATE, PAGES_INSERT_BLANK, PAGES_REVERSE } from './pdf-menus';
import {
  duplicatePdfPages,
  insertBlankPdfPage,
  type BlankPagePlace,
  type PdfPagesInserted,
} from './pdf-page-insert';
import { reversePdfPages } from './pdf-page-reverse';
import type { PdfDocumentOpen } from './usePdfDocument';

type Ready = Extract<PdfDocumentOpen, { phase: 'ready' }>;

const NONE: readonly PageName[] = [];

/** What inserting says `(default)` (organising-pages.md "Moving and duplicating", "Inserting", "Errors"). */
export const PdfPageInsertsCopy = {
  blankTitle: 'Insert a blank page',
  where: 'Where',
  places: (page: number): Record<BlankPagePlace, string> => ({
    after: `After page ${page + 1}`,
    before: `Before page ${page + 1}`,
    start: 'At the start',
    end: 'At the end',
  }),
  action: 'Insert',
  blankInserted: (where: BlankPagePlace, page: number) =>
    ({
      after: `Blank page inserted after page ${page + 1}.`,
      before: `Blank page inserted before page ${page + 1}.`,
      start: 'Blank page inserted at the start.',
      end: 'Blank page inserted at the end.',
    })[where],
  duplicated: (count: number, first: number) =>
    count === 1 ? `Page ${first + 1} duplicated.` : `${count} pages duplicated.`,
  reversed: 'Page order reversed.',
  tooMany: 'A PDF holds at most 100,000 pages.',
} as const;

/** An operation held while Editing's question is open on a signed file. */
type Held = { readonly run: () => void; readonly sentence: string };

export type PdfPageInserts = {
  readonly actions: OfficeActions;
  /** Whether pages may be inserted here: an Editor's, in Editing. */
  readonly canInsert: boolean;
  /** The blank page's question: the page in view it is asked beside, by index; null while closed. */
  readonly askingBlank: { readonly page: number } | null;
  /** Editing's question on a signed file, before the operation; null otherwise. */
  readonly invalidating: string | null;
  /** What the last operation said, for the polite announcement. */
  readonly said: string;
  /** Duplicates the pages named to the gap `to` (0 before the first page). */
  readonly duplicate: (pages: readonly PageName[], to: number) => void;
  /** Asks where a blank page goes, beside the page at `page` (by index). */
  readonly askBlank: (page: number) => void;
  /** Reverses the order of the pages named. */
  readonly reverse: (pages: readonly PageName[]) => void;
  /** The blank page's answer. */
  readonly insertBlank: (where: BlankPagePlace) => void;
  readonly editAnyway: () => void;
  readonly cancel: () => void;
  /** Runs an insert made elsewhere at once, or after Editing's question on a signed file. */
  readonly guard: (act: () => void) => void;
  /** Says what an insert made elsewhere did and takes the view to its first page, or says why it was refused. */
  readonly land: (inserted: PdfPagesInserted | null, words: () => string) => void;
};

export function usePdfPageInserts({
  ready,
  editing,
  page,
  onLanded,
  chosen = NONE,
}: {
  ready: Ready | null;
  // An Editor in Editing.
  editing: boolean;
  // The page in view, by its index: what Duplicate copies and a blank page goes beside where no page is selected.
  page: number;
  // The pages selected in the organise view, in the live order: what the menu acts on where any are.
  chosen?: readonly PageName[];

  // Takes the view to a page, by name, once it is shown.
  onLanded: (name: PageName) => void;
}): PdfPageInserts {
  const toast = useToast();
  const [askingBlank, setAskingBlank] = useState<{ readonly page: number } | null>(null);
  const [held, setHeld] = useState<Held | null>(null);
  const [said, setSaid] = useState('');
  // The duplicate being read: one replaced before its file's names are read is never made.
  const reading = useRef(0);
  const canInsert = editing && ready !== null;

  // Runs `act` at once, or after Editing's question on a signed file.
  const guarded = useCallback(
    (act: () => void) => {
      if (!canInsert || !ready) return;
      const sentence = PdfEditAnyway.asks(ready.binding.doc, ready.storedFile);
      if (sentence) setHeld({ run: act, sentence });
      else act();
    },
    [canInsert, ready],
  );

  const landed = useCallback(
    (inserted: PdfPagesInserted | null, words: () => string) => {
      if (!inserted) return;
      if (!inserted.ok) {
        if (inserted.refusal === 'too-many') toast.error(PdfPageInsertsCopy.tooMany);
        return;
      }
      setSaid(words());
      onLanded(inserted.name);
    },
    [toast, onLanded],
  );

  const duplicateNow = useCallback(
    async (pages: readonly PageName[], to: number) => {
      if (!ready) return;
      const asked = (reading.current += 1);
      // The names the file shown gives the marks and links on each page copied: their copies are named from them.
      const fileNames = new Map<PageName, readonly string[]>();
      for (const name of pages) {
        const index = ready.pages.findIndex((each) => each.name === name);
        if (index < 0) continue;
        const [marks, links] = await Promise.all([
          ready.engine.fileMarks(index),
          ready.engine.links(index),
        ]);
        fileNames.set(name, [
          ...marks.map(({ id }) => id),
          ...links.flatMap(({ id }) => (id ? [id] : [])),
        ]);
      }
      if (asked !== reading.current) return;
      const inserted = duplicatePdfPages(
        {
          doc: ready.binding.doc,
          undo: ready.undo,
          storedPages: ready.storedPages,
          pages: ready.pages,
        },
        pages,
        to,
        fileNames,
      );
      const source = ready.pages.findIndex(({ name }) => name === pages[0]);
      landed(inserted, () =>
        PdfPageInsertsCopy.duplicated(inserted?.ok ? inserted.count : 0, source),
      );
    },
    [ready, landed],
  );

  const duplicate = useCallback(
    (pages: readonly PageName[], to: number) => guarded(() => void duplicateNow(pages, to)),
    [guarded, duplicateNow],
  );

  const insertBlank = useCallback(
    (where: BlankPagePlace) => {
      if (!askingBlank) return;
      const at = askingBlank.page;
      setAskingBlank(null);
      guarded(() => {
        if (!ready) return;
        const inserted = insertBlankPdfPage(
          {
            doc: ready.binding.doc,
            undo: ready.undo,
            storedPages: ready.storedPages,
            pages: ready.pages,
          },
          at,
          where,
        );
        landed(inserted, () => PdfPageInsertsCopy.blankInserted(where, at));
      });
    },
    [askingBlank, guarded, ready, landed],
  );

  const reverse = useCallback(
    (pages: readonly PageName[]) =>
      guarded(() => {
        if (!ready) return;
        const count = reversePdfPages(
          { doc: ready.binding.doc, undo: ready.undo, storedPages: ready.storedPages },
          pages,
        );
        if (count > 0) setSaid(PdfPageInsertsCopy.reversed);
      }),
    [guarded, ready],
  );

  const askBlank = useCallback(
    (at: number) => {
      if (canInsert) setAskingBlank({ page: at });
    },
    [canInsert],
  );

  const actions: OfficeActions = useMemo(() => {
    const here = ready?.pages[page];
    if (!canInsert || !here || !ready) return {};
    const names = ready.pages.map(({ name }) => name);
    // The pages selected, or the page in view; the last of them is where copies and a blank page go after.
    const pages = chosen.length > 0 ? chosen : [here.name];
    const last = Math.max(...pages.map((name) => names.indexOf(name)));
    const reversing = chosen.length > 1 ? chosen : names;
    return {
      [PAGES_DUPLICATE]: { run: () => duplicate(pages, last + 1) },
      [PAGES_INSERT_BLANK]: { run: () => askBlank(last) },
      ...(reversing.length > 1 ? { [PAGES_REVERSE]: { run: () => reverse(reversing) } } : {}),
    };
  }, [canInsert, ready, page, chosen, duplicate, askBlank, reverse]);

  const editAnyway = useCallback(() => {
    if (!held || !ready) return;
    PdfEditAnyway.keep(ready.storedFile);
    setHeld(null);
    held.run();
  }, [held, ready]);
  const cancel = useCallback(() => {
    reading.current += 1;
    setAskingBlank(null);
    setHeld(null);
  }, []);

  return {
    actions,
    canInsert,
    askingBlank,
    invalidating: held?.sentence ?? null,
    said,
    duplicate,
    askBlank,
    reverse,
    insertBlank,
    editAnyway,
    cancel,
    guard: guarded,
    land: landed,
  };
}
