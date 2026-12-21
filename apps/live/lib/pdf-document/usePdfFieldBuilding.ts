'use client';

// Field building (docs/specs/035-pdf-documents/building-fields.md "The field tools"): Tools > Prepare fields turns it
// on and off, Insert > Field ▸ a type and the toolbar's Field turn it on with that tool in hand, F takes the tool Field
// shows and ⇧F the next. With a tool in hand a drag or a press on a page makes a field of its type, named by its word
// and a number, one undo step, and selects it; Escape puts the tool down, building on, selecting. A field built here
// is selected by a press, ⇧ adding, or a rectangle, and Delete or ⌫ deletes what is selected, one undo step; a drag,
// its handles or the arrow keys move or resize it, and the align items and keys arrange what is selected
// (building-fields.md "Arranging fields"), one undo step each; the writes are usePdfBuiltFieldWrites'. Only an Editor reaches Editing, and only a
// session that may change page content (`offered`) builds; leaving Editing turns building off. A selected field's
// properties are composed in from usePdfFieldProperties.
import { useCallback, useEffect, useMemo, useState, type KeyboardEvent } from 'react';
import type * as Y from 'yjs';
import {
  FileFieldChanges,
  PdfLiveChanges,
  type FileFieldChange,
  type FileFieldPlaceId,
  type BuiltField,
  type BuiltFieldId,
  type BuiltFieldType,
  type ObjectBounds,
  type PageField,
  type PageInfo,
  type PageName,
  type PdfChange,
} from '@livedoc/pdf-documents';
import type { OfficeChoices } from '@/components/office/OfficeChoiceMenu';
import { debugLog } from '@/lib/debug-log';
import type { OfficeActions } from '@/lib/office/office-catalogue';
import { pastedFields } from './pdf-field-copies';
import type { PdfFieldProposal } from './pdf-field-detection';
import { fileOwnFields } from './pdf-field-naming';
import { fileFieldPlaces, type PdfFilePlace } from './pdf-file-field-places';
import { FieldPicks } from './pdf-field-picks';
import { FIELD_CONTROL } from './pdf-field-tools';
import { PREPARE_FIELDS } from './pdf-menus';
import type { PdfUndo } from './pdf-undo';
import type { PdfBoxPlaced } from './usePdfBoxDrag';
import { usePdfBuiltFieldWrites } from './usePdfBuiltFieldWrites';
import { usePdfFieldArrange, type PdfFieldPlacement } from './usePdfFieldArrange';
import { usePdfFieldCopies, type PdfFieldGrid } from './usePdfFieldCopies';
import { usePdfFieldsAcrossPages, type PdfFieldsAcross } from './usePdfFieldsAcrossPages';
import { usePdfFieldProperties, type PdfFieldProperties } from './usePdfFieldProperties';
import type { PdfFileFieldProperties } from './usePdfFileFieldProperties';
import { usePdfFieldTabOrder, type PdfFieldsReorder } from './usePdfFieldTabOrder';
import { usePdfToolControl } from './usePdfToolControl';

/** The single-key tool of the field tools (keyboard-shortcuts.md "Tools"): F, and ⇧F the next. */
export const FIELD_TOOL_KEY = 'f';

/**
 * A field built here, by its id; or a place of a field of the file (`ofFile`), by its place's name, read as a field of
 * its type (building-fields.md "A field of the file").
 */
export type PdfBuiltFieldEntry = {
  readonly id: BuiltFieldId;
  readonly field: BuiltField;
  readonly ofFile?: boolean;
};

/** What field building gives a page: the tool in hand, the fields built on it, and where a draw and a press go. */
export type PdfPageBuilding = {
  /** The field tool in hand; null while building selects. */
  readonly tool: BuiltFieldType | null;
  /** The fields built here, by the page they stand on, in the order built. */
  readonly built: ReadonlyMap<PageName, readonly PdfBuiltFieldEntry[]>;
  /** The key field: the one selected first. */
  readonly selected: BuiltFieldId | null;
  /** Every field selected, the key field first, all on one page. */
  readonly picked: readonly BuiltFieldId[];
  /** The field made last here, while it stays selected: it takes the focus. */
  readonly made: BuiltFieldId | null;
  /** A field of the tool in hand made in `rect`, in page space, on the page at `index`. */
  readonly onMake: (index: number, rect: ObjectBounds) => void;
  /** A press on a field, or where none is (null); with ⇧ (`adding`), it is added or taken out. */
  readonly onSelect: (id: BuiltFieldId | null, adding?: boolean) => void;
  /** A rectangle drawn touching `ids`; with ⇧, they are added. */
  readonly onTouch: (ids: readonly BuiltFieldId[], adding: boolean) => void;
  /** Deletes the field, or every field selected where it is one of them. */
  readonly onRemove: (id: BuiltFieldId) => void;
  /** Fields moved or resized to new rectangles, in page space. */
  readonly onPlace: (placements: readonly PdfFieldPlacement[], placed: PdfBoxPlaced) => void;
  /** A page's box in page space, as it is drawn: what one field aligns and centres to. */
  readonly onPageBox: (page: PageName, box: ObjectBounds) => void;
  // Opens a field's properties: a double-click on it.
  readonly onOpen: (id: BuiltFieldId) => void;
  /** Whether each field's number in its page's tab order shows on its box (building-fields.md: Show tab order). */
  readonly numbered: boolean;
  /** What was changed of the file's own fields, by place (building-fields.md "A field of the file"). */
  readonly fileChanges: ReadonlyMap<FileFieldPlaceId, FileFieldChange>;
  /** While Detect fields' list shows, the fields proposed on a page (building-fields.md "Detecting fields"). */
  readonly proposed?: (page: PageName) => readonly PdfFieldProposal[];
};

/** What the clipboard reaches of field building (usePdfFieldClipboard.ts). */
export type PdfFieldClipTarget = {
  /** The fields built selected while building, the key field first. */
  readonly selected: readonly BuiltField[];
  /** Deletes what is selected, one step; whether it was. */
  readonly removeSelected: () => boolean;
  /** Fields from the clipboard put on the page at `into`, building on and them selected; null where refused. */
  readonly paste: (fields: readonly BuiltField[], into: number) => readonly BuiltFieldId[] | null;
};

/** What the fields are built in: the live changes, the pages and the person's undo. */
export type PdfFieldBuildingLive = {
  readonly doc: Y.Doc;
  readonly pages: readonly (Pick<PageInfo, 'name'> & { readonly label?: string | null })[];
  readonly undo: Pick<PdfUndo, 'step'> | null;
};

const NONE_BUILT: ReadonlyMap<BuiltFieldId, BuiltField> = new Map();
const NO_PAGES: PdfFieldBuildingLive['pages'] = [];

/** Where each field built, or place of the file's field, stands: its page, or undefined where it is gone. */
const pageOf =
  (
    built: ReadonlyMap<BuiltFieldId, BuiltField>,
    files: ReadonlyMap<FileFieldPlaceId, PdfFilePlace>,
  ) =>
  (id: BuiltFieldId): PageName | undefined =>
    built.get(id)?.page ?? files.get(id)?.page;

const NO_FILE_CHANGES: ReadonlyMap<FileFieldPlaceId, FileFieldChange> = new Map();
const NO_REMOVED: ReadonlySet<FileFieldPlaceId> = new Set();
const NO_FILE_PROPERTIES: PdfFileFieldProperties = new Map();

/** Whether a key was pressed in a side panel: a check or a list of the field's properties, never the field's own. */
const inPanel = (event: KeyboardEvent<HTMLElement>): boolean =>
  event.target instanceof Element && event.target.closest('aside[data-region]') !== null;

/** The fields built and the places of the file's fields, by the page they stand on. */
function byPage(
  built: ReadonlyMap<BuiltFieldId, BuiltField>,
  files: ReadonlyMap<BuiltFieldId, BuiltField>,
): ReadonlyMap<PageName, readonly PdfBuiltFieldEntry[]> {
  const pages = new Map<PageName, PdfBuiltFieldEntry[]>();
  const add = (entry: PdfBuiltFieldEntry) => {
    const on = pages.get(entry.field.page);
    if (on) on.push(entry);
    else pages.set(entry.field.page, [entry]);
  };
  for (const [id, field] of files) add({ id, field, ofFile: true });
  for (const [id, field] of built) add({ id, field });
  return pages;
}

export function usePdfFieldBuilding({
  live,
  offered,
  on,
  setOn,
  fileFields,
  fileProperties = NO_FILE_PROPERTIES,
  pageInView = 0,
}: {
  live: PdfFieldBuildingLive | null;
  // Whether this session builds now: in Editing, for a session that may change page content.
  offered: boolean;
  // Whether building is on, held by the surface: the form is read while it is.
  on: boolean;
  setOn: (on: boolean) => void;
  // Every page's fields as the file shown reads them, those built here among them; null until read.
  fileFields: readonly (readonly PageField[])[] | null;
  // The look of each place of the file's fields, as the stored file has it (building-fields.md "A field of the file").
  fileProperties?: PdfFileFieldProperties;
  // The page in view, by index: a tab order is set on it where nothing is selected.
  pageInView?: number;
}): {
  building: PdfPageBuilding | null;
  properties: PdfFieldProperties;
  // Create multiple copies' dialog, and Duplicate across pages'.
  grid: PdfFieldGrid;
  across: PdfFieldsAcross;
  clip: PdfFieldClipTarget;
  // A field moved in its page's tab order by hand, from the Fields panel; null while not building.
  reorder: PdfFieldsReorder | null;
  // A change written as one step on a page: the calculation order moved (usePdfCalculationOrder.ts).
  write: (page: PageName, at: number, changes: readonly PdfChange[]) => boolean;
  // Fields made as one step from a page: Detect fields' (usePdfFieldDetection.ts).
  copy: (fields: readonly BuiltField[], from?: PageName) => readonly BuiltFieldId[] | null;
  actions: OfficeActions;
  choices: OfficeChoices;
  onKey: (event: KeyboardEvent<HTMLElement>) => boolean;
} {
  const [tool, setTool] = useState<BuiltFieldType | null>(null);
  const [picks, setPicks] = useState<FieldPicks>(FieldPicks.none);
  const [made, setMade] = useState<BuiltFieldId | null>(null);
  const doc = live?.doc ?? null;
  const [read, setRead] = useState<{
    doc: Y.Doc | null;
    built: typeof NONE_BUILT;
    fileChanges: ReadonlyMap<FileFieldPlaceId, FileFieldChange>;
    removed: ReadonlySet<FileFieldPlaceId>;
  }>({
    doc: null,
    built: NONE_BUILT,
    fileChanges: NO_FILE_CHANGES,
    removed: NO_REMOVED,
  });

  // The fields built, and the file's own changed, as they change, whoever changed them.
  useEffect(() => {
    if (!doc) return;
    const reread = () =>
      setRead({
        doc,
        built: PdfLiveChanges.builtFields(doc),
        fileChanges: PdfLiveChanges.fileFieldChanges(doc),
        removed: new Set(
          [...PdfLiveChanges.removed(doc)].flatMap(([id, kind]) =>
            kind === 'field' && FileFieldChanges.isId(id) ? [id] : [],
          ),
        ),
      });
    reread();
    const roots = [doc.getMap('fields'), doc.getMap('removed')];
    for (const root of roots) root.observeDeep(reread);
    return () => {
      for (const root of roots) root.unobserveDeep(reread);
    };
  }, [doc]);
  const built = read.doc === doc ? read.built : NONE_BUILT;
  const fileChanges = read.doc === doc ? read.fileChanges : NO_FILE_CHANGES;
  const removedPlaces = read.doc === doc ? read.removed : NO_REMOVED;
  const livePages = live?.pages;
  const fileOwn = useMemo(
    () => fileOwnFields(fileFields, livePages ?? [], built),
    [fileFields, livePages, built],
  );
  // A place deleted shows no more, before the file shown is written without it.
  const filePlaces = useMemo(
    () =>
      new Map(
        [...fileFieldPlaces(fileFields, livePages ?? [], built)].filter(
          ([id]) => !removedPlaces.has(id),
        ),
      ),
    [fileFields, livePages, built, removedPlaces],
  );
  const standsOn = useMemo(() => pageOf(built, filePlaces), [built, filePlaces]);
  // Each place of the file's fields read as a field of its type, its changes over it: arranged as one built.
  const fileRead = useMemo(
    () =>
      new Map(
        [...filePlaces].map(([id, { page, place }]) => [
          id,
          FileFieldChanges.asBuilt(place, page, fileChanges.get(id) ?? {}, fileProperties.get(id)),
        ]),
      ),
    [filePlaces, fileChanges, fileProperties],
  );
  const placeable = useMemo(() => new Map([...fileRead, ...built]), [fileRead, built]);
  // building-fields.md "Arranging fields": a field of the file is copied as a field built here, as the panel shows it;
  // a button of the file keeps its words and action alone, so it is not copied.
  const copyable = useMemo(
    () => new Map([...[...fileRead].filter(([, field]) => field.type !== 'button'), ...built]),
    [fileRead, built],
  );

  // Leaving Editing, or losing the right to change the page, turns building off: adjusted as it renders.
  const building = offered && on;
  const [wasOffered, setWasOffered] = useState(offered);
  if (wasOffered !== offered) {
    setWasOffered(offered);
    if (!offered && on) {
      setOn(false);
      setTool(null);
      setPicks(FieldPicks.none);
    }
  }
  // A selected field deleted, here or by another person, is selected no more.
  const picked = useMemo(() => FieldPicks.standing(picks, standsOn), [picks, standsOn]);
  const chosen = picked[0] ?? null;
  // Each page's box as drawn, told by the page as it draws: read when fields are aligned or centred.
  const [pageBoxes, setPageBoxes] = useState<ReadonlyMap<PageName, ObjectBounds>>(new Map());

  const turn = useCallback(
    (next: boolean) => {
      setOn(next);
      if (!next) {
        setTool(null);
        setPicks(FieldPicks.none);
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

  const writes = usePdfBuiltFieldWrites({ live, built, files: fileRead, fileOwn });
  const { write } = writes;

  const onMake = useCallback(
    (index: number, rect: ObjectBounds) => {
      const id = tool ? writes.make(tool, index, rect) : null;
      if (!id) return;
      setPicks([id]);
      setMade(id);
    },
    [tool, writes],
  );

  const onRemove = useCallback(
    (id: BuiltFieldId) => {
      if (writes.remove(picked.includes(id) ? picked : [id])) setPicks(FieldPicks.none);
    },
    [picked, writes],
  );

  const onPlace = useCallback(
    (placements: readonly PdfFieldPlacement[], placed: PdfBoxPlaced) => {
      const ids = placements.map(({ id }) => id);
      if (!writes.place(placements, placed)) return;
      // A field placed alone is selected; what moved together stays selected.
      if (!ids.every((id) => picked.includes(id))) setPicks(ids);
    },
    [picked, writes],
  );

  /** A field selected by a press, or none: the one just made takes the focus no more. */
  const onSelect = useCallback(
    (id: BuiltFieldId | null, adding = false) => {
      setPicks(id === null ? FieldPicks.none : FieldPicks.pressed(picked, id, adding, standsOn));
      setMade(null);
    },
    [picked, standsOn],
  );
  const onTouch = useCallback(
    (ids: readonly BuiltFieldId[], adding: boolean) => {
      setPicks(FieldPicks.touched(picked, ids, adding, standsOn));
      setMade(null);
    },
    [picked, standsOn],
  );
  const onPageBox = useCallback((page: PageName, box: ObjectBounds) => {
    setPageBoxes((boxes) => {
      const was = boxes.get(page);
      if (was && was.every((side, at) => side === box[at])) return boxes;
      return new Map(boxes).set(page, box);
    });
  }, []);

  const keyPage = chosen ? standsOn(chosen) : undefined;
  const keyBox = (keyPage && pageBoxes.get(keyPage)) || null;

  const taken = useMemo(
    () => [...fileOwn, ...built.values()].map(({ name }) => name),
    [fileOwn, built],
  );
  const copies = usePdfFieldCopies({
    picked: building ? picked : FieldPicks.none,
    built: copyable,
    taken,
    pageBox: keyBox,
    pageNumber: (livePages ?? []).findIndex(({ name }) => name === keyPage) + 1,
    copy: writes.copy,
    onCopied: setPicks,
  });
  const spread = usePdfFieldsAcrossPages({
    picked: building ? picked : FieldPicks.none,
    built: copyable,
    taken,
    pages: livePages ?? NO_PAGES,
    pageBoxes,
    copy: writes.copy,
  });
  const selectedFields = useMemo(
    () => (building ? picked.flatMap((id) => copyable.get(id) ?? []) : []),
    [building, picked, copyable],
  );
  const clip = useMemo(
    (): PdfFieldClipTarget => ({
      selected: selectedFields,
      // Only what was copied is cut: a button of the file is not copied.
      removeSelected: () => {
        const cut = picked.filter((id) => copyable.has(id));
        const removed = cut.length > 0 && writes.remove(cut);
        if (removed) setPicks(FieldPicks.none);
        return removed;
      },
      paste: (fields, into) => {
        const page = livePages?.[into]?.name;
        if (!offered || !page || fields.length === 0) return null;
        const pasted = pastedFields(fields, {
          page,
          pages: livePages.map(({ name }) => name),
          taken,
          now: Date.now(),
        });
        const ids = writes.copy(pasted, page);
        if (!ids) return null;
        if (!on) turn(true);
        setTool(null);
        setPicks(ids);
        setMade(null);
        return ids;
      },
    }),
    [selectedFields, picked, copyable, writes, livePages, offered, taken, on, turn],
  );
  const orderAt = keyPage
    ? (livePages ?? []).findIndex(({ name }) => name === keyPage)
    : Math.min(pageInView, Math.max(0, (livePages?.length ?? 1) - 1));
  const tabOrder = usePdfFieldTabOrder({
    doc,
    building,
    page: livePages?.[orderAt]?.name ?? null,
    index: orderAt,
    write,
    pages: livePages ?? NO_PAGES,
    fields: fileFields,
  });
  const arrange = usePdfFieldArrange({
    picked: building ? picked : FieldPicks.none,
    built: placeable,
    pageBox: keyBox,
    place: writes.place,
  });

  const properties = usePdfFieldProperties({
    building,
    doc,
    pages: livePages ?? [],
    built,
    selected: chosen,
    onSelect: (id) => setPicks(id === null ? FieldPicks.none : [id]),
    fileOwn,
    filePlaces,
    fileChanges,
    fileProperties,
    write,
  });
  const { openOn } = properties;

  const pages = useMemo(() => byPage(built, fileRead), [built, fileRead]);
  const page = useMemo(
    (): PdfPageBuilding | null =>
      building
        ? {
            tool,
            built: pages,
            selected: chosen,
            picked,
            made: made === chosen ? made : null,
            onMake,
            onSelect,
            onTouch,
            onRemove,
            onPlace,
            onPageBox,
            onOpen: openOn,
            numbered: tabOrder.numbered,
            fileChanges,
          }
        : null,
    [
      building,
      tool,
      pages,
      chosen,
      picked,
      made,
      onMake,
      onSelect,
      onTouch,
      onRemove,
      onPlace,
      onPageBox,
      openOn,
      tabOrder.numbered,
      fileChanges,
    ],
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
            ...arrange.actions,
            ...copies.actions,
            ...spread.actions,
            ...tabOrder.actions,
            [PREPARE_FIELDS]: { run: () => turn(!building), checked: building },
          }
        : {},
    [
      offered,
      live,
      control.actions,
      properties.actions,
      arrange.actions,
      copies.actions,
      spread.actions,
      tabOrder.actions,
      building,
      turn,
    ],
  );

  /** F and ⇧F take the field tools; while building, Escape puts the tool down and Delete or ⌫ deletes the selected. */
  const { cycle, pick } = control;
  const onKey = (event: KeyboardEvent<HTMLElement>): boolean => {
    if (!offered || !live || event.ctrlKey || event.metaKey || event.altKey) return false;
    if (building && arrange.onKey(event)) return true;
    if (tabOrder.onKey(event)) return true;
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

  return {
    building: page,
    properties,
    grid: copies.grid,
    across: spread.across,
    clip,
    reorder: tabOrder.reorder,
    write,
    copy: writes.copy,
    actions,
    choices: control.choices,
    onKey,
  };
}
