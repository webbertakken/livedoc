'use client';

// A built field's properties (docs/specs/035-pdf-documents/building-fields.md "Properties"): while fields are built,
// Format > Field properties, or a double-click on a field built here, opens the side panel Field, which follows the
// selected field built here. General: its name (refused where malformed or another type's, asked where it joins a
// field of its type), type, lock, tooltip, visibility, read-only and required; Look: its border, line width, border
// style, fill, font, font size, text colour and rotation; Options by type; each one undo step. The tooltip, read-only,
// required, look and options are the field's: a change reaches every box built with its name; a box joining takes
// them. A field renamed
// keeps its value, moved to its new name where nothing else holds the old one and the new one holds none.
import { useCallback, useEffect, useMemo, useState } from 'react';
import type * as Y from 'yjs';
import {
  BUILT_FIELD_SHARED,
  BuiltFields,
  PdfChange,
  PdfLiveChanges,
  type BuiltField,
  type BuiltFieldGeneral,
  type BuiltFieldLook,
  type BuiltButtonAction,
  type BuiltFieldChoice,
  type BuiltFieldOptionProperties,
  type BuiltFieldProperties,
  type BuiltFieldId,
  type BuiltFieldType,
  type FieldValue,
  type PageName,
} from '@livedoc/pdf-documents';
import { debugLog } from '@/lib/debug-log';
import type { OfficeActions } from '@/lib/office/office-catalogue';
import { track } from '@/lib/telemetry';
import { checkName, isShownTwice, type PdfNamedField } from './pdf-field-naming';
import { choicesChanges, choicesRefusal } from './pdf-field-choices';
import { onValueChanges } from './pdf-field-on-value';
import { fieldPropertyChanged, type PdfFieldProperty } from './pdf-field-property-log';
import { FIELD_PROPERTIES } from './pdf-menus';

const NONE_FILLED: readonly FieldValue[] = [];

/** The copy with no built field selected. */
export const NO_FIELD_COPY = 'Select a field you built to see its properties.';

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
    readonly look: BuiltFieldLook;
    // Its Options as the panel shows them; a new field's where its type has none.
    readonly options: BuiltFieldOptionProperties;
    // The types it may change to, its own first.
    readonly types: readonly BuiltFieldType[];
    // Shown in two places, so it keeps its type.
    readonly shownTwice: boolean;
  } | null;
  // A type chosen, waiting on Change type or Keep.
  readonly askingType: BuiltFieldType | null;
  readonly setType: (type: BuiltFieldType) => void;
  readonly changeType: () => void;
  readonly keepType: () => void;
  // Why the name typed last was refused; null where it was not.
  readonly refused: string | null;
  // A name of another field of its type typed, waiting on join or keep apart.
  readonly asking: string | null;
  // Grows with each Keep apart, so the name's field shows the name again.
  readonly nameNonce: number;
  readonly setName: (typed: string) => void;
  readonly join: () => void;
  readonly keepApart: () => void;
  readonly setProperties: (next: Partial<BuiltFieldProperties>) => void;
  // The document's pages in order, which a button goes to.
  readonly pages: readonly PageName[];
  // A button's action: reset the form, or go to a page.
  readonly setAction: (action: BuiltButtonAction) => void;
  // A dropdown's or a list's options and default written whole; why the last were refused, null where they were not.
  readonly setChoices: (choices: readonly BuiltFieldChoice[], defaultOption: string) => void;
  readonly choicesRefused: string | null;
  // A tick box's on value or a radio button's option typed; why the last was refused, null where it was not.
  readonly setOnValue: (typed: string) => void;
  readonly onValueRefused: string | null;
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
  const theirs = joined
    ? {
        ...BuiltFields.general(joined),
        ...BuiltFields.look(joined),
        ...BuiltFields.optionProperties(joined),
      }
    : null;
  const shared = theirs
    ? Object.fromEntries(BUILT_FIELD_SHARED.map((key) => [key, theirs[key]] as const))
    : {};
  const { set, unset } = BuiltFields.delta(field, shared);
  const changes = [PdfChange.changeBuiltField(id, { set: { ...set, name: to }, unset })!];
  const was = values.find((value) => value.field === field.name);
  if (was && !isShownTwice(id, built, fileOwn) && !values.some((value) => value.field === to))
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
  const [choicesRefused, setChoicesRefused] = useState<{
    id: BuiltFieldId;
    copy: string;
  } | null>(null);
  const [onValueRefused, setOnValueRefused] = useState<{
    id: BuiltFieldId;
    copy: string;
  } | null>(null);
  const [askedType, setAskedType] = useState<{
    id: BuiltFieldId;
    type: BuiltFieldType;
  } | null>(null);
  const open = opened && building;
  const close = useCallback(() => setOpened(false), []);

  // The values filled, as they change, whoever filled them: a type is offered where it holds the field's.
  const [values, setValues] = useState<{ doc: Y.Doc | null; values: readonly FieldValue[] }>({
    doc: null,
    values: [],
  });
  useEffect(() => {
    if (!doc) return;
    const reread = () => setValues({ doc, values: PdfLiveChanges.fieldValues(doc) });
    reread();
    const root = doc.getMap('fieldValues');
    root.observeDeep(reread);
    return () => root.unobserveDeep(reread);
  }, [doc]);
  const filled = values.doc === doc ? values.values : NONE_FILLED;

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
    const askingType = askedType && askedType.id === selected ? askedType.type : null;
    const value = field
      ? (filled.find(({ field: name }) => name === field.name)?.value ?? null)
      : null;
    const shownTwice = selected ? isShownTwice(selected, built, fileOwn) : false;
    const types = field ? BuiltFields.typesFor(field, value) : [];

    const setType = (type: BuiltFieldType) => {
      if (!selected || !field || type === field.type || shownTwice || !types.includes(type)) return;
      setAskedType({ id: selected, type });
    };
    const changeType = () => {
      if (!selected || !field || !askingType) return;
      setAskedType(null);
      const changes = [PdfChange.builtField(selected, BuiltFields.retyped(field, askingType))];
      if (write(field.page, at, changes)) changed('type');
    };

    const changed = (property: PdfFieldProperty) => fieldPropertyChanged(property, at);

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

    const setProperties = (next: Partial<BuiltFieldProperties>) => {
      if (!selected || !field) return;
      const changes: PdfChange[] = [];
      const own = PdfChange.changeBuiltField(selected, BuiltFields.delta(field, next));
      if (own) changes.push(own);
      // The field's own properties reach every box built with its name.
      const shared = Object.fromEntries(
        Object.entries(next).filter(([key]) =>
          (BUILT_FIELD_SHARED as readonly string[]).includes(key),
        ),
      );
      for (const [other, box] of built) {
        if (other === selected || box.name !== field.name || box.type !== field.type) continue;
        // A tick box is on by default in every place it shows; one radio button of a group at most.
        const ticked =
          next.ticked === undefined
            ? {}
            : field.type === 'tick-box'
              ? { ticked: next.ticked }
              : next.ticked
                ? { ticked: false }
                : {};
        const change = PdfChange.changeBuiltField(
          other,
          BuiltFields.delta(box, { ...shared, ...ticked }),
        );
        if (change) changes.push(change);
      }
      if (changes.length === 0 || !write(field.page, at, changes)) return;
      const was = {
        ...BuiltFields.general(field),
        ...BuiltFields.look(field),
        ...BuiltFields.optionProperties(field),
      };
      for (const key of Object.keys(next) as (keyof BuiltFieldProperties)[])
        if (was[key] !== next[key]) changed(key);
    };

    const setOnValue = (typed: string) => {
      if (!selected || !field || !('option' in field)) return;
      const check = onValueChanges(filled, selected, field, typed, built);
      if (check.kind === 'refused') {
        debugLog('[pdf] field-refused reason=on-value');
        return setOnValueRefused({ id: selected, copy: check.copy });
      }
      setOnValueRefused(null);
      if (check.kind === 'changes' && write(field.page, at, check.changes)) changed('option');
    };

    const setAction = (action: BuiltButtonAction) => {
      if (!selected || !field || field.type !== 'button') return;
      const same =
        action === 'reset'
          ? field.action === 'reset'
          : field.action !== 'reset' && field.action.page === action.page;
      if (same) return;
      const change = PdfChange.changeBuiltField(selected, {
        set: { action: action === 'reset' ? action : { ...action } },
        unset: [],
      })!;
      if (write(field.page, at, [change])) changed('action');
    };

    const setChoices = (choices: readonly BuiltFieldChoice[], defaultOption: string) => {
      if (!selected || !field || !('options' in field)) return;
      const copy = choicesRefusal(choices);
      setChoicesRefused(copy ? { id: selected, copy } : null);
      if (copy) return debugLog('[pdf] field-refused reason=choices');
      const changes = choicesChanges(selected, field, choices, defaultOption, built);
      if (changes.length === 0 || !write(field.page, at, changes)) return;
      changed('options');
      if (BuiltFields.optionProperties(field).defaultOption !== defaultOption)
        changed('defaultOption');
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
        selected && field
          ? {
              id: selected,
              field,
              general: BuiltFields.general(field),
              look: BuiltFields.look(field),
              options: BuiltFields.optionProperties(field),
              types,
              shownTwice,
            }
          : null,
      askingType,
      setType,
      changeType,
      keepType: () => setAskedType(null),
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
      setProperties,
      setOnValue,
      pages: pages.map(({ name }) => name),
      setAction,
      setChoices,
      choicesRefused: choicesRefused && choicesRefused.id === selected ? choicesRefused.copy : null,
      onValueRefused: onValueRefused && onValueRefused.id === selected ? onValueRefused.copy : null,
      openOn,
      actions,
    };
  }, [
    selected,
    built,
    pages,
    typed,
    askedType,
    onValueRefused,
    choicesRefused,
    filled,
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
