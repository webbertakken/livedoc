'use client';

// A PDF's fields on its surface (docs/specs/035-pdf-documents/fields.md "Filling", "The Fields panel"): the values
// filled and how a field sends one, every page's fields read for the tab order and the Fields panel, Highlight fields,
// Next field and Clear all fields. Composed here so the surface takes one thing: what its pages draw, what its Fields
// panel lists, its items, the keys it hears and what Clear all fields asks.
import { useCallback, useMemo, type KeyboardEvent } from 'react';
import type { FieldValue } from '@livedoc/pdf-documents';
import type { OfficeActions } from '@/lib/office/office-catalogue';
import type { PdfFieldsPanelRow } from './pdf-fields-panel';
import { usePdfFieldClearing, type PdfFieldClearing } from './usePdfFieldClearing';
import { usePdfFieldFilling, type PdfPageFilling } from './usePdfFieldFilling';
import { usePdfFieldHighlight } from './usePdfFieldHighlight';
import { usePdfFieldTabbing } from './usePdfFieldTabbing';
import { usePdfFormFields, type PdfFormFieldsRead } from './usePdfFormFields';
import type { PdfDocumentOpen } from './usePdfDocument';

type Ready = Extract<PdfDocumentOpen, { phase: 'ready' }>;

/** What the Fields panel lists, and where a press on a row goes. */
export type PdfFieldsListing = {
  readonly read: PdfFormFieldsRead;
  readonly filled: ReadonlyMap<string, FieldValue>;
  readonly onGo: (row: PdfFieldsPanelRow) => void;
};

const NONE_FILLED: ReadonlyMap<string, FieldValue> = new Map();

export function usePdfFields({
  ready,
  marking,
  editor,
  author,
  authorKey,
  ownerId,
  onProblem,
  listed,
  pages,
  page,
  goToPage,
  focusPages,
}: {
  ready: Ready | null;
  // Whether this session changes what Reviewing changes, in a mode that does (editing-modes.md).
  marking: boolean;
  // An Editor's session: Clear all fields empties every field, a Participant's their own values.
  editor: boolean;
  // Who fills: the change's author, and their adder key.
  author: string;
  authorKey: string | null;
  // The person, whose preferences hold Highlight fields.
  ownerId: string | null;
  onProblem: (problem: string) => void;
  // Whether the Fields panel is open.
  listed: boolean;
  // The pages' scroller, and the page in view by its index.
  pages: HTMLElement | null;
  page: number;
  goToPage: (index: number) => void;
  focusPages: () => void;
}): {
  filling: PdfPageFilling | null;
  listing: PdfFieldsListing;
  clearing: PdfFieldClearing;
  actions: OfficeActions;
  onKey: (event: KeyboardEvent<HTMLElement>) => boolean;
} {
  const filling = marking && ready !== null;
  const read = usePdfFormFields({
    engine: ready?.engine ?? null,
    pages: ready?.pages.length ?? 0,
    form: ready?.form ?? null,
    wanted: filling || listed,
  });
  const highlight = usePdfFieldHighlight({ ownerId, filling, onProblem });
  const tabbing = usePdfFieldTabbing({ fields: read.fields, pages, page, goToPage, filling });
  const pageFilling = usePdfFieldFilling({
    ready,
    marking,
    author,
    authorKey,
    focusPages,
    highlight: highlight.on,
    tab: tabbing.tab,
  });
  const filled = pageFilling?.filled ?? NONE_FILLED;
  const clearing = usePdfFieldClearing({
    ready,
    fields: read.fields,
    filled,
    editor,
    author,
    authorKey,
    page,
    filling,
  });

  // A row pressed: a field the person may fill takes the keys while fields take values; else its page shows.
  const { reach } = tabbing;
  const onGo = useCallback(
    (row: PdfFieldsPanelRow) => {
      if (filling && row.fillable) reach(row);
      else goToPage(row.page);
    },
    [filling, reach, goToPage],
  );
  const listing = useMemo(() => ({ read, filled, onGo }), [read, filled, onGo]);

  const actions = useMemo(
    () => ({ ...highlight.actions, ...tabbing.actions, ...clearing.actions }),
    [highlight.actions, tabbing.actions, clearing.actions],
  );
  return { filling: pageFilling, listing, clearing, actions, onKey: highlight.onKey };
}
