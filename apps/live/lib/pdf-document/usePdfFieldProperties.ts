'use client';

// A built field's properties (docs/specs/035-pdf-documents/building-fields.md "Properties"): while fields are built,
// Format > Field properties, or a double-click on a field built here, opens the side panel Field, which follows the
// selected field built here. General: its name (refused where malformed or another type's, asked where it joins a
// field of its type), type, lock, tooltip, visibility, read-only and required; Look: its border, line width, border
// style, fill, font, font size, text colour and rotation; Options by type; each one undo step. The tooltip, read-only,
// required, look and options are the field's: a change reaches every box built with its name; a box joining takes
// them. A field renamed
// keeps its value, moved to its new name where nothing else holds the old one and the new one holds none. A field of
// the file (building-fields.md "A field of the file") is selected and shown as one built here, its name and type its
// own, its look as the stored file has it; its General and Look are written on its place's entry as whole values, its
// tooltip, read-only, required and look on every place of its name.
import { useCallback, useEffect, useMemo, useState } from 'react';
import type * as Y from 'yjs';
import {
  BUILT_FIELD_LOOK,
  BUILT_FIELD_SHARED,
  BuiltFields,
  FileFieldChanges,
  type FileFieldChange,
  type FileFieldPlaceId,
  PdfChange,
  PdfLiveChanges,
  optionKeysOf,
  type BuiltField,
  type BuiltFieldGeneral,
  type BuiltFieldLook,
  type BuiltButtonAction,
  type BuiltFieldDatePattern,
  type BuiltFieldFormat,
  type BuiltFieldCalculation,
  type BuiltFieldChoice,
  type BuiltFieldRange,
  type BuiltFieldOptionProperties,
  type BuiltFieldProperties,
  type BuiltFieldId,
  type BuiltFieldType,
  type FieldValue,
  type FileFieldProperties,
  type FileFieldTheFiles,
  FILE_FIELD_SCRIPT_TABS,
  BUILT_FIELD_DATE_PATTERNS,
  BuiltFieldCalculations,
  type FileFieldScriptTab,
  type PageName,
} from '@livedoc/pdf-documents';
import { debugLog } from '@/lib/debug-log';
import type { OfficeActions } from '@/lib/office/office-catalogue';
import { track } from '@/lib/telemetry';
import { checkName, isShownTwice, type PdfNamedField } from './pdf-field-naming';
import { fieldTypeSettings, refusedFor, type FieldRefusal } from './pdf-field-type-settings';
import { fieldPropertyChanged, type PdfFieldProperty } from './pdf-field-property-log';
import { FIELD_PROPERTIES } from './pdf-menus';
import { placesOfField, type PdfFilePlace } from './pdf-file-field-places';
import { choicesRefusal } from './pdf-field-choices';
import type { PdfFileFieldProperties } from './usePdfFileFieldProperties';

const NONE_FILLED: readonly FieldValue[] = [];
const NO_FILE_PROPERTIES: PdfFileFieldProperties = new Map();
const NOTHING_THE_FILES: FileFieldTheFiles = {};

/**
 * What of a place's properties the panel does not offer, each while that property is the file's (not changed here); a
 * format chosen, None too, stands over a date's pattern.
 */
function theFilesOf(
  read: FileFieldProperties | undefined,
  change: FileFieldChange,
): FileFieldTheFiles {
  if (!read) return NOTHING_THE_FILES;
  const formatted = change.format !== undefined || change.datePattern !== undefined;
  const kept = Object.entries(read.theFiles).filter(([key]) =>
    key === 'format' || key === 'datePattern'
      ? !formatted
      : change[key as keyof FileFieldChange] === undefined,
  );
  return kept.length === 0 ? NOTHING_THE_FILES : Object.fromEntries(kept);
}

/** The change key each tab's scripts are held by: Format's by `format` (a date's pattern under it too). */
const SCRIPT_KEYS: Readonly<Record<FileFieldScriptTab, 'format' | 'range' | 'calculation'>> = {
  format: 'format',
  validate: 'range',
  calculate: 'calculation',
};

/** A place's custom scripts, each tab's while its scripts are the file's (not changed or removed here). */
function customOf(
  read: FileFieldProperties | undefined,
  change: FileFieldChange,
): FileFieldCustomScripts {
  if (!read) return NO_CUSTOM;
  const kept = FILE_FIELD_SCRIPT_TABS.flatMap((tab) => {
    const scripts = read.scripts.custom[tab];
    const changed =
      change[SCRIPT_KEYS[tab]] !== undefined ||
      (tab === 'format' && change.datePattern !== undefined);
    return scripts && !changed ? [[tab, scripts] as const] : [];
  });
  return kept.length === 0 ? NO_CUSTOM : Object.fromEntries(kept);
}

/** A field's custom scripts by the tab that shows each; none for a field built here. */
export type FileFieldCustomScripts = Partial<Record<FileFieldScriptTab, readonly string[]>>;
const NO_CUSTOM: FileFieldCustomScripts = {};

/** The copy with no field selected. */
export const NO_FIELD_COPY = 'Select a field to see its properties.';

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
    // A place of a field the file arrived with: its name and type its own.
    readonly ofFile: boolean;
    // What of its look the panel does not offer, as the file has it, while it is the file's; none for a field built.
    readonly theFiles: FileFieldTheFiles;
    // A field of the file's scripts not understood, by their tab, while they are the file's.
    readonly custom: FileFieldCustomScripts;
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
  // A text field's Format, null for none, and a date field's pattern: the field's, on every box built with its name.
  readonly setFormat: (format: BuiltFieldFormat | null) => void;
  readonly setDatePattern: (pattern: BuiltFieldDatePattern) => void;
  // A text field's Validate and Calculate, null for none; a formula typed, checked first. The field's own.
  readonly setRange: (range: BuiltFieldRange | null) => void;
  readonly setCalculation: (calculation: BuiltFieldCalculation | null) => void;
  readonly setFormula: (typed: string) => void;
  // A field of the file's custom script removed: the tab's scripts taken away, the tab then None.
  readonly removeScript: (tab: FileFieldScriptTab) => void;
  readonly formulaRefused: string | null;
  // The document's other text fields by full name, in order, which a calculation reads.
  readonly textFields: readonly string[];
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
  filePlaces,
  fileChanges,
  fileProperties = NO_FILE_PROPERTIES,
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
  // The places of the file's own fields, and what was changed of them (building-fields.md "A field of the file").
  filePlaces: ReadonlyMap<FileFieldPlaceId, PdfFilePlace>;
  fileChanges: ReadonlyMap<FileFieldPlaceId, FileFieldChange>;
  // The look of each place of the file's fields, as the stored file has it.
  fileProperties?: PdfFileFieldProperties;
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
  // Each refusal is the field's it was typed for: another field selected shows none.
  const [formulaRefused, setFormulaRefused] = useState<FieldRefusal | null>(null);
  const [choicesRefused, setChoicesRefused] = useState<FieldRefusal | null>(null);
  const [onValueRefused, setOnValueRefused] = useState<FieldRefusal | null>(null);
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

  // The document's fields by full name, the file's and those built, and which of them are text fields.
  const { fieldNames, textNames } = useMemo(() => {
    const all = [...fileOwn, ...[...built.values()].map(({ name, type }) => ({ name, type }))];
    return {
      fieldNames: new Set(all.map(({ name }) => name)),
      textNames: new Set(
        all.filter(({ type }) => type === 'text' || type === 'date').map(({ name }) => name),
      ),
    };
  }, [fileOwn, built]);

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
    const filePlace = selected ? (filePlaces.get(selected) ?? null) : null;
    const ofFile = filePlace !== null;
    const changeOf = (id: FileFieldPlaceId) => fileChanges.get(id) ?? {};
    const field = selected
      ? (built.get(selected) ??
        (filePlace
          ? FileFieldChanges.asBuilt(
              filePlace.place,
              filePlace.page,
              changeOf(selected),
              fileProperties.get(selected),
            )
          : null))
      : null;
    const at = field ? pages.findIndex(({ name }) => name === field.page) : -1;
    const mine = typed && typed.id === selected ? typed : null;
    const askingType = askedType && askedType.id === selected ? askedType.type : null;
    const value = field
      ? (filled.find(({ field: name }) => name === field.name)?.value ?? null)
      : null;
    const shownTwice = selected && !ofFile ? isShownTwice(selected, built, fileOwn) : false;
    const types = field ? (ofFile ? [field.type] : BuiltFields.typesFor(field, value)) : [];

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
      if (!selected || !field || ofFile) return;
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

    /** A file's field's General and Look written on its place, the field's own on every place of its name. */
    /**
     * A file's field's General, Look and Options written on its place, the field's own on every place of its name; a
     * tick box on by default in every place, a radio button chosen so taking the others of its group off.
     */
    const setFileProperties = (
      next: Partial<BuiltFieldProperties>,
      choices?: readonly BuiltFieldChoice[],
    ) => {
      if (!selected || !filePlace || !field || !doc) return;
      const entries = doc.getMap('fields');
      // What the panel does not offer shows as the file's own choice: any choice of the panel's changes it.
      const shownOf = (id: FileFieldPlaceId) => {
        const place = filePlaces.get(id);
        if (!place) return null;
        const read = fileProperties.get(id);
        const own = theFilesOf(read, changeOf(id));
        const offered = ([key]: readonly [string, unknown]) => !(key in own);
        return {
          ...FileFieldChanges.general(place.place, changeOf(id)),
          ...Object.fromEntries(
            Object.entries(FileFieldChanges.look(read, changeOf(id))).filter(offered),
          ),
          ...Object.fromEntries(
            Object.entries(FileFieldChanges.options(place.place.type, read, changeOf(id))).filter(
              offered,
            ),
          ),
        };
      };
      // The Options its type holds; a button of the file keeps its words and action, the file's.
      const optionKeys: readonly string[] = field.type === 'button' ? [] : optionKeysOf(field.type);
      const taken = Object.fromEntries(
        Object.entries(next).filter(
          ([key]) =>
            key in BuiltFields.general(field) ||
            key in BUILT_FIELD_LOOK ||
            optionKeys.includes(key),
        ),
      );
      const { set: delta } = FileFieldChanges.delta(shownOf(selected)!, taken);
      const set = choices ? { ...delta, choices } : delta;
      const ticked =
        set.ticked === undefined
          ? {}
          : field.type === 'tick-box'
            ? { ticked: set.ticked }
            : set.ticked
              ? { ticked: false }
              : {};
      const shared = { ...FileFieldChanges.shared(set), ...ticked };
      const changes = [selected, ...placesOfField(selected, filePlaces)].flatMap((id) => {
        const shown = shownOf(id);
        const own = id === selected ? set : FileFieldChanges.delta(shown!, shared).set;
        const change = shown ? PdfChange.changeFileField(id, own, entries.has(id)) : null;
        return change ? [change] : [];
      });
      if (changes.length === 0 || !write(field.page, at, changes)) return;
      for (const key of Object.keys(set))
        changed(key === 'choices' ? 'options' : (key as keyof BuiltFieldProperties));
    };

    /** A file's dropdown's or list's options and default, checked as a built one's, on every place of its name. */
    const setFileChoices = (choices: readonly BuiltFieldChoice[], defaultOption: string) => {
      if (!selected) return;
      const copy = choicesRefusal(choices);
      setChoicesRefused(copy ? { id: selected, copy } : null);
      if (copy) return debugLog('[pdf] field-refused reason=choices');
      // A stored value left empty is the shown name.
      const whole = choices.map(({ text, value }) => ({ text, value: value || text }));
      const chosen = whole.some(({ text }) => text === defaultOption) ? defaultOption : '';
      setFileProperties({ defaultOption: chosen }, whole);
    };

    /**
     * A file's field's Format, Validate or Calculate written whole on every place of its name, None as null; unless it
     * is what the panel shows already, the file's own and none of it kept apart (building-fields.md "A field of the
     * file": Format, Validate and Calculate).
     */
    const writeFileScript = (
      key: 'format' | 'datePattern' | 'range' | 'calculation',
      value: unknown,
    ): boolean => {
      if (!selected || !filePlace || !field || !doc) return false;
      const entries = doc.getMap('fields');
      const changes = [selected, ...placesOfField(selected, filePlaces)].flatMap((id) => {
        const change = PdfChange.changeFileField(id, { [key]: value }, entries.has(id));
        return change ? [change] : [];
      });
      return write(field.page, at, changes);
    };
    const setFileScript = (
      key: 'format' | 'datePattern' | 'range' | 'calculation',
      value: unknown,
    ) => {
      if (!selected || !field) return;
      const shown = (field as Partial<Record<typeof key, unknown>>)[key] ?? null;
      const kept = theFilesOf(fileProperties.get(selected), changeOf(selected));
      const apart = key === 'format' || key === 'datePattern' ? kept[key] : undefined;
      if (apart === undefined && JSON.stringify(shown) === JSON.stringify(value)) return;
      if (writeFileScript(key, value)) changed(key);
    };
    const removeScript = (tab: FileFieldScriptTab) => {
      if (!ofFile || !writeFileScript(SCRIPT_KEYS[tab], null)) return;
      debugLog(`[pdf] field-script-removed tab=${tab} page=${at + 1}`);
      track('Pdf', 'Removed', 'FieldScript');
    };
    // A field of the file's Format, Validate and Calculate, as a field built here's are set and checked.
    const fileScripts = {
      setFormat: (format: BuiltFieldFormat | null) => {
        if (field?.type === 'text') setFileScript('format', format && { ...format });
      },
      setDatePattern: (pattern: BuiltFieldDatePattern) => {
        if (field?.type === 'date' && BUILT_FIELD_DATE_PATTERNS.includes(pattern))
          setFileScript('datePattern', pattern);
      },
      setRange: (range: BuiltFieldRange | null) => {
        if (field?.type === 'text') setFileScript('range', range && { ...range });
      },
      setCalculation: (calculation: BuiltFieldCalculation | null) => {
        if (field?.type === 'text')
          setFileScript('calculation', calculation && JSON.parse(JSON.stringify(calculation)));
      },
      setFormula: (typed: string) => {
        if (!selected || field?.type !== 'text') return;
        const formula = typed.trim();
        const check = BuiltFieldCalculations.checkFormula(formula, field.name, fieldNames);
        if (!check.ok) {
          debugLog('[pdf] field-refused reason=formula');
          return setFormulaRefused({ id: selected, copy: check.copy });
        }
        setFormulaRefused(null);
        setFileScript('calculation', { kind: 'formula', formula });
      },
    };

    const setProperties = (next: Partial<BuiltFieldProperties>) => {
      if (ofFile) return setFileProperties(next);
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

    const settings = fieldTypeSettings({
      selected,
      // A field of the file takes its General alone.
      field: ofFile ? null : field,
      at,
      built,
      filled,
      write,
      changed,
      refuseOnValue: setOnValueRefused,
      refuseChoices: setChoicesRefused,
      refuseFormula: setFormulaRefused,
      known: fieldNames,
    });
    // The document's other text fields, which a calculation reads.
    const textFields = field
      ? [...fieldNames].filter((name) => name !== field.name && textNames.has(name)).sort()
      : [];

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
              ofFile,
              theFiles: theFilesOf(fileProperties.get(selected), ofFile ? changeOf(selected) : {}),
              custom: ofFile
                ? customOf(fileProperties.get(selected), changeOf(selected))
                : NO_CUSTOM,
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
      ...settings,
      ...(ofFile ? { setChoices: setFileChoices, ...fileScripts } : {}),
      removeScript,
      pages: pages.map(({ name }) => name),
      textFields,
      formulaRefused: refusedFor(formulaRefused, selected),
      choicesRefused: refusedFor(choicesRefused, selected),
      onValueRefused: refusedFor(onValueRefused, selected),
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
    formulaRefused,
    fieldNames,
    textNames,
    filled,
    doc,
    fileOwn,
    filePlaces,
    fileChanges,
    fileProperties,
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
