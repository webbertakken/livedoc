'use client';

// Copies of the fields built here selected (docs/specs/035-pdf-documents/building-fields.md "Arranging fields":
// Duplicate, The copies' grid): Edit > Duplicate copies them a step on; Format > Create multiple copies… asks a grid
// and fills it. Each copy is its own field, the copies made one step of undo and selected; a grid that leaves the page,
// or holds too many, is refused in words. Offered while building with fields selected.
import { useCallback, useMemo, useState } from 'react';
import {
  PDF_MAX_FIELDS,
  type BuiltField,
  type BuiltFieldId,
  type ObjectBounds,
} from '@livedoc/pdf-documents';
import { debugLog } from '@/lib/debug-log';
import type { OfficeActions } from '@/lib/office/office-catalogue';
import { track } from '@/lib/telemetry';
import {
  FIELD_GRID_GAP_MAX_MM,
  FIELD_GRID_MAX,
  fieldCopies,
  fieldGrid,
  type FieldGridRefusal,
} from './pdf-field-copies';
import { PDF_POINTS_PER_MM } from './pdf-page-crop';
import { CREATE_FIELD_COPIES, DUPLICATE } from './pdf-menus';

/** The copies' grid dialog's words (building-fields.md "The copies' grid"). */
export const PdfFieldGridCopy = {
  title: 'Create multiple copies',
  across: 'Across',
  down: 'Down',
  gapAcross: 'Gap across',
  gapDown: 'Gap down',
  unit: 'mm',
  action: 'Make copies',
  count: 'Use a whole number from 1 to 20.',
  gap: 'Use a gap from 0 to 100 mm.',
  refused: {
    'off-page': "The copies don't fit on the page. Use fewer copies or smaller gaps.",
    'too-many': 'That is more copies than a page can hold. Use fewer.',
  } satisfies Record<FieldGridRefusal, string>,
} as const;

/** What the grid dialog holds, as typed. */
export type PdfFieldGridForm = {
  readonly across: string;
  readonly down: string;
  readonly gapAcross: string;
  readonly gapDown: string;
};

/** (default) The grid dialog's first values (building-fields.md "The copies' grid"). */
export const FIELD_GRID_FORM: PdfFieldGridForm = {
  across: '1',
  down: '2',
  gapAcross: '2',
  gapDown: '2',
};

/** Why a form was refused: its field and its words. */
export type PdfFieldGridProblem = {
  readonly field: keyof PdfFieldGridForm | null;
  readonly words: string;
};

/** The grid dialog: open while asking. */
export type PdfFieldGrid = {
  readonly asking: boolean;
  readonly cancel: () => void;
  /** Makes the copies the form asks; the problem where refused, null once made. */
  readonly make: (form: PdfFieldGridForm) => PdfFieldGridProblem | null;
};

/** A count typed: a whole number from 1 to FIELD_GRID_MAX, or null. */
const countOf = (typed: string): number | null => {
  const value = Number(typed.trim());
  return /^\d+$/.test(typed.trim()) && value >= 1 && value <= FIELD_GRID_MAX ? value : null;
};

/** A gap typed in millimetres, a comma read as a point: within its range, or null. */
const gapOf = (typed: string): number | null => {
  const value = Number(typed.trim().replace(',', '.'));
  return typed.trim() !== '' &&
    Number.isFinite(value) &&
    value >= 0 &&
    value <= FIELD_GRID_GAP_MAX_MM
    ? value
    : null;
};

/** The form's first field that is out of range, or the grid it asks. */
export function readGridForm(
  form: PdfFieldGridForm,
):
  | {
      readonly across: number;
      readonly down: number;
      readonly gapAcross: number;
      readonly gapDown: number;
    }
  | PdfFieldGridProblem {
  const across = countOf(form.across);
  if (across === null) return { field: 'across', words: PdfFieldGridCopy.count };
  const down = countOf(form.down);
  if (down === null) return { field: 'down', words: PdfFieldGridCopy.count };
  const gapAcross = gapOf(form.gapAcross);
  if (gapAcross === null) return { field: 'gapAcross', words: PdfFieldGridCopy.gap };
  const gapDown = gapOf(form.gapDown);
  if (gapDown === null) return { field: 'gapDown', words: PdfFieldGridCopy.gap };
  return { across, down, gapAcross, gapDown };
}

export function usePdfFieldCopies({
  picked,
  built,
  taken,
  pageBox,
  pageNumber,
  copy,
  onCopied,
}: {
  // The fields selected while building, the key field first; empty while not building.
  picked: readonly BuiltFieldId[];
  built: ReadonlyMap<BuiltFieldId, BuiltField>;
  // Every field's name, the file's and those built: copies are named past them.
  taken: readonly string[];
  // The selected fields' page's box, as drawn; null until drawn.
  pageBox: ObjectBounds | null;
  // The selected fields' page's number, from 1, for the logs.
  pageNumber: number;
  copy: (copies: readonly BuiltField[]) => readonly BuiltFieldId[] | null;
  // The fields to select once copies are made.
  onCopied: (ids: readonly BuiltFieldId[]) => void;
}): { actions: OfficeActions; grid: PdfFieldGrid } {
  const [asking, setAsking] = useState(false);
  const sources = useMemo(() => picked.flatMap((id) => built.get(id) ?? []), [picked, built]);

  const duplicate = useCallback(() => {
    const ids = copy(fieldCopies(sources, { page: pageBox, taken, now: Date.now() }));
    if (!ids) return;
    onCopied(ids);
    track('Pdf', 'Duplicated', 'Fields');
    debugLog(`[pdf] built-fields-duplicated count=${ids.length} page=${pageNumber}`);
  }, [sources, pageBox, taken, copy, onCopied, pageNumber]);

  const make = useCallback(
    (form: PdfFieldGridForm): PdfFieldGridProblem | null => {
      const read = readGridForm(form);
      if ('words' in read) return read;
      const made = fieldGrid(sources, {
        ...read,
        gapAcross: read.gapAcross * PDF_POINTS_PER_MM,
        gapDown: read.gapDown * PDF_POINTS_PER_MM,
        page: pageBox,
        taken,
        room: PDF_MAX_FIELDS - taken.length,
        now: Date.now(),
      });
      if ('refused' in made) {
        debugLog(
          `[pdf] field-refused reason=${made.refused === 'too-many' ? 'limit' : 'off-page'}`,
        );
        return { field: null, words: PdfFieldGridCopy.refused[made.refused] };
      }
      const ids = made.copies.length > 0 ? copy(made.copies) : [];
      if (!ids) return { field: null, words: PdfFieldGridCopy.refused['too-many'] };
      setAsking(false);
      onCopied([...picked, ...ids]);
      track('Pdf', 'Duplicated', 'FieldGrid');
      debugLog(
        `[pdf] built-fields-copied across=${read.across} down=${read.down} count=${ids.length} page=${pageNumber}`,
      );
      return null;
    },
    [sources, pageBox, taken, copy, onCopied, picked, pageNumber],
  );

  const actions = useMemo(
    (): OfficeActions =>
      sources.length > 0
        ? {
            [DUPLICATE]: { run: duplicate },
            [CREATE_FIELD_COPIES]: { run: () => setAsking(true) },
          }
        : {},
    [sources.length, duplicate],
  );

  const grid = useMemo(
    (): PdfFieldGrid => ({
      asking: asking && sources.length > 0,
      cancel: () => setAsking(false),
      make,
    }),
    [asking, sources.length, make],
  );

  return { actions, grid };
}
