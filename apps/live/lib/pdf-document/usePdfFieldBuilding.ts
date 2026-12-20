'use client';

// Field building (docs/specs/035-pdf-documents/building-fields.md "The field tools"): Tools > Prepare fields turns it
// on and off, Insert > Field ▸ a type and the toolbar's Field turn it on with that tool in hand, F takes the tool Field
// shows and ⇧F the next. With a tool in hand a drag or a press on a page makes a field of its type, named by its word
// and a number, one undo step, and selects it; Escape puts the tool down, building on, selecting. A field built here
// is selected by a press, and Delete or ⌫ deletes it, one undo step; a drag, its handles or the arrow keys move or
// resize it (building-fields.md "Arranging fields"), one undo step each. Only an Editor reaches Editing, and only a
// session that may change page content (`offered`) builds; leaving Editing turns building off. A selected field's
// properties are composed in from usePdfFieldProperties.
import { useCallback, useEffect, useMemo, useState, type KeyboardEvent } from 'react';
import type * as Y from 'yjs';
import {
  BuiltFields,
  PDF_MAX_FIELDS,
  PdfChange,
  PdfChangeset,
  PdfLiveChanges,
  type BuiltField,
  type BuiltFieldId,
  type BuiltFieldType,
  type ObjectBounds,
  type PageField,
  type PageInfo,
  type PageName,
} from '@livedoc/pdf-documents';
import type { OfficeChoices } from '@/components/office/OfficeChoiceMenu';
import { debugLog } from '@/lib/debug-log';
import type { OfficeActions } from '@/lib/office/office-catalogue';
import { track } from '@/lib/telemetry';
import { fileOwnFields } from './pdf-field-naming';
import { FIELD_CONTROL, FIELD_TOOL_NAMES } from './pdf-field-tools';
import { PREPARE_FIELDS } from './pdf-menus';
import { PDF_LOCAL_ORIGIN, type PdfUndo } from './pdf-undo';
import type { PdfBoxPlaced } from './usePdfBoxDrag';
import { usePdfFieldProperties, type PdfFieldProperties } from './usePdfFieldProperties';
import { usePdfToolControl } from './usePdfToolControl';

/** The single-key tool of the field tools (keyboard-shortcuts.md "Tools"): F, and ⇧F the next. */
export const FIELD_TOOL_KEY = 'f';

/** A field built here, by its id. */
export type PdfBuiltFieldEntry = { readonly id: BuiltFieldId; readonly field: BuiltField };

/** What field building gives a page: the tool in hand, the fields built on it, and where a draw and a press go. */
export type PdfPageBuilding = {
  /** The field tool in hand; null while building selects. */
  readonly tool: BuiltFieldType | null;
  /** The fields built here, by the page they stand on, in the order built. */
  readonly built: ReadonlyMap<PageName, readonly PdfBuiltFieldEntry[]>;
  readonly selected: BuiltFieldId | null;
  /** The field made last here, while it stays selected: it takes the focus. */
  readonly made: BuiltFieldId | null;
  /** A field of the tool in hand made in `rect`, in page space, on the page at `index`. */
  readonly onMake: (index: number, rect: ObjectBounds) => void;
  readonly onSelect: (id: BuiltFieldId | null) => void;
  readonly onRemove: (id: BuiltFieldId) => void;
  /** A field moved or resized to `rect`, in page space. */
  readonly onPlace: (id: BuiltFieldId, rect: ObjectBounds, placed: PdfBoxPlaced) => void;
  // Opens a field's properties: a double-click on it.
  readonly onOpen: (id: BuiltFieldId) => void;
};

/** What the fields are built in: the live changes, the pages and the person's undo. */
export type PdfFieldBuildingLive = {
  readonly doc: Y.Doc;
  readonly pages: readonly Pick<PageInfo, 'name'>[];
  readonly undo: Pick<PdfUndo, 'step'> | null;
};

const NONE_BUILT: ReadonlyMap<BuiltFieldId, BuiltField> = new Map();

/** Whether a key was pressed in a side panel: a check or a list of the field's properties, never the field's own. */
const inPanel = (event: KeyboardEvent<HTMLElement>): boolean =>
  event.target instanceof Element && event.target.closest('aside[data-region]') !== null;

/** The fields built, by the page they stand on. */
function byPage(
  built: ReadonlyMap<BuiltFieldId, BuiltField>,
): ReadonlyMap<PageName, readonly PdfBuiltFieldEntry[]> {
  const pages = new Map<PageName, PdfBuiltFieldEntry[]>();
  for (const [id, field] of built) {
    const on = pages.get(field.page);
    if (on) on.push({ id, field });
    else pages.set(field.page, [{ id, field }]);
  }
  return pages;
}

export function usePdfFieldBuilding({
  live,
  offered,
  on,
  setOn,
  fileFields,
}: {
  live: PdfFieldBuildingLive | null;
  // Whether this session builds now: in Editing, for a session that may change page content.
  offered: boolean;
  // Whether building is on, held by the surface: the form is read while it is.
  on: boolean;
  setOn: (on: boolean) => void;
  // Every page's fields as the file shown reads them, those built here among them; null until read.
  fileFields: readonly (readonly PageField[])[] | null;
}): {
  building: PdfPageBuilding | null;
  properties: PdfFieldProperties;
  actions: OfficeActions;
  choices: OfficeChoices;
  onKey: (event: KeyboardEvent<HTMLElement>) => boolean;
} {
  const [tool, setTool] = useState<BuiltFieldType | null>(null);
  const [selected, setSelected] = useState<BuiltFieldId | null>(null);
  const [made, setMade] = useState<BuiltFieldId | null>(null);
  const doc = live?.doc ?? null;
  const [read, setRead] = useState<{ doc: Y.Doc | null; built: typeof NONE_BUILT }>({
    doc: null,
    built: NONE_BUILT,
  });

  // The fields built, as they change, whoever changed them.
  useEffect(() => {
    if (!doc) return;
    const reread = () => setRead({ doc, built: PdfLiveChanges.builtFields(doc) });
    reread();
    const root = doc.getMap('fields');
    root.observeDeep(reread);
    return () => root.unobserveDeep(reread);
  }, [doc]);
  const built = read.doc === doc ? read.built : NONE_BUILT;
  const livePages = live?.pages;
  const fileOwn = useMemo(
    () => fileOwnFields(fileFields, livePages ?? [], built),
    [fileFields, livePages, built],
  );

  // Leaving Editing, or losing the right to change the page, turns building off: adjusted as it renders.
  const building = offered && on;
  const [wasOffered, setWasOffered] = useState(offered);
  if (wasOffered !== offered) {
    setWasOffered(offered);
    if (!offered && on) {
      setOn(false);
      setTool(null);
      setSelected(null);
    }
  }
  // A selected field deleted, here or by another person, is selected no more.
  const chosen = selected !== null && built.has(selected) ? selected : null;

  const turn = useCallback(
    (next: boolean) => {
      setOn(next);
      if (!next) {
        setTool(null);
        setSelected(null);
      }
      debugLog(`[pdf] field-building state=${next ? 'on' : 'off'}`);
    },
    [setOn],
  );

  /** A tool taken, building turned on with it; 'select' puts the tool down. */
  const pickTool = useCallback(
    (next: BuiltFieldType | 'select') => {
      if (next === 'select') {
        setTool(null);
        return;
      }
      FIELD_CONTROL.pick.set(next);
      if (!on) turn(true);
      setTool(next);
    },
    [on, turn],
  );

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

  const onMake = useCallback(
    (index: number, rect: ObjectBounds) => {
      const page = live?.pages[index]?.name;
      if (!page || !tool) return;
      if (built.size + fileOwn.length >= PDF_MAX_FIELDS) {
        debugLog('[pdf] field-refused reason=limit');
        return;
      }
      const names = [...fileOwn, ...built.values()].map(({ name }) => name);
      const id = BuiltFields.fresh();
      const field = BuiltFields.made(
        tool,
        BuiltFields.nameFor(tool, names),
        page,
        rect,
        Date.now(),
      );
      if (!write(page, index, [PdfChange.builtField(id, field)])) return;
      setSelected(id);
      setMade(id);
      track('Pdf', 'Added', `Field.${FIELD_TOOL_NAMES[tool]}`);
      debugLog(`[pdf] built-field-added type=${tool} page=${index + 1}`);
    },
    [live, tool, built, fileOwn, write],
  );

  const onRemove = useCallback(
    (id: BuiltFieldId) => {
      const field = built.get(id);
      const at = field ? (live?.pages.findIndex(({ name }) => name === field.page) ?? -1) : -1;
      if (!field || !write(field.page, at, [PdfChange.removeBuiltField(id)])) return;
      setSelected(null);
      track('Pdf', 'Deleted', 'Field');
      debugLog(`[pdf] built-field-deleted page=${at + 1}`);
    },
    [built, live, write],
  );

  const onPlace = useCallback(
    (id: BuiltFieldId, rect: ObjectBounds, placed: PdfBoxPlaced) => {
      const field = built.get(id);
      const at = field ? (live?.pages.findIndex(({ name }) => name === field.page) ?? -1) : -1;
      const change = PdfChange.changeBuiltField(id, { set: { rect: [...rect] }, unset: [] });
      if (!field || !change || !write(field.page, at, [change])) return;
      setSelected(id);
      track('Pdf', 'Changed', placed === 'moved' ? 'Field.Moved' : 'Field.Resized');
      debugLog(`[pdf] built-field-placed how=${placed} page=${at + 1}`);
    },
    [built, live, write],
  );

  /** A field selected by a press, or none: the one just made takes the focus no more. */
  const onSelect = useCallback((id: BuiltFieldId | null) => {
    setSelected(id);
    setMade(null);
  }, []);

  const properties = usePdfFieldProperties({
    building,
    doc,
    pages: livePages ?? [],
    built,
    selected: chosen,
    onSelect: setSelected,
    fileOwn,
    write,
  });
  const { openOn } = properties;

  const pages = useMemo(() => byPage(built), [built]);
  const page = useMemo(
    (): PdfPageBuilding | null =>
      building
        ? {
            tool,
            built: pages,
            selected: chosen,
            made: made === chosen ? made : null,
            onMake,
            onSelect,
            onRemove,
            onPlace,
            onOpen: openOn,
          }
        : null,
    [building, tool, pages, chosen, made, onMake, onSelect, onRemove, onPlace, openOn],
  );

  const control = usePdfToolControl(FIELD_CONTROL, {
    offered: offered && live !== null,
    inHand: building && tool ? tool : 'select',
    pickTool,
  });

  const actions = useMemo(
    (): OfficeActions =>
      offered && live
        ? {
            ...control.actions,
            ...properties.actions,
            [PREPARE_FIELDS]: { run: () => turn(!building), checked: building },
          }
        : {},
    [offered, live, control.actions, properties.actions, building, turn],
  );

  /** F and ⇧F take the field tools; while building, Escape puts the tool down and Delete or ⌫ deletes the selected. */
  const { cycle, pick } = control;
  const onKey = (event: KeyboardEvent<HTMLElement>): boolean => {
    if (!offered || !live || event.ctrlKey || event.metaKey || event.altKey) return false;
    const key = event.key.toLowerCase();
    if (key === FIELD_TOOL_KEY) {
      if (event.shiftKey) cycle();
      else pickTool(pick);
    } else if (building && key === 'escape' && tool) setTool(null);
    else if (building && (key === 'delete' || key === 'backspace') && chosen && !inPanel(event))
      onRemove(chosen);
    else return false;
    event.preventDefault();
    return true;
  };

  return { building: page, properties, actions, choices: control.choices, onKey };
}
