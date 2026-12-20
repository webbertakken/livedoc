'use client';

// A built field's properties (docs/specs/035-pdf-documents/building-fields.md "Properties"): while fields are built,
// Format > Field properties, or a double-click on a field built here, opens the side panel Field, which follows the
// selected field built here. General: its name (refused where malformed or another type's, asked where it joins a
// field of its type), tooltip, visibility, read-only and required, each one undo step. The tooltip, read-only and
// required are the field's: a change reaches every box built with its name; a box joining takes them. A field renamed
// keeps its value, moved to its new name where nothing else holds the old one and the new one holds none.
import { useCallback, useMemo, useState } from 'react';
import type * as Y from 'yjs';
import {
  BUILT_FIELD_SHARED,
  BuiltFields,
  PdfChange,
  PdfLiveChanges,
  type BuiltField,
  type BuiltFieldGeneral,
  type BuiltFieldId,
  type PageName,
} from '@livedoc/pdf-documents';
import { debugLog } from '@/lib/debug-log';
import type { OfficeActions } from '@/lib/office/office-catalogue';
import { track } from '@/lib/telemetry';
import { checkName, type PdfNamedField } from './pdf-field-naming';
import { FIELD_PROPERTIES } from './pdf-menus';

/** The copy with no built field selected. */
export const NO_FIELD_COPY = 'Select a field you built to see its properties.';

/** A General property as `[pdf] built-field-changed` names it. */
const PROPERTY_LOGS: Readonly<Record<keyof BuiltFieldGeneral | 'name', string>> = {
  name: 'name',
  tooltip: 'tooltip',
  visibility: 'visibility',
  readOnly: 'read-only',
  required: 'required',
};

export type PdfFieldProperties = {
  readonly open: boolean;
  readonly close: () => void;
  // Grows each time the panel is opened, so its first control takes the focus.
  readonly focusNonce: number;
  // The selected built field's; null with none selected.
  readonly field: {
    readonly id: BuiltFieldId;
    readonly field: BuiltField;
    readonly general: BuiltFieldGeneral;
  } | null;
  // Why the name typed last was refused; null where it was not.
  readonly refused: string | null;
  // A name of another field of its type typed, waiting on join or keep apart.
  readonly asking: string | null;
  // Grows with each Keep apart, so the name's field shows the name again.
  readonly nameNonce: number;
  readonly setName: (typed: string) => void;
  readonly join: () => void;
  readonly keepApart: () => void;
  readonly setGeneral: (next: Partial<BuiltFieldGeneral>) => void;
  // Opens the panel on a field built here, selecting it.
  readonly openOn: (id: BuiltFieldId) => void;
  readonly actions: OfficeActions;
};

/** The changes that write the name `to` on field `id`, its value moved with it where nothing else holds the old. */
function renameChanges(
  values: ReturnType<typeof PdfLiveChanges.fieldValues>,
  id: BuiltFieldId,
  field: BuiltField,
  to: string,
  built: ReadonlyMap<BuiltFieldId, BuiltField>,
  fileOwn: readonly PdfNamedField[],
  joined: BuiltField | null,
): PdfChange[] {
  const shared = joined
    ? Object.fromEntries(
        BUILT_FIELD_SHARED.map((key) => [key, BuiltFields.general(joined)[key]] as const),
      )
    : {};
  const { set, unset } = BuiltFields.generalDelta(field, shared);
  const changes = [PdfChange.changeBuiltField(id, { set: { ...set, name: to }, unset })!];
  const was = values.find((value) => value.field === field.name);
  const oldHeld =
    [...built].some(([other, { name }]) => other !== id && name === field.name) ||
    fileOwn.some(({ name }) => name === field.name);
  if (was && !oldHeld && !values.some((value) => value.field === to))
    changes.push(PdfChange.fill({ ...was, field: to }), PdfChange.clearField(field.name));
  return changes;
}

export function usePdfFieldProperties({
  building,
  doc,
  pages,
  built,
  selected,
  onSelect,
  fileOwn,
  write,
}: {
  // Whether fields are being built now.
  building: boolean;
  doc: Y.Doc | null;
  pages: readonly { readonly name: PageName }[];
  built: ReadonlyMap<BuiltFieldId, BuiltField>;
  selected: BuiltFieldId | null;
  onSelect: (id: BuiltFieldId) => void;
  // The file's own fields, which a name typed meets.
  fileOwn: readonly PdfNamedField[];
  // Changes written as one undo step on a page; whether they were.
  write: (page: PageName, at: number, changes: readonly PdfChange[]) => boolean;
}): PdfFieldProperties {
  const [opened, setOpened] = useState(false);
  const [focusNonce, setFocusNonce] = useState(0);
  const [nameNonce, setNameNonce] = useState(0);
  // A refusal or a question is the field's it was typed for: another field selected shows neither.
  const [typed, setTyped] = useState<{
    id: BuiltFieldId;
    refused: string | null;
    asking: string | null;
  } | null>(null);
  const open = opened && building;
  const close = useCallback(() => setOpened(false), []);

  const openOn = useCallback(
    (id: BuiltFieldId) => {
      onSelect(id);
      if (!opened) track('UI', 'Opened', 'PdfDocumentPanelFieldProperties');
      setOpened(true);
      setFocusNonce((n) => n + 1);
    },
    [onSelect, opened],
  );

  return useMemo((): PdfFieldProperties => {
    const field = selected ? (built.get(selected) ?? null) : null;
    const at = field ? pages.findIndex(({ name }) => name === field.page) : -1;
    const mine = typed && typed.id === selected ? typed : null;

    const changed = (property: keyof typeof PROPERTY_LOGS) => {
      debugLog(
        `[pdf] built-field-changed tab=general property=${PROPERTY_LOGS[property]} page=${at + 1}`,
      );
      track('Pdf', 'Changed', 'FieldProperty.General');
    };

    const rename = (to: string, joining: boolean) => {
      if (!selected || !field || !doc) return;
      const check = checkName(to, selected, built, fileOwn);
      const joined = check.kind === 'join' && check.with ? (built.get(check.with) ?? null) : null;
      const changes = renameChanges(
        PdfLiveChanges.fieldValues(doc),
        selected,
        field,
        to,
        built,
        fileOwn,
        joined,
      );
      if (!write(field.page, at, changes)) return;
      setTyped(null);
      changed('name');
      if (joining) debugLog(`[pdf] built-field-joined page=${at + 1}`);
    };

    const setName = (to: string) => {
      if (!selected || !field) return;
      const check = checkName(to, selected, built, fileOwn);
      switch (check.kind) {
        case 'unchanged':
          return setTyped(null);
        case 'malformed':
        case 'taken':
          debugLog('[pdf] field-refused reason=name');
          return setTyped({ id: selected, refused: check.copy, asking: null });
        case 'join':
          return setTyped({ id: selected, refused: null, asking: to });
        case 'free':
          return rename(to, false);
      }
    };

    const setGeneral = (next: Partial<BuiltFieldGeneral>) => {
      if (!selected || !field) return;
      const changes: PdfChange[] = [];
      const own = PdfChange.changeBuiltField(selected, BuiltFields.generalDelta(field, next));
      if (own) changes.push(own);
      // The field's own properties reach every box built with its name.
      const shared = Object.fromEntries(
        Object.entries(next).filter(([key]) =>
          (BUILT_FIELD_SHARED as readonly string[]).includes(key),
        ),
      );
      for (const [other, box] of built) {
        if (other === selected || box.name !== field.name || box.type !== field.type) continue;
        const change = PdfChange.changeBuiltField(other, BuiltFields.generalDelta(box, shared));
        if (change) changes.push(change);
      }
      if (changes.length === 0 || !write(field.page, at, changes)) return;
      for (const key of Object.keys(next) as (keyof BuiltFieldGeneral)[])
        if (BuiltFields.general(field)[key] !== next[key]) changed(key);
    };

    const actions: OfficeActions = building
      ? {
          [FIELD_PROPERTIES]: {
            run: () => {
              if (opened) return setOpened(false);
              track('UI', 'Opened', 'PdfDocumentPanelFieldProperties');
              setOpened(true);
              setFocusNonce((n) => n + 1);
            },
            checked: open,
          },
        }
      : {};

    return {
      open,
      close,
      focusNonce,
      field:
        selected && field ? { id: selected, field, general: BuiltFields.general(field) } : null,
      refused: mine?.refused ?? null,
      asking: mine?.asking ?? null,
      setName,
      join: () => {
        if (mine?.asking) rename(mine.asking, true);
      },
      nameNonce,
      keepApart: () => {
        setTyped(null);
        setNameNonce((n) => n + 1);
      },
      setGeneral,
      openOn,
      actions,
    };
  }, [
    selected,
    built,
    pages,
    typed,
    doc,
    fileOwn,
    write,
    building,
    opened,
    open,
    close,
    focusNonce,
    nameNonce,
    openOn,
  ]);
}
