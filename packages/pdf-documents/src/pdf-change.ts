// A change to a PDF document's live changes, and what takes it back (docs/specs/035-pdf-documents/
// live-editing-and-storage.md "A change and what takes it back"). Every change is a change to one entry of a root
// that is a map by id; a changeset is several as one step. Value objects: a change is plain data, made here, applied
// to the live changes here, and never holds a reference into them.
import * as Y from 'yjs';
import { PdfCertifiedChanges } from './certified-changes';
import { PageTabOrders, type PageTabs } from './field-tab-order';
import type { FieldValue } from './field-value';
import { PDF_MAX_MARKS, PDF_NAME_MAX_CHARS } from './limits';
import type {
  DrawingMark,
  LineEnd,
  LineStyle,
  Mark,
  TextAlign,
  TextMark,
  TypedMark,
  NoteGlyph,
} from './mark';
import type { MarkPlace } from './mark-place';
import type { RedactionOverlay } from './redaction-look';
import { PageLabels, type PageLabelEntry } from './page-labels';
import type { PageName } from './page-name';
import { PageSource } from './page-source';
import { PageContent } from './page-content';
import { PAGE_BOXES_HELD, PageBoxes, type PageBoxKind, type PageBoxSet } from './page-boxes';
import type { Box } from './mark';
import { ObjectPlace, type ObjectBounds } from './object-place';
import { SHAPE_RESTYLE_KEYS, ShapeLook, type ShapeRestyle } from './shape-look';
import type { AddedName, AddedTextBoxEntry } from './added-text-box';
import type { AddedPictureEntry } from './added-picture';
import type { AddedShapeEntry } from './added-shape';
import type { AddedLinkEntry, AddedLinkTo } from './added-link';
import type { LinkLook } from './link-look';
import { PlaceId } from './named-place';
import type { StampPicture } from './custom-stamp';
import { ObjectKey, ObjectName, TextBoxEntry, TextBoxGroupEntry } from './text-box-entry';
import { wordsDiff } from './words-diff';
import { DocumentProperties, PROPERTIES_ENTRY } from './document-properties';
import { Bookmarks, type BookmarkEntry, type BookmarkId } from './bookmarks';
import { INITIAL_VIEW_ENTRY, InitialView, type InitialViewSet } from './initial-view';
import { CALCULATION_ORDER_ENTRY, FieldCalculationOrder } from './field-calculation-order';
import { HeaderFooter, type HeaderFooterId, type HeaderFooterSet } from './header-footer';
import { Watermark, type WatermarkId, type WatermarkSet } from './watermark';
import { Background, type BackgroundId, type BackgroundSet } from './background';
import {
  EmbeddedFileEntries,
  type AddedEmbeddedFile,
  type EmbeddedFileEdit,
} from './embedded-file-entry';
import type { EmbeddedFileId } from './embedded-file';
import { BuiltFields, type BuiltField, type BuiltFieldId } from './built-field';
import type { FileFieldChange, FileFieldPlaceId } from './file-field-change';
import { RecognisedPage } from './recognised-page';

/** The roots a change reaches; the others join as what they hold is built. */
export type PdfChangeRoot =
  | 'marks'
  | 'fieldValues'
  | 'pages'
  | 'objects'
  | 'boxes'
  | 'places'
  | 'document'
  | 'fields'
  | 'recognised'
  | 'removed';

/** An entry's properties, each a whole value. */
export type PdfEntry = Readonly<Record<string, unknown>>;

export type PdfChange =
  /** The entry becomes exactly this, new or not. */
  | { readonly root: PdfChangeRoot; readonly id: string; readonly put: PdfEntry }
  /** Some of the entry's properties are set, others unset; the entry is there already. */
  | {
      readonly root: PdfChangeRoot;
      readonly id: string;
      readonly set: PdfEntry;
      readonly unset: readonly string[];
    }
  | { readonly root: PdfChangeRoot; readonly id: string; readonly remove: true };

/** Why a change was refused whole, writing nothing. */
export type PdfChangeRefusal =
  | 'pdf_change_target_missing'
  | 'pdf_too_many_marks'
  /** A change to a locked mark other than its lock (marks.md "Changing a mark": Lock). */
  | 'pdf_mark_locked'
  | 'pdf_link_locked'
  | 'pdf_field_locked'
  /** A change the file's certification forbids (signing.md "Certified files"). */
  | 'pdf_certified';

/** What a mark's maker may change of its look afterwards (marks.md "Changing a mark"). */
export type MarkLook = Partial<
  Pick<TextMark, 'colour' | 'opacity' | 'quads' | 'text' | 'modifiedAt'> &
    Pick<DrawingMark, 'strokes' | 'width'> &
    Pick<TypedMark, 'size' | 'words'> & {
      /** A Text's or a Callout's alignment once chosen. */
      readonly align: TextAlign;
      /** A line's style; Solid reads as none. */
      readonly lineStyle: LineStyle;
      /** A Line's or an Arrow's second end; its kind's own reads as none. */
      readonly lineEnd: LineEnd;
      /** A Rectangle's, an Ellipse's or a redaction's fill, `#rrggbb`; null takes it away. */
      readonly fill: string | null;
      /** A redaction's overlay (redaction-and-protection.md "A redaction mark"); null takes it away. */
      readonly overlay: RedactionOverlay | null;
      /** A Text's comb (fields.md "Comb spacing"); null takes it away. */
      readonly comb: number | null;
      /** A Text's or a Callout's font, a family of the Font menu; null takes it away, Helvetica again. */
      readonly font: string | null;
      /** The group it joins (marks.md "Changing a mark"); taken away by unsetting it. */
      readonly group: string;
      /** A stamp's, a Text's, a Rectangle's or an Ellipse's angle, whole degrees 1 to 359 (marks.md "Changing a
       *  mark": Rotate); upright again by unsetting it. */
      readonly turn: number;
      /** Its subject (marks.md "Changing a mark": Properties); its kind's name again by unsetting it. */
      readonly subject: string;
      /** A Note's glyph other than Comment (marks.md "Changing a mark"); Comment again by unsetting it. */
      readonly glyph: Exclude<NoteGlyph, 'comment'>;
      /** Locked (marks.md "Changing a mark": Lock); unlocked by unsetting it. */
      readonly locked: true;
    }
>;

/** A change to a mark: its look, and its geometry where it moved. */
export type MarkChange = MarkLook & Partial<MarkPlace>;

/** What of the stored file a deletion names (the layout's `removed`). */
export type RemovedKind = 'mark' | 'field' | 'object' | 'link' | 'place';

export type PdfChangesetResult =
  /** `back`: the changes that take the changeset back, to be made in the order given. */
  | { readonly ok: true; readonly back: readonly PdfChange[] }
  /** `at`: which change was refused; nothing was written. */
  | { readonly ok: false; readonly refusal: PdfChangeRefusal; readonly at: number };

const entriesOf = (doc: Y.Doc, root: PdfChangeRoot): Y.Map<Y.Map<unknown>> =>
  doc.getMap<Y.Map<unknown>>(root);

/** The entry of an id; what stands there and is no entry is as nothing, to be written over or taken away. */
const entryAt = (doc: Y.Doc, root: PdfChangeRoot, id: string): Y.Map<unknown> | undefined => {
  const entry: unknown = entriesOf(doc, root).get(id);
  return entry instanceof Y.Map ? (entry as Y.Map<unknown>) : undefined;
};

// A Text's and a Callout's words are a text type in the live changes, read as their words.
const plain = (value: unknown): unknown => (value instanceof Y.Text ? value.toJSON() : value);

const held = (entry: Y.Map<unknown>): PdfEntry =>
  Object.fromEntries([...entry.entries()].map(([key, value]) => [key, plain(value)]));

/** The property of a mark held as a text type, merged by character. */
const WORDS = 'words';

/** Words set: into the text type already there by the characters that differ, or as a new one. */
function setWords(entry: Y.Map<unknown>, words: string): void {
  const text = entry.get(WORDS);
  if (!(text instanceof Y.Text)) {
    entry.set(WORDS, new Y.Text(words));
    return;
  }
  const diff = wordsDiff(text.toJSON(), words);
  if (!diff) return;
  if (diff.remove > 0) text.delete(diff.at, diff.remove);
  if (diff.insert) text.insert(diff.at, diff.insert);
}

/** One property of an entry set: a mark's words as a text type, anything else as a whole value. */
function setProperty(
  root: PdfChangeRoot,
  entry: Y.Map<unknown>,
  key: string,
  value: unknown,
): void {
  if (root === 'marks' && key === WORDS && typeof value === 'string') setWords(entry, value);
  else entry.set(key, value);
}

/** An added link's look, as its entry holds it. */
const LINK_LOOK_KEYS = [
  'line',
  'lineWidth',
  'lineStyle',
] as const satisfies readonly (keyof LinkLook)[];

/** What of a locked mark may still change: its lock, and its time of change with it. */
const WHILE_LOCKED: ReadonlySet<string> = new Set(['locked', 'modifiedAt']);

/** Whether a change touches a locked mark past its lock: a deletion, or a property other than the lock. */
function touchesLocked(entry: Y.Map<unknown> | undefined, change: PdfChange): boolean {
  if (entry?.get('locked') !== true) return false;
  if ('remove' in change) return true;
  return (
    'set' in change &&
    [...Object.keys(change.set), ...change.unset].some((key) => !WHILE_LOCKED.has(key))
  );
}

/**
 * Whether a change touches a locked added link past its lock (objects.md "Links": Locked): a property other than the
 * lock. Its deletion is not refused: Remove all links deletes every link.
 */
function touchesLockedLink(entry: Y.Map<unknown> | undefined, change: PdfChange): boolean {
  if (entry?.get('kind') !== 'link' || entry.get('locked') !== true || !('set' in change))
    return false;
  return [...Object.keys(change.set), ...change.unset].some((key) => key !== 'locked');
}

/**
 * Whether a change touches a locked built field past its lock (building-fields.md "Properties": Locked): a property
 * other than the lock, or the entry put whole (a type changed). Its deletion is not refused.
 */
function touchesLockedField(entry: Y.Map<unknown> | undefined, change: PdfChange): boolean {
  if (entry?.get('locked') !== true || 'remove' in change) return false;
  if ('put' in change) return true;
  return [...Object.keys(change.set), ...change.unset].some((key) => key !== 'locked');
}

function refusalOf(doc: Y.Doc, change: PdfChange): PdfChangeRefusal | null {
  const entry = entryAt(doc, change.root, change.id);
  const entries = entriesOf(doc, change.root);
  if (PdfCertifiedChanges.forbids(doc, change, entry?.get('kind'))) return 'pdf_certified';
  if (change.root === 'marks' && touchesLocked(entry, change)) return 'pdf_mark_locked';
  if (change.root === 'objects' && touchesLockedLink(entry, change)) return 'pdf_link_locked';
  if (change.root === 'fields' && touchesLockedField(entry, change)) return 'pdf_field_locked';
  if ('set' in change && !entry) return 'pdf_change_target_missing';
  const isNew = !entries.has(change.id);
  if ('put' in change && change.root === 'marks' && isNew && entries.size >= PDF_MAX_MARKS)
    return 'pdf_too_many_marks';
  return null;
}

function write(doc: Y.Doc, change: PdfChange): void {
  const entries = entriesOf(doc, change.root);
  if ('remove' in change) {
    entries.delete(change.id);
  } else if ('put' in change) {
    const entry = new Y.Map<unknown>();
    entries.set(change.id, entry);
    for (const [key, value] of Object.entries(change.put))
      setProperty(change.root, entry, key, value);
  } else {
    const entry = entryAt(doc, change.root, change.id)!;
    for (const [key, value] of Object.entries(change.set))
      setProperty(change.root, entry, key, value);
    for (const key of change.unset) entry.delete(key);
  }
}

/** A named place added, as its change puts it (live-editing-and-storage.md "The layout": A named place). */
export type AddedPlaceEntry = {
  readonly name: string;
  readonly page: PageName;
  readonly at: readonly [number, number] | null;
};

/** What a picture's entry holds now of its description and the picture in its place. */
type HeldPicture = { readonly alt?: string; readonly picture?: StampPicture };

/**
 * One property of an object's entry set, or unset where `value` is undefined: put whole as an object of the file's
 * where it has no entry (`held` null). Null where nothing changes.
 */
function objectProperty(
  page: PageName,
  object: ObjectName | AddedName,
  held: object | null,
  key: 'alt' | 'picture' | 'order',
  value: unknown,
): PdfChange | null {
  const id = ObjectKey.of(page, object);
  if (!held)
    return value === undefined
      ? null
      : { root: 'objects', id, put: { kind: 'object', [key]: value } };
  const was = (held as Record<string, unknown>)[key];
  if (value === undefined)
    return was === undefined ? null : { root: 'objects', id, set: {}, unset: [key] };
  return was === value ? null : { root: 'objects', id, set: { [key]: value }, unset: [] };
}

/**
 * One property of a page's entry set: put as the entry where it has none (`held` null), else only it set, so the
 * page's other properties stand. Null where nothing changes.
 */
function pageProperty(
  page: PageName,
  held: object | null,
  key: 'rotation' | 'rank',
  value: unknown,
): PdfChange | null {
  if (!held) return { root: 'pages', id: page, put: { [key]: value } };
  return (held as Record<string, unknown>)[key] === value
    ? null
    : { root: 'pages', id: page, set: { [key]: value }, unset: [] };
}

export const PdfChange = {
  /** A mark made. */
  addMark: (mark: Mark): PdfChange => ({ root: 'marks', id: mark.id, put: { ...mark } }),
  /** A mark made here changed: only what is given. */
  changeMark: (id: string, change: MarkChange): PdfChange => ({
    root: 'marks',
    id,
    set: { ...change },
    unset: [],
  }),
  /** A mark made here deleted. */
  removeMark: (id: string): PdfChange => ({ root: 'marks', id, remove: true }),
  /** A field filled. */
  fill: (value: FieldValue): PdfChange => ({
    root: 'fieldValues',
    id: value.field,
    put: { ...value },
  }),
  /** A field given back the value the stored file holds. */
  clearField: (field: string): PdfChange => ({ root: 'fieldValues', id: field, remove: true }),
  /** A mark, field or object of the stored file deleted. */
  removeFromFile: (id: string, kind: RemovedKind): PdfChange => ({
    root: 'removed',
    id,
    put: { kind },
  }),
  /** A deletion of something of the stored file taken back: the file's own shows again. */
  restoreFromFile: (id: string): PdfChange => ({ root: 'removed', id, remove: true }),
  /**
   * A page turned to stand as given, in place of the file's own turn; `held` its entry now, null where it has none, so
   * another person's change to the page's other properties stands. Null where nothing changes.
   */
  turnPage: (page: PageName, held: object | null, rotation: 0 | 90 | 180 | 270): PdfChange | null =>
    pageProperty(page, held, 'rotation', rotation),
  /**
   * A page's tab order set (building-fields.md "Tab order and calculation order"), in place of what the file's page
   * says; `held` its entry now, null where it has none. Null where nothing changes.
   */
  setPageTabs: (page: PageName, held: object | null, tabs: PageTabs): PdfChange | null => {
    const entry = PageTabOrders.entry(tabs);
    const order = entry.order ? { order: [...entry.order] } : {};
    if (!held) return { root: 'pages', id: page, put: { tabs: entry.tabs, ...order } };
    const was = held as Record<string, unknown>;
    if (was.tabs === entry.tabs && JSON.stringify(was.order) === JSON.stringify(entry.order))
      return null;
    const unset = !entry.order && was.order !== undefined ? ['order'] : [];
    return { root: 'pages', id: page, set: { tabs: entry.tabs, ...order }, unset };
  },
  /**
   * One of a page's boxes set, in place of the file's own (live-editing-and-storage.md "A page's own changes"); `held`
   * its entry now, null where it has none, so the page's other properties stand. Null where nothing changes.
   */
  setPageBox: (
    page: PageName,
    held: object | null,
    kind: PageBoxKind,
    box: Box,
  ): PdfChange | null => PdfChange.setPageBoxes(page, held, { [kind]: box }),
  /**
   * Several of a page's boxes set at once, its sheet among them (organising-pages.md "Rotating, cropping and
   * resizing": Resize); only those that change. Null where none does.
   */
  setPageBoxes: (page: PageName, held: object | null, boxes: PageBoxSet): PdfChange | null => {
    const was = (held ?? {}) as Record<string, unknown>;
    const changed = Object.fromEntries(
      Object.entries(boxes)
        .filter(([kind, box]) => !PageBoxes.same(PageBoxes.parse(was[kind]) ?? undefined, box))
        .map(([kind, box]) => [kind, [...box]]),
    );
    if (Object.keys(changed).length === 0) return null;
    return held
      ? { root: 'pages', id: page, set: changed, unset: [] }
      : { root: 'pages', id: page, put: changed };
  },
  /**
   * A page given its own boxes back (organising-pages.md "Rotating, cropping and resizing": Reset): every box its entry
   * sets taken away, its other properties standing. Null where it sets none.
   */
  resetPageBoxes: (page: PageName, held: object | null): PdfChange | null => {
    const kinds = PAGE_BOXES_HELD.filter((kind) => held && kind in held);
    return kinds.length === 0 ? null : { root: 'pages', id: page, set: {}, unset: kinds };
  },
  /**
   * A page moved: its rank in the page order set (live-editing-and-storage.md "The layout": The page order); `held`
   * its entry now, null where it has none. Null where nothing changes.
   */
  movePage: (page: PageName, held: object | null, rank: string): PdfChange | null =>
    pageProperty(page, held, 'rank', rank),
  /**
   * A page deleted (live-editing-and-storage.md "The layout": A deleted page): its entry says so, and who, by their
   * display name; the page's other properties stand. `held` its entry now, null where it has none. Null where it is
   * deleted already.
   */
  deletePage: (page: PageName, held: object | null, by: string): PdfChange | null => {
    const deleted = { deleted: true, deletedBy: by.slice(0, PDF_NAME_MAX_CHARS) };
    if (!held) return { root: 'pages', id: page, put: deleted };
    return (held as Record<string, unknown>)['deleted'] === true
      ? null
      : { root: 'pages', id: page, set: deleted, unset: [] };
  },

  /**
   * A page label range set to start at a page, `false` where the file's range starting there is taken away, or null
   * where the page's entry says nothing of labels again (organising-pages.md "Page labels"); `held` its entry now,
   * null where it has none, so the page's other properties stand. Null where nothing changes.
   */
  labelPage: (
    page: PageName,
    held: object | null,
    label: PageLabelEntry | null,
  ): PdfChange | null => {
    const was: unknown = (held as Record<string, unknown> | null)?.['label'];
    if (label === null)
      return was === undefined ? null : { root: 'pages', id: page, set: {}, unset: ['label'] };
    if (PageLabels.sameEntry(PageLabels.parseEntry(was) ?? null, label)) return null;
    const value = label === false ? false : { ...label };
    return held
      ? { root: 'pages', id: page, set: { label: value }, unset: [] }
      : { root: 'pages', id: page, put: { label: value } };
  },
  /**
   * A page inserted (live-editing-and-storage.md "The layout": An inserted page): its entry put under its fresh name,
   * at its rank, from where it came, and a copy's number for its field copies and its turn where it has one.
   */
  insertPage: (
    page: PageName,
    entry: {
      readonly rank: string;
      readonly from: PageSource;
      readonly copy?: number;
      readonly rotation?: 0 | 90 | 180 | 270;
      readonly boxes?: PageBoxSet;
      /** A copy's content, where the page it copies is replaced (organising-pages.md "Deleting, extracting and replacing"). */
      readonly content?: PageContent;
      /** The title its file's bookmarks are put under, on the first page of a file inserted (organising-pages.md "Inserting"). */
      readonly bookmark?: string;
    },
  ): PdfChange => ({
    root: 'pages',
    id: page,
    put: {
      rank: entry.rank,
      from: PageSource.entry(entry.from),
      ...(entry.copy !== undefined ? { copy: entry.copy } : {}),
      ...(entry.rotation !== undefined ? { rotation: entry.rotation } : {}),
      ...(entry.content ? { content: PageContent.entry(entry.content) } : {}),
      ...(entry.bookmark !== undefined ? { bookmark: entry.bookmark } : {}),
      ...Object.fromEntries(
        Object.entries(entry.boxes ?? {}).map(([kind, box]) => [kind, [...box]]),
      ),
    },
  }),

  /**
   * A page's content replaced (live-editing-and-storage.md "The layout": A replaced page): only `content` set, so the
   * page's other properties stand; `held` its entry now, null where it has none.
   */
  replacePage: (page: PageName, held: object | null, content: PageContent): PdfChange =>
    held
      ? { root: 'pages', id: page, set: { content: PageContent.entry(content) }, unset: [] }
      : { root: 'pages', id: page, put: { content: PageContent.entry(content) } },

  /** A text box's edit, put whole under its page and first fragment (editing-text.md "Together"). */
  editTextBox: (page: PageName, entry: TextBoxEntry): PdfChange => ({
    root: 'objects',
    id: TextBoxEntry.keyOf(page, entry),
    put: { ...entry },
  }),
  /** An added text box put whole under its own name (editing-text.md "Boxes as objects": Add). */
  addTextBox: (page: PageName, name: AddedName, entry: AddedTextBoxEntry): PdfChange => ({
    root: 'objects',
    id: ObjectKey.of(page, name),
    put: { ...entry },
  }),
  /** A text box's edit taken away: the box is the stored file's again, or an added box is gone. */
  clearTextBox: (page: PageName, first: ObjectName | AddedName): PdfChange => ({
    root: 'objects',
    id: ObjectKey.of(page, first),
    remove: true,
  }),

  /**
   * A picture or a shape placed (objects.md "Placing"): put whole where it has no entry yet, else only the properties
   * that differ set, so another person's change to the others stands. An added picture always has its entry. Null
   * where nothing changes.
   */
  placeObject: (
    page: PageName,
    object: ObjectName | AddedName,
    before: ObjectPlace | null,
    place: ObjectPlace,
  ): PdfChange | null => {
    const id = ObjectKey.of(page, object);
    if (!before)
      return ObjectPlace.isOwn(place)
        ? null
        : { root: 'objects', id, put: { kind: 'object', ...place } };
    if (ObjectPlace.same(before, place)) return null;
    const { set, unset } = ObjectPlace.delta(before, place);
    return { root: 'objects', id, set, unset };
  },
  /** A picture added to a page (objects.md "Pictures"), put whole under its own fresh name. */
  addPicture: (page: PageName, name: AddedName, entry: AddedPictureEntry): PdfChange => ({
    root: 'objects',
    id: ObjectKey.of(page, name),
    put: { ...entry },
  }),
  /** A shape added to a page (objects.md "Shapes": Add), put whole under its own fresh name. */
  addShape: (page: PageName, name: AddedName, entry: AddedShapeEntry): PdfChange => ({
    root: 'objects',
    id: ObjectKey.of(page, name),
    put: { ...entry },
  }),
  /** A link added to a page (objects.md "Links"), put whole under its own fresh name. */
  addLink: (page: PageName, name: AddedName, entry: AddedLinkEntry): PdfChange => ({
    root: 'objects',
    id: ObjectKey.of(page, name),
    put: { ...entry },
  }),
  /** Where an added link goes, changed: only `to` set, so another person's change to its rectangle stands. */
  retargetLink: (page: PageName, name: AddedName, to: AddedLinkTo): PdfChange => ({
    root: 'objects',
    id: ObjectKey.of(page, name),
    set: { to },
    unset: [],
  }),
  /** An added link moved or resized: only `rect` set, so another person's retarget of it stands. */
  placeLink: (page: PageName, name: AddedName, rect: ObjectBounds): PdfChange => ({
    root: 'objects',
    id: ObjectKey.of(page, name),
    set: { rect },
    unset: [],
  }),
  /**
   * An added link's look (objects.md "Links": Look): visible, its look's keys set; invisible, null, each unset. Only
   * its look, so another person's change to where it goes or its rectangle stands.
   */
  restyleLink: (page: PageName, name: AddedName, look: LinkLook | null): PdfChange => ({
    root: 'objects',
    id: ObjectKey.of(page, name),
    set: look ? { ...look } : {},
    unset: look ? [] : [...LINK_LOOK_KEYS],
  }),
  /** An added link locked, `locked` set, or unlocked, unset (objects.md "Links": Locked). */
  lockLink: (page: PageName, name: AddedName, locked: boolean): PdfChange => ({
    root: 'objects',
    id: ObjectKey.of(page, name),
    set: locked ? { locked: true } : {},
    unset: locked ? [] : ['locked'],
  }),
  /** An added picture, shape or link deleted: its entry gone. */
  removeAddedObject: (page: PageName, name: AddedName): PdfChange => ({
    root: 'objects',
    id: ObjectKey.of(page, name),
    remove: true,
  }),
  /**
   * A picture's description set, or taken away where empty (objects.md "Pictures": Alternative text); `held` its
   * entry's description now, null where it has no entry. Null where nothing changes.
   */
  describeObject: (
    page: PageName,
    object: ObjectName | AddedName,
    held: HeldPicture | null,
    alt: string,
  ): PdfChange | null => objectProperty(page, object, held, 'alt', alt || undefined),
  /**
   * Another picture drawn in a picture's place (objects.md "Pictures": Replace); `held` its entry's now, null where
   * it has no entry. Null where nothing changes.
   */
  replacePicture: (
    page: PageName,
    object: ObjectName | AddedName,
    held: HeldPicture | null,
    picture: StampPicture,
  ): PdfChange | null =>
    held?.picture?.key === picture.key
      ? null
      : objectProperty(page, object, held, 'picture', { ...picture }),
  /**
   * A path restyled (objects.md "Shapes": Restyle): only the properties that differ from `held`, its entry's restyle
   * now, set or taken away; put whole where it has no entry (`held` null). Null where nothing changes.
   */
  restyleObject: (
    page: PageName,
    object: ObjectName | AddedName,
    held: { readonly restyle?: ShapeRestyle } | null,
    restyle: ShapeRestyle,
  ): PdfChange | null => {
    const id = ObjectKey.of(page, object);
    if (!held)
      return ShapeLook.isNone(restyle)
        ? null
        : { root: 'objects', id, put: { kind: 'object', ...restyle } };
    const set: Partial<Record<keyof ShapeRestyle, unknown>> = {};
    const unset: (keyof ShapeRestyle)[] = [];
    for (const key of SHAPE_RESTYLE_KEYS) {
      if (restyle[key] === held.restyle?.[key]) continue;
      if (restyle[key] === undefined) unset.push(key);
      else set[key] = restyle[key];
    }
    return Object.keys(set).length + unset.length === 0
      ? null
      : { root: 'objects', id, set, unset };
  },
  /**
   * A picture or a shape given its rank in the page's draw order (objects.md "Arranging"); `held` its entry's now,
   * null where it has none. Null where nothing changes.
   */
  orderObject: (
    page: PageName,
    object: ObjectName | AddedName,
    held: { readonly order?: number } | null,
    order: number,
  ): PdfChange | null => objectProperty(page, object, held, 'order', order),
  /** A picture or a shape of the stored file deleted (objects.md "Placing"): named gone under its key. */
  removeObject: (page: PageName, object: ObjectName): PdfChange => ({
    root: 'removed',
    id: ObjectKey.of(page, object),
    put: { kind: 'object' },
  }),

  /** A named place added (objects.md "Named places": Add place), put whole under its fresh id. */
  addPlace: (id: PlaceId, entry: AddedPlaceEntry): PdfChange => ({
    root: 'places',
    id,
    put: { name: entry.name, page: entry.page, at: entry.at ? [...entry.at] : null },
  }),
  /**
   * A named place renamed: an added one's name set, so another person's change to it stands; one of the file put
   * under its id, its name in the file kept.
   */
  renamePlace: (id: PlaceId, name: string): PdfChange =>
    PlaceId.isFile(id)
      ? { root: 'places', id, put: { name } }
      : { root: 'places', id, set: { name }, unset: [] },
  /** A named place deleted: an added one's entry gone; one of the file named gone in `removed`. */
  removePlace: (id: PlaceId): PdfChange =>
    PlaceId.isFile(id)
      ? { root: 'removed', id, put: { kind: 'place' } }
      : { root: 'places', id, remove: true },

  /**
   * Properties set (document-tools.md "Description"): the standard ones changed in the `properties` entry, put
   * whole where it has none, so another person's change to another property stands; each custom one changed put whole
   * under its key, a file's own removed as null; one added here and removed again, its entry taken away.
   */
  setProperties: (
    held: boolean,
    { standard, custom, drop }: ReturnType<typeof DocumentProperties.delta>,
  ): PdfChange[] => [
    ...(Object.keys(standard).length === 0
      ? []
      : [
          held
            ? { root: 'document' as const, id: PROPERTIES_ENTRY, set: standard, unset: [] }
            : { root: 'document' as const, id: PROPERTIES_ENTRY, put: standard },
        ]),
    ...[...custom].map(([name, value]) => ({
      root: 'document' as const,
      id: DocumentProperties.customKey(name),
      put: { value },
    })),
    ...drop.map((name) => ({
      root: 'document' as const,
      id: DocumentProperties.customKey(name),
      remove: true as const,
    })),
  ],

  /**
   * The calculation order set (building-fields.md "Tab order and calculation order"), put whole in place of the order
   * `held`; null where it is the same.
   */
  setCalculationOrder: (
    held: readonly string[] | null,
    order: readonly string[],
  ): PdfChange | null =>
    held && JSON.stringify(held) === JSON.stringify(order)
      ? null
      : { root: 'document', id: CALCULATION_ORDER_ENTRY, put: FieldCalculationOrder.entry(order) },

  /**
   * The initial view's parts set (document-tools.md "Initial view"): set on the `initialView` entry where it has one
   * (`held`), so another person's change to another part stands; else the entry put with them. Null where none is set.
   */
  setInitialView: (held: boolean, set: InitialViewSet): PdfChange | null => {
    if (InitialView.isNone(set)) return null;
    const values: PdfEntry = { ...set };
    return held
      ? { root: 'document', id: INITIAL_VIEW_ENTRY, set: values, unset: [] }
      : { root: 'document', id: INITIAL_VIEW_ENTRY, put: values };
  },

  /**
   * A bookmark changed (document-tools.md "Changing bookmarks"): `change` set on its entry where it has one
   * (`held`), so another person's change to another property stands; else its entry put with it. A bookmark added is
   * put whole; one deleted holds `deleted`.
   */
  bookmark: (id: BookmarkId, held: boolean, change: BookmarkEntry): PdfChange => {
    const { to, ...rest } = change;
    const values: PdfEntry = { ...rest, ...(to ? { to: { ...to } } : {}) };
    return held
      ? { root: 'document', id: Bookmarks.keyOf(id), set: values, unset: [] }
      : { root: 'document', id: Bookmarks.keyOf(id), put: values };
  },

  /** A header and footer set added, or updated (document-tools.md "A set"): put whole under its id. */
  headerFooter: (id: HeaderFooterId, set: HeaderFooterSet): PdfChange => ({
    root: 'document',
    id: HeaderFooter.keyOf(id),
    put: {
      ...set,
      boxes: { ...set.boxes },
      margins: [...set.margins],
      pages: { ...set.pages },
    },
  }),
  /**
   * A header and footer set taken out: one of the stored file (`ofFile`) held removed by its id, so the bake draws its
   * pages without it; one added here, its entry taken away.
   */
  removeHeaderFooter: (id: HeaderFooterId, ofFile: boolean): PdfChange =>
    ofFile
      ? { root: 'document', id: HeaderFooter.keyOf(id), put: { removed: true } }
      : { root: 'document', id: HeaderFooter.keyOf(id), remove: true },

  /** A watermark added, or updated (document-tools.md "A watermark"): put whole under its id. */
  watermark: (id: WatermarkId, set: WatermarkSet): PdfChange => ({
    root: 'document',
    id: Watermark.keyOf(id),
    put: { ...set, offset: [...set.offset], pages: { ...set.pages } },
  }),
  /**
   * A watermark taken out: one of the stored file (`ofFile`), or another program's, held removed by its id, so the
   * bake draws its pages without it; one added here, its entry taken away.
   */
  removeWatermark: (id: WatermarkId, ofFile: boolean): PdfChange =>
    ofFile
      ? { root: 'document', id: Watermark.keyOf(id), put: { removed: true } }
      : { root: 'document', id: Watermark.keyOf(id), remove: true },

  /** A background added, or updated (document-tools.md "A background"): put whole under its id. */
  background: (id: BackgroundId, set: BackgroundSet): PdfChange => ({
    root: 'document',
    id: Background.keyOf(id),
    put: { ...set, offset: [...set.offset], pages: { ...set.pages } },
  }),
  /** A background taken out, as a watermark is. */
  removeBackground: (id: BackgroundId, ofFile: boolean): PdfChange =>
    ofFile
      ? { root: 'document', id: Background.keyOf(id), put: { removed: true } }
      : { root: 'document', id: Background.keyOf(id), remove: true },

  /** A file added, or an added file renamed or described (document-tools.md "Changing embedded files"): put whole. */
  addedEmbeddedFile: (id: EmbeddedFileId, added: AddedEmbeddedFile): PdfChange => ({
    root: 'document',
    id: EmbeddedFileEntries.keyOf(id),
    put: EmbeddedFileEntries.written(added),
  }),
  /** A stored file's embedded file renamed or described: what differs from the file put; nothing, the entry taken. */
  editedEmbeddedFile: (id: EmbeddedFileId, edit: EmbeddedFileEdit): PdfChange =>
    Object.keys(edit).length === 0
      ? { root: 'document', id: EmbeddedFileEntries.keyOf(id), remove: true }
      : { root: 'document', id: EmbeddedFileEntries.keyOf(id), put: { ...edit } },
  /** An embedded file deleted: one of the stored file held removed by its place; one added here, its entry taken. */
  removeEmbeddedFile: (id: EmbeddedFileId): PdfChange =>
    EmbeddedFileEntries.placeOf(id) === null
      ? { root: 'document', id: EmbeddedFileEntries.keyOf(id), remove: true }
      : { root: 'document', id: EmbeddedFileEntries.keyOf(id), put: { removed: true } },

  /** A field built, or changed (building-fields.md "In the file"): put whole under its id. */
  builtField: (id: BuiltFieldId, field: BuiltField): PdfChange => ({
    root: 'fields',
    id,
    put: BuiltFields.written(field),
  }),
  /**
   * A built field's properties changed (building-fields.md "Properties"): only the keys given set or unset, so two
   * people changing two properties keep both; null where nothing changes.
   */
  changeBuiltField: (
    id: BuiltFieldId,
    delta: { readonly set: PdfEntry; readonly unset: readonly string[] },
  ): PdfChange | null =>
    Object.keys(delta.set).length + delta.unset.length === 0
      ? null
      : { root: 'fields', id, set: { ...delta.set }, unset: [...delta.unset] },
  /**
   * A field of the file changed (building-fields.md "A field of the file"): each property given set as a whole value on
   * its place's entry, the entry made where `there` says it is not yet; null where nothing changes.
   */
  changeFileField: (
    id: FileFieldPlaceId,
    set: FileFieldChange,
    there: boolean,
  ): PdfChange | null =>
    Object.keys(set).length === 0
      ? null
      : there
        ? { root: 'fields', id, set: { ...set }, unset: [] }
        : { root: 'fields', id, put: { ...set } },
  /** A page's recognised words (scans.md "What recognition gives"), put whole under its page name. */
  recognise: (page: PageName, recognised: RecognisedPage): PdfChange => ({
    root: 'recognised',
    id: page,
    put: RecognisedPage.entry(recognised),
  }),
  /** A built field deleted: its entry taken. */
  removeBuiltField: (id: BuiltFieldId): PdfChange => ({ root: 'fields', id, remove: true }),

  /** A text box grouped by hand (editing-text.md "Split and Join"), put whole under its page and first fragment. */
  groupTextBox: (page: PageName, lines: readonly (readonly number[])[]): PdfChange => {
    const entry = TextBoxGroupEntry.of(lines);
    return { root: 'boxes', id: TextBoxGroupEntry.keyOf(page, entry), put: { ...entry } };
  },
  /** A grouping by hand taken away, by its first fragment: those fragments are grouped as read again. */
  ungroupTextBox: (page: PageName, first: number): PdfChange => ({
    root: 'boxes',
    id: ObjectKey.of(page, ObjectName.of(first)),
    remove: true,
  }),

  /** The change that takes `change` back, read from the state before it is made; null where it changes nothing. */
  inverse: (doc: Y.Doc, change: PdfChange): PdfChange | null => {
    const { root, id } = change;
    const entry = entryAt(doc, root, id);
    if ('remove' in change) return entry ? { root, id, put: held(entry) } : null;
    if ('put' in change) return entry ? { root, id, put: held(entry) } : { root, id, remove: true };
    if (!entry) return null;
    const touched = [...Object.keys(change.set), ...change.unset];
    const before = touched.filter((key) => entry.has(key));
    return {
      root,
      id,
      set: Object.fromEntries(before.map((key) => [key, plain(entry.get(key))])),
      unset: touched.filter((key) => !entry.has(key)),
    };
  },

  /** Makes the change as one step; refused whole, by name, where it cannot be made. */
  apply: (doc: Y.Doc, change: PdfChange, origin?: unknown): PdfChangeRefusal | null => {
    const refusal = refusalOf(doc, change);
    if (refusal === 'pdf_certified') PdfCertifiedChanges.refused(doc);
    if (refusal) return refusal;
    doc.transact(() => write(doc, change), origin);
    return null;
  },
} as const;

export const PdfChangeset = {
  /**
   * Makes the changes in order as one step, or none of them where one is refused. `back` takes the whole changeset
   * back when applied as a changeset itself.
   */
  apply: (doc: Y.Doc, changes: readonly PdfChange[], origin?: unknown): PdfChangesetResult => {
    const back: PdfChange[] = [];
    let refused: { refusal: PdfChangeRefusal; at: number } | null = null;
    doc.transact(() => {
      for (const [at, change] of changes.entries()) {
        const refusal = refusalOf(doc, change);
        if (refusal) {
          refused = { refusal, at };
          break;
        }
        const inverse = PdfChange.inverse(doc, change);
        if (inverse) back.unshift(inverse);
        write(doc, change);
      }
      // One refused: what the earlier ones wrote is written back within the same step, so nothing is seen to change.
      if (refused) for (const inverse of back) write(doc, inverse);
    }, origin);
    if ((refused as { refusal: PdfChangeRefusal } | null)?.refusal === 'pdf_certified')
      PdfCertifiedChanges.refused(doc);
    return refused
      ? { ok: false, ...(refused as { refusal: PdfChangeRefusal; at: number }) }
      : { ok: true, back };
  },
} as const;
