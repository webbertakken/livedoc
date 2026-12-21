'use client';

// Duplicate across pages (docs/specs/035-pdf-documents/building-fields.md "Arranging fields": Across pages): Format >
// Duplicate across pages… asks the pages and whether each copy is the same field; Duplicate puts a copy of every field
// selected on each page chosen but their own, one step of undo, the selection staying selected. Pages that are only
// their own, or more copies than the file holds, are refused in words. Offered while building with fields selected.
import { useCallback, useMemo, useState } from 'react';
import {
  PDF_MAX_FIELDS,
  type BuiltField,
  type BuiltFieldId,
  type ObjectBounds,
  type PageName,
} from '@livedoc/pdf-documents';
import { debugLog } from '@/lib/debug-log';
import type { OfficeActions } from '@/lib/office/office-catalogue';
import { track } from '@/lib/telemetry';
import { fieldsAcrossPages, type FieldsAcrossRefusal } from './pdf-field-copies';
import { DUPLICATE_FIELDS_ACROSS } from './pdf-menus';

/** The dialog's words (building-fields.md "Across pages"). */
export const PdfFieldsAcrossCopy = {
  title: 'Duplicate across pages',
  pages: 'Pages to copy onto',
  joined: 'Same field on every page',
  action: 'Duplicate',
  refused: {
    'own-page': 'Choose pages other than this one.',
    'too-many': 'That is more copies than the file can hold. Use fewer pages.',
  } satisfies Record<FieldsAcrossRefusal, string>,
} as const;

/** What the dialog asks: the pages by index, null for all, and whether each copy is the same field. */
export type PdfFieldsAcrossForm = {
  readonly pages: readonly number[] | null;
  readonly joined: boolean;
};

/** The dialog: open while asking, on the selection's page, among the pages and their labels. */
export type PdfFieldsAcross = {
  readonly asking: boolean;
  /** The pages in the file, the selection's by its index, and each page's label, null where it has none. */
  readonly count: number;
  readonly current: number;
  readonly labels: readonly (string | null)[];
  readonly cancel: () => void;
  /** Makes the copies the form asks: the words where refused, null once made. */
  readonly make: (form: PdfFieldsAcrossForm) => string | null;
};

export function usePdfFieldsAcrossPages({
  picked,
  built,
  taken,
  pages,
  pageBoxes,
  copy,
}: {
  // The fields selected while building, the key field first; empty while not building.
  picked: readonly BuiltFieldId[];
  built: ReadonlyMap<BuiltFieldId, BuiltField>;
  // Every field's name, the file's and those built: copies of their own are named past them.
  taken: readonly string[];
  // The document's pages in order, each with its label where the file gives one.
  pages: readonly { readonly name: PageName; readonly label?: string | null }[];
  // Each page's box as drawn: copies are held on it.
  pageBoxes: ReadonlyMap<PageName, ObjectBounds>;
  copy: (copies: readonly BuiltField[], at: PageName) => readonly BuiltFieldId[] | null;
}): { actions: OfficeActions; across: PdfFieldsAcross } {
  const [asking, setAsking] = useState(false);
  const sources = useMemo(() => picked.flatMap((id) => built.get(id) ?? []), [picked, built]);
  const own = sources[0]?.page;
  const current = Math.max(
    0,
    pages.findIndex(({ name }) => name === own),
  );

  const make = useCallback(
    (form: PdfFieldsAcrossForm): string | null => {
      if (!own) return PdfFieldsAcrossCopy.refused['own-page'];
      const chosen = form.pages ? form.pages.flatMap((at) => pages[at] ?? []) : pages;
      const made = fieldsAcrossPages(sources, {
        pages: chosen.map(({ name }) => ({ name, box: pageBoxes.get(name) ?? null })),
        joined: form.joined,
        taken,
        room: PDF_MAX_FIELDS - taken.length,
        now: Date.now(),
      });
      if ('refused' in made) {
        debugLog(
          `[pdf] field-refused reason=${made.refused === 'too-many' ? 'limit' : 'own-page'}`,
        );
        return PdfFieldsAcrossCopy.refused[made.refused];
      }
      const ids = copy(made.copies, own);
      if (!ids) return PdfFieldsAcrossCopy.refused['too-many'];
      setAsking(false);
      track('Pdf', 'Duplicated', 'FieldsAcrossPages');
      const onto = new Set(made.copies.map(({ page }) => page)).size;
      debugLog(
        `[pdf] built-fields-spread pages=${onto} count=${ids.length} joined=${form.joined ? 'yes' : 'no'} page=${current + 1}`,
      );
      return null;
    },
    [own, pages, sources, pageBoxes, taken, copy, current],
  );

  const actions = useMemo(
    (): OfficeActions =>
      sources.length > 0 && pages.length > 1
        ? { [DUPLICATE_FIELDS_ACROSS]: { run: () => setAsking(true) } }
        : {},
    [sources.length, pages.length],
  );

  const labels = useMemo(() => pages.map(({ label }) => label ?? null), [pages]);
  const across = useMemo(
    (): PdfFieldsAcross => ({
      asking: asking && sources.length > 0,
      count: pages.length,
      current,
      labels,
      cancel: () => setAsking(false),
      make,
    }),
    [asking, sources.length, pages.length, current, labels, make],
  );

  return { actions, across };
}
