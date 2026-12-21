'use client';

// The writes of field building (docs/specs/035-pdf-documents/building-fields.md "The field tools", "Arranging
// fields"): a field made, fields deleted, fields given new rectangles, fields duplicated; each one step of the person's undo on its page,
// logged and counted. A place of a field of the file is given its new rectangle on its own entry (building-fields.md
// "A field of the file"). A refusal (a lock, a certification) is logged with its name and changes nothing.
import { useCallback } from 'react';
import {
  BuiltFields,
  FileFieldChanges,
  PDF_MAX_FIELDS,
  PdfChange,
  PdfChangeset,
  type BuiltField,
  type BuiltFieldId,
  type BuiltFieldType,
  type ObjectBounds,
  type PageName,
} from '@livedoc/pdf-documents';
import { debugLog } from '@/lib/debug-log';
import { track } from '@/lib/telemetry';
import type { PdfNamedField } from './pdf-field-naming';
import { FIELD_TOOL_NAMES } from './pdf-field-tools';
import { PDF_LOCAL_ORIGIN } from './pdf-undo';
import type { PdfBoxPlaced } from './usePdfBoxDrag';
import type { PdfFieldArranged, PdfFieldPlacement } from './usePdfFieldArrange';
import type { PdfFieldBuildingLive } from './usePdfFieldBuilding';

const NO_FILES: ReadonlyMap<BuiltFieldId, BuiltField> = new Map();

/** How fields were given new rectangles. */
export type PdfFieldPlaced = PdfBoxPlaced | PdfFieldArranged;

// Each written out, so the telemetry dashboard's scan reads every event this can send.
const PLACED: Readonly<Record<PdfFieldPlaced, () => void>> = {
  moved: () => track('Pdf', 'Changed', 'Field.Moved'),
  resized: () => track('Pdf', 'Changed', 'Field.Resized'),
  aligned: () => track('Pdf', 'Changed', 'Field.Aligned'),
  distributed: () => track('Pdf', 'Changed', 'Field.Distributed'),
  matched: () => track('Pdf', 'Changed', 'Field.Matched'),
  centred: () => track('Pdf', 'Changed', 'Field.Centred'),
};

export type PdfBuiltFieldWrites = {
  /** Every change as one undo step on `page`; whether it was written. */
  readonly write: (page: PageName, at: number, changes: readonly PdfChange[]) => boolean;
  /** A field of `type` made in `rect` on the page at `index`; its id, or null where refused. */
  readonly make: (type: BuiltFieldType, index: number, rect: ObjectBounds) => BuiltFieldId | null;
  /** The fields `ids` deleted, one step; whether they were. */
  readonly remove: (ids: readonly BuiltFieldId[]) => boolean;
  /**
   * Copies made, each an entry of its own, one step made on `from`, the first copy's page where none is said; their
   * ids, or null where refused. The caller counts them.
   */
  readonly copy: (copies: readonly BuiltField[], from?: PageName) => readonly BuiltFieldId[] | null;
  /** Fields given new rectangles, one step; whether they were. */
  readonly place: (placements: readonly PdfFieldPlacement[], how: PdfFieldPlaced) => boolean;
};

export function usePdfBuiltFieldWrites({
  live,
  built,
  files = NO_FILES,
  fileOwn,
}: {
  live: PdfFieldBuildingLive | null;
  built: ReadonlyMap<BuiltFieldId, BuiltField>;
  // The places of the file's own fields, each read as a field of its type, by place: moved as one built.
  files?: ReadonlyMap<BuiltFieldId, BuiltField>;
  // The file's own fields, by name and type: counted against the limit and the names taken.
  fileOwn: readonly PdfNamedField[];
}): PdfBuiltFieldWrites {
  const write = useCallback(
    (page: PageName, at: number, changes: readonly PdfChange[]): boolean => {
      if (!live) return false;
      const apply = () => {
        const result = PdfChangeset.apply(live.doc, changes, PDF_LOCAL_ORIGIN);
        return result.ok ? null : result.refusal;
      };
      const refusal = live.undo ? live.undo.step({ page }, apply) : apply();
      if (refusal) debugLog(`[pdf] built-field-failed page=${at + 1} reason=${refusal}`);
      return refusal === null;
    },
    [live],
  );

  /** Where a field stands: its page and that page's index, or null where it is gone. */
  const standing = useCallback(
    (id: BuiltFieldId | undefined) => {
      const field = id === undefined ? undefined : (built.get(id) ?? files.get(id));
      if (!field) return null;
      return {
        page: field.page,
        at: live?.pages.findIndex(({ name }) => name === field.page) ?? -1,
      };
    },
    [built, files, live],
  );

  const make = useCallback(
    (type: BuiltFieldType, index: number, rect: ObjectBounds): BuiltFieldId | null => {
      const page = live?.pages[index]?.name;
      if (!page) return null;
      if (built.size + fileOwn.length >= PDF_MAX_FIELDS) {
        debugLog('[pdf] field-refused reason=limit');
        return null;
      }
      const names = [...fileOwn, ...built.values()].map(({ name }) => name);
      const id = BuiltFields.fresh();
      const field = BuiltFields.made(
        type,
        BuiltFields.nameFor(type, names),
        page,
        rect,
        Date.now(),
      );
      if (!write(page, index, [PdfChange.builtField(id, field)])) return null;
      track('Pdf', 'Added', `Field.${FIELD_TOOL_NAMES[type]}`);
      debugLog(`[pdf] built-field-added type=${type} page=${index + 1}`);
      return id;
    },
    [live, built, fileOwn, write],
  );

  const remove = useCallback(
    (ids: readonly BuiltFieldId[]): boolean => {
      const where = standing(ids[0]);
      // A place of a file's field is named deleted, its own entry kept, so taking it back shows it as it was.
      const changes = ids.flatMap((id) =>
        built.has(id)
          ? [PdfChange.removeBuiltField(id)]
          : files.has(id)
            ? [PdfChange.removeFromFile(id, 'field')]
            : [],
      );
      if (!where || !write(where.page, where.at, changes)) return false;
      for (const _ of changes) {
        track('Pdf', 'Deleted', 'Field');
        debugLog(`[pdf] built-field-deleted page=${where.at + 1}`);
      }
      return true;
    },
    [built, files, standing, write],
  );

  const place = useCallback(
    (placements: readonly PdfFieldPlacement[], how: PdfFieldPlaced): boolean => {
      const where = standing(placements[0]?.id);
      const entries = live?.doc.getMap('fields');
      const changes = placements.flatMap(({ id, rect }) => {
        const change = FileFieldChanges.isId(id)
          ? PdfChange.changeFileField(id, { rect: [...rect] }, entries?.has(id) === true)
          : PdfChange.changeBuiltField(id, { set: { rect: [...rect] }, unset: [] });
        return change ? [change] : [];
      });
      if (!where || !write(where.page, where.at, changes)) return false;
      PLACED[how]();
      debugLog(`[pdf] built-field-placed how=${how} count=${changes.length} page=${where.at + 1}`);
      return true;
    },
    [standing, write, live],
  );

  const copy = useCallback(
    (copies: readonly BuiltField[], from?: PageName): readonly BuiltFieldId[] | null => {
      const page = from ?? copies[0]?.page;
      const at = live?.pages.findIndex(({ name }) => name === page) ?? -1;
      if (!page || at < 0) return null;
      if (built.size + fileOwn.length + copies.length > PDF_MAX_FIELDS) {
        debugLog('[pdf] field-refused reason=limit');
        return null;
      }
      const ids = copies.map(() => BuiltFields.fresh());
      const changes = copies.map((copy, each) => PdfChange.builtField(ids[each]!, copy));
      return write(page, at, changes) ? ids : null;
    },
    [live, built, fileOwn, write],
  );

  return { write, make, remove, place, copy };
}
