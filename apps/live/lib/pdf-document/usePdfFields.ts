'use client';

// A PDF's fields on its surface (docs/specs/035-pdf-documents/fields.md "Filling", "The Fields panel"): the values
// filled and how a field sends one, every page's fields read for the tab order and the Fields panel, Highlight fields,
// Next field and Clear all fields. Composed here so the surface takes one thing: what its pages draw, what its Fields
// panel lists, its items, the keys it hears, what Clear all fields asks and Export field data's format.
import { useCallback, useMemo, type KeyboardEvent } from 'react';
import type { FieldValue } from '@livedoc/pdf-documents';
import type { OfficeActions } from '@/lib/office/office-catalogue';
import type { FieldPictureSend } from './pdf-field-picture';
import type { PdfFieldsPanelRow } from './pdf-fields-panel';
import { usePdfFieldClearing, type PdfFieldClearing } from './usePdfFieldClearing';
import { usePdfFieldData, type PdfFieldDataExporting } from './usePdfFieldData';
import { usePdfFieldFilling, type PdfPageFilling } from './usePdfFieldFilling';
import { usePdfFieldHighlight } from './usePdfFieldHighlight';
import { usePdfRememberedEntries } from './usePdfRememberedEntries';
import { usePdfFieldTabbing } from './usePdfFieldTabbing';
import { usePdfFormFields, type PdfFormFields, type PdfFormFieldsRead } from './usePdfFormFields';
import type { PdfDocumentOpen } from './usePdfDocument';
import type { PdfCalculationOrder } from './usePdfCalculationOrder';
import type { PdfFieldDetection } from './usePdfFieldDetection';
import type { PdfFieldsReorder } from './usePdfFieldTabOrder';

type Ready = Extract<PdfDocumentOpen, { phase: 'ready' }>;

/** What the Fields panel lists, and where a press on a row goes. */
export type PdfFieldsListing = {
  readonly read: PdfFormFieldsRead;
  readonly filled: ReadonlyMap<string, FieldValue>;
  readonly onGo: (row: PdfFieldsPanelRow) => void;
  /** While fields are built, a field moved in its page's tab order by hand (usePdfFieldTabOrder.ts). */
  readonly reorder?: PdfFieldsReorder | null;
  /** While fields are built, the calculation order (usePdfCalculationOrder.ts). */
  readonly calculation?: PdfCalculationOrder | null;
  /** While fields are built, Detect fields (usePdfFieldDetection.ts), and where a proposal's page is gone to. */
  readonly detection?: PdfFieldDetection | null;
  readonly onGoToPage?: (index: number) => void;
};

const NONE_FILLED: ReadonlyMap<string, FieldValue> = new Map();

/** The fields with every picture field read-only: where no picture may be sent (fields.md "Picture fields"). */
const picturesFixed = (fields: PdfFormFields): PdfFormFields =>
  fields.map((page) =>
    page.map((field) => (field.type === 'picture' ? { ...field, readOnly: true } : field)),
  );

export function usePdfFields({
  ready,
  marking,
  editor,
  author,
  authorKey,
  ownerId,
  onProblem,
  sendPicture,
  listed,
  building = false,
  pages,
  page,
  goToPage,
  focusPages,
  documentName,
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
  onProblem: (problem: string | null) => void;
  // Sends a picture field's picture for the document; null where the deployment stores no files.
  sendPicture: FieldPictureSend | null;
  // Whether the Fields panel is open.
  listed: boolean;
  // Whether fields are being built, which names a new field past the file's (building-fields.md "The field tools").
  building?: boolean;
  // The pages' scroller, and the page in view by its index.
  pages: HTMLElement | null;
  page: number;
  goToPage: (index: number) => void;
  focusPages: () => void;
  // The document's name: what an exported field data file is named for.
  documentName: string;
}): {
  filling: PdfPageFilling | null;
  listing: PdfFieldsListing;
  clearing: PdfFieldClearing;
  // Export field data's question of the format.
  exporting: PdfFieldDataExporting;
  actions: OfficeActions;
  onKey: (event: KeyboardEvent<HTMLElement>) => boolean;
} {
  const filling = marking && ready !== null;
  const form = usePdfFormFields({
    engine: ready?.engine ?? null,
    pages: ready?.pages.length ?? 0,
    shown: ready?.pages ?? null,
    form: ready?.form ?? null,
    wanted: filling || listed || building,
  });
  const read = useMemo(
    () => (sendPicture || !form.fields ? form : { ...form, fields: picturesFixed(form.fields) }),
    [form, sendPicture],
  );
  const highlight = usePdfFieldHighlight({ ownerId, filling, onProblem });
  const remembered = usePdfRememberedEntries(ownerId);
  const tabbing = usePdfFieldTabbing({ fields: read.fields, pages, page, goToPage, filling });
  const pageFilling = usePdfFieldFilling({
    ready,
    marking,
    author,
    authorKey,
    focusPages,
    highlight: highlight.on,
    remembered,
    tab: tabbing.tab,
    sendPicture,
    onProblem,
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

  const fieldData = usePdfFieldData({
    ready,
    fields: read.fields,
    filling,
    documentName,
    author,
    authorKey,
    page,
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
    () => ({
      ...highlight.actions,
      ...tabbing.actions,
      ...clearing.actions,
      ...fieldData.actions,
    }),
    [highlight.actions, tabbing.actions, clearing.actions, fieldData.actions],
  );
  return {
    filling: pageFilling,
    listing,
    clearing,
    exporting: fieldData.exporting,
    actions,
    onKey: highlight.onKey,
  };
}
