// A PDF document's live changes (docs/specs/035-pdf-documents/live-editing-and-storage.md "The live model", "The
// layout"): everything changed since the stored file, as one Yjs state every reader shares: the surface, the room,
// the api, agents and the CLI. Maps by id, each property a whole value, so two people changing one mark merge per
// property. A PDF nobody changed has no state at all.
import * as Y from 'yjs';
import { blobKeyOf, isBlobKey, type BlobKey } from '@livedoc/document';
import { canonical } from './canonical';
import { Bookmarks, type BookmarkEntry, type BookmarkId } from './bookmarks';
import {
  DocumentProperties,
  PDF_STANDARD_PROPERTIES,
  PROPERTIES_ENTRY,
  type PdfStandardProperty,
  type PropertiesSet,
} from './document-properties';
import { PageTabOrders, type PageTabs } from './field-tab-order';
import { FieldValue } from './field-value';
import { INITIAL_VIEW_ENTRY, InitialView, type InitialViewSet } from './initial-view';
import { CALCULATION_ORDER_ENTRY, FieldCalculationOrder } from './field-calculation-order';
import { HeaderFooter, type HeaderFooterEntry, type HeaderFooterId } from './header-footer';
import { Watermark, type WatermarkEntry, type WatermarkId } from './watermark';
import { Background, type BackgroundEntry, type BackgroundId } from './background';
import { EmbeddedFileEntries, type EmbeddedFileEntry } from './embedded-file-entry';
import { BuiltFields, type BuiltField, type BuiltFieldId } from './built-field';
import { FileFieldChanges, type FileFieldChange, type FileFieldPlaceId } from './file-field-change';
import type { EmbeddedFileId } from './embedded-file';
import { PDF_MAX_MARKS, PDF_MAX_PAGES, PDF_NAME_MAX_CHARS } from './limits';
import { Mark } from './mark';
import { PageName } from './page-name';
import { PageOrder, isBookmarkTitle, type InsertedPage, type PagePlace } from './page-order';
import { PageCopy } from './page-copy';
import { PageSource } from './page-source';
import { PageBoxes, type PageBoxSet } from './page-boxes';
import { PageContent } from './page-content';
import { PageLabels, type PageLabelEntry } from './page-labels';
import type { ObjectPlace } from './object-place';
import { ObjectEntry } from './object-entry';
import type { ShapeRestyle } from './shape-look';
import { AddedPicture, type AddedPictureRead } from './added-picture';
import { AddedShape, type AddedShapeRead } from './added-shape';
import { AddedLink, type AddedLinkRead } from './added-link';
import { NamedPlace, PlaceId, type PlaceEntry } from './named-place';
import type { StampPicture } from './custom-stamp';
import { PdfChange, type RemovedKind } from './pdf-change';
import { AddedName } from './added-text-box';
import { RecognisedPage } from './recognised-page';
import {
  ObjectKey,
  ObjectName,
  PageTextEntry,
  TextBoxEntry,
  TextBoxGroupEntry,
} from './text-box-entry';

/** Every root of the layout, in the spec's order. */
export const PDF_ROOTS = [
  'stored',
  'pages',
  'marks',
  'threads',
  'fieldValues',
  'objects',
  'boxes',
  'fields',
  'document',
  'places',
  'recognised',
  'removed',
] as const;
export type PdfRoot = (typeof PDF_ROOTS)[number];

/**
 * A picture or a shape of the stored file placed, or deleted (`place` null), on its page; a picture's description,
 * and the picture drawn in its place.
 */
export type ObjectEdited = {
  readonly page: PageName;
  readonly object: ObjectName;
  readonly place: ObjectPlace | null;
  readonly alt?: string;
  readonly picture?: StampPicture;
  readonly restyle?: ShapeRestyle;
  /** Its rank in the page's draw order (objects.md "Arranging"). */
  readonly order?: number;
};

/** A shape added to a page (objects.md "Shapes": Add), by its own name. */
export type AddedShapeEdited = AddedShapeRead & {
  readonly page: PageName;
  readonly name: AddedName;
};

/** A picture added to a page (objects.md "Pictures"), by its own name. */
export type AddedPictureEdited = AddedPictureRead & {
  readonly page: PageName;
  readonly name: AddedName;
};

/** A link added to a page (objects.md "Links"), by its own name. */
export type AddedLinkEdited = AddedLinkRead & {
  readonly page: PageName;
  readonly name: AddedName;
};

/** The stored file: its key, its pages, and whether it holds comment threads a bake wrote into it (comments.md "In
 *  the file"), which a room's replacement says. */
export type PdfStored = {
  readonly blob: BlobKey;
  readonly pages: number;
  readonly holdsThreads?: true;
};

/** Why a mark was refused whole: past the limit ("Limits"), or forbidden by the file's certification (signing.md
 *  "Certified files"). */
export type PdfLimitRefusal = 'pdf_too_many_marks' | 'pdf_certified';

// A state with nothing in it, what merging no updates answers: an update of no structs and no deletions, two zero
// counts. Written out, never made from a live document: making one draws random numbers, which a Worker refuses
// while its modules load.
const EMPTY = Uint8Array.of(0, 0);

const marksOf = (doc: Y.Doc): Y.Map<Y.Map<unknown>> => doc.getMap<Y.Map<unknown>>('marks');

const holdsNothing = (doc: Y.Doc, root: PdfRoot): boolean => doc.getMap(root).size === 0;

export const PdfLiveChanges = {
  /**
   * A live document holding the given updates. Garbage collection is off: versions are a point in the live changes,
   * which needs deleted items kept (saving.md "Previous versions and version history").
   */
  load: (updates: readonly Uint8Array[] = []): Y.Doc => {
    const doc = new Y.Doc({ gc: false });
    for (const update of updates) Y.applyUpdate(doc, update);
    return doc;
  },
  /** The updates as one update, without a live document. */
  merge: (updates: readonly Uint8Array[]): Uint8Array =>
    updates.length === 0 ? EMPTY.slice() : Y.mergeUpdates([...updates]),
  /** Whether the bytes decode as a Yjs update; a frame that does not is refused before anything stores it. */
  decodes: (update: Uint8Array): boolean => {
    try {
      Y.decodeUpdate(update);
      return true;
    } catch {
      return false;
    }
  },
  /** The state vector of an update: what it holds, client by client. */
  stateVectorOf: (update: Uint8Array): Uint8Array => Y.encodeStateVectorFromUpdate(update),
  /** Whether the bytes decode as a state vector. */
  isStateVector: (bytes: Uint8Array): boolean => {
    try {
      Y.decodeStateVector(bytes);
      return true;
    } catch {
      return false;
    }
  },
  /** What `update` holds beyond `stateVector`: a catch-up's answer. */
  since: (update: Uint8Array, stateVector: Uint8Array): Uint8Array =>
    Y.diffUpdate(update, stateVector),
  /** The whole state as one update. */
  encode: (doc: Y.Doc): Uint8Array => Y.encodeStateAsUpdate(doc),

  /** The stored file the changes are on, or null when the state names none: then it is the tab's own `blob`. */
  stored: (doc: Y.Doc): PdfStored | null => {
    const map = doc.getMap<unknown>('stored');
    const blob = map.get('blob');
    const pages = map.get('pages');
    if (!isBlobKey(blob)) return null;
    if (typeof pages !== 'number' || !Number.isInteger(pages) || pages < 0 || pages > PDF_MAX_PAGES)
      return null;
    return map.get('holdsThreads') === true ? { blob, pages, holdsThreads: true } : { blob, pages };
  },
  /** Names the stored file: written once per stored file, by whoever first changes it; what the room said of the
   *  threads it holds is kept. */
  setStored: (doc: Y.Doc, stored: PdfStored, origin?: unknown): void => {
    doc.transact(() => {
      const map = doc.getMap<unknown>('stored');
      map.set('blob', stored.blob);
      map.set('pages', stored.pages);
      if (stored.holdsThreads) map.set('holdsThreads', true);
    }, origin);
  },

  /** Every mark, in the order of their ids; an entry that is no mark is left out. */
  marks: (doc: Y.Doc): readonly Mark[] => {
    const marks: Mark[] = [];
    for (const entry of marksOf(doc).values()) {
      const mark = entry instanceof Y.Map ? Mark.parse(entry.toJSON()) : null;
      if (mark) marks.push(mark);
    }
    return marks.sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  },
  /** The mark of an id as the live changes hold it now; null where there is none, or what is there is no mark. */
  mark: (doc: Y.Doc, id: string): Mark | null => {
    const entry = marksOf(doc).get(id);
    return entry instanceof Y.Map ? Mark.parse(entry.toJSON()) : null;
  },
  /** How many more marks the document takes before PDF_MAX_MARKS ("Limits"): a change of several asks it first. */
  marksRoom: (doc: Y.Doc): number => Math.max(0, PDF_MAX_MARKS - marksOf(doc).size),
  /** Adds a mark as one change, each property a whole value; refused whole past the limit, or where certified. */
  addMark: (doc: Y.Doc, mark: Mark, origin?: unknown): PdfLimitRefusal | null => {
    const refusal = PdfChange.apply(doc, PdfChange.addMark(mark), origin);
    return refusal === null ? null : refusal === 'pdf_certified' ? refusal : 'pdf_too_many_marks';
  },
  /** Removes a mark made in LiveDoc; a mark that is not there changes nothing. */
  removeMark: (doc: Y.Doc, id: string, origin?: unknown): void => {
    if (marksOf(doc).has(id)) PdfChange.apply(doc, PdfChange.removeMark(id), origin);
  },

  /** The field values people filled in, by field name; what does not hold a value is left out. */
  fieldValues: (doc: Y.Doc): FieldValue[] => {
    const values: FieldValue[] = [];
    for (const entry of doc.getMap<unknown>('fieldValues').values()) {
      const value = entry instanceof Y.Map ? FieldValue.parse(entry.toJSON()) : null;
      if (value) values.push(value);
    }
    return values.sort((a, b) => (a.field < b.field ? -1 : a.field > b.field ? 1 : 0));
  },
  /**
   * The text boxes edited and added, each with its page and its object name, in the order of their keys; an entry
   * that is no edit is left out.
   */
  textBoxEdits: (
    doc: Y.Doc,
  ): { page: PageName; object: ObjectName | AddedName; edit: PageTextEntry }[] => {
    const edits: {
      key: string;
      page: PageName;
      object: ObjectName | AddedName;
      edit: PageTextEntry;
    }[] = [];
    for (const [key, entry] of doc.getMap<unknown>('objects').entries()) {
      const named = ObjectKey.parse(key);
      if (!named || !(entry instanceof Y.Map)) continue;
      const edit = PageTextEntry.parse(named.object, entry.toJSON());
      // An edit is held under its own first fragment's name, never another's; an added box under its own.
      if (edit && (edit.kind === 'added' || TextBoxEntry.keyOf(named.page, edit) === key))
        edits.push({ key, page: named.page, object: named.object, edit });
    }
    return edits
      .sort((a, b) => (a.key < b.key ? -1 : a.key > b.key ? 1 : 0))
      .map(({ page, object, edit }) => ({ page, object, edit }));
  },
  /**
   * The text boxes grouped by hand (editing-text.md "Split and Join"), each with its page and its lines' fragments, in
   * the order of their keys; an entry that is no grouping, or under another fragment's name, is left out.
   */
  textBoxGroups: (doc: Y.Doc): { page: PageName; lines: number[][] }[] => {
    const groups: { key: string; page: PageName; lines: number[][] }[] = [];
    for (const [key, entry] of doc.getMap<unknown>('boxes').entries()) {
      const named = ObjectKey.parse(key);
      if (!named || !(entry instanceof Y.Map)) continue;
      const group = TextBoxGroupEntry.parse(entry.toJSON());
      if (group && TextBoxGroupEntry.keyOf(named.page, group) === key)
        groups.push({ key, page: named.page, lines: TextBoxGroupEntry.lines(group) });
    }
    return groups
      .sort((a, b) => (a.key < b.key ? -1 : a.key > b.key ? 1 : 0))
      .map(({ page, lines }) => ({ page, lines }));
  },
  /**
   * The pictures and shapes of the stored file placed or deleted (objects.md "Placing"), each with its page and its
   * object name, in the order of their keys: a deleted one's place null. An entry that is no place is left out.
   */
  objectEdits: (doc: Y.Doc): ObjectEdited[] => {
    const edits = new Map<string, ObjectEdited>();
    for (const [key, entry] of doc.getMap<unknown>('objects').entries()) {
      const named = ObjectKey.parse(key);
      const object = named && ObjectName.parse(named.object);
      const read = entry instanceof Y.Map ? ObjectEntry.parse(entry.toJSON()) : null;
      if (named && object && read) edits.set(key, { page: named.page, object, ...read });
    }
    for (const [key, entry] of doc.getMap<unknown>('removed').entries()) {
      const named = ObjectKey.parse(key);
      const object = named && ObjectName.parse(named.object);
      if (named && object && entry instanceof Y.Map && entry.get('kind') === 'object')
        edits.set(key, { page: named.page, object, place: null });
    }
    return [...edits].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)).map(([, edit]) => edit);
  },
  /**
   * The shapes added to pages (objects.md "Shapes": Add), each with its page and its name, in the order of their keys:
   * the order they draw in. An entry that is no added shape is left out.
   */
  addedShapes: (doc: Y.Doc): AddedShapeEdited[] => {
    const added: { key: string; shape: AddedShapeEdited }[] = [];
    for (const [key, entry] of doc.getMap<unknown>('objects').entries()) {
      const named = ObjectKey.parse(key);
      const name = named && AddedName.parse(named.object);
      const read = name && entry instanceof Y.Map ? AddedShape.parse(entry.toJSON()) : null;
      if (named && name && read) added.push({ key, shape: { page: named.page, name, ...read } });
    }
    return added
      .sort((a, b) => (a.key < b.key ? -1 : a.key > b.key ? 1 : 0))
      .map(({ shape }) => shape);
  },
  /**
   * The pictures added to pages (objects.md "Pictures"), each with its page and its name, in the order of their keys:
   * the order they draw in. An entry that is no added picture is left out.
   */
  addedPictures: (doc: Y.Doc): AddedPictureEdited[] => {
    const added: { key: string; picture: AddedPictureEdited }[] = [];
    for (const [key, entry] of doc.getMap<unknown>('objects').entries()) {
      const named = ObjectKey.parse(key);
      const name = named && AddedName.parse(named.object);
      const read = name && entry instanceof Y.Map ? AddedPicture.parse(entry.toJSON()) : null;
      if (named && name && read) added.push({ key, picture: { page: named.page, name, ...read } });
    }
    return added
      .sort((a, b) => (a.key < b.key ? -1 : a.key > b.key ? 1 : 0))
      .map(({ picture }) => picture);
  },
  /**
   * The links added to pages (objects.md "Links"), each with its page and its name, in the order of their keys: the
   * order they are written in. An entry that is no added link is left out.
   */
  addedLinks: (doc: Y.Doc): AddedLinkEdited[] => {
    const added: { key: string; link: AddedLinkEdited }[] = [];
    for (const [key, entry] of doc.getMap<unknown>('objects').entries()) {
      const named = ObjectKey.parse(key);
      const name = named && AddedName.parse(named.object);
      const read = name && entry instanceof Y.Map ? AddedLink.parse(entry.toJSON()) : null;
      if (named && name && read) added.push({ key, link: { page: named.page, name, ...read } });
    }
    return added
      .sort((a, b) => (a.key < b.key ? -1 : a.key > b.key ? 1 : 0))
      .map(({ link }) => link);
  },
  /**
   * The named places added, and the file's renamed (objects.md "Named places"), by id; an entry that is no place is
   * left out. A place of the file deleted is in `removed`.
   */
  placeEntries: (doc: Y.Doc): ReadonlyMap<PlaceId, PlaceEntry> => {
    const entries = new Map<PlaceId, PlaceEntry>();
    for (const [key, entry] of doc.getMap<unknown>('places').entries()) {
      const id = PlaceId.parse(key);
      const read = id && entry instanceof Y.Map ? NamedPlace.parse(id, entry.toJSON()) : null;
      if (id && read) entries.set(id, read);
    }
    return entries;
  },
  /** The bookmarks changed or added (document-tools.md "Changing bookmarks"), by id; a malformed entry left out. */
  /** The header and footer sets added, updated or taken out here, by id (document-tools.md "A set"). */
  headerFooters: (doc: Y.Doc): ReadonlyMap<HeaderFooterId, HeaderFooterEntry> => {
    const entries = new Map<HeaderFooterId, HeaderFooterEntry>();
    for (const [key, entry] of doc.getMap<unknown>('document').entries()) {
      const id = HeaderFooter.idOfKey(key);
      const read =
        id && entry instanceof Y.Map ? HeaderFooter.parseEntry(id, entry.toJSON()) : null;
      if (id && read) entries.set(id, read);
    }
    return entries;
  },
  /** The watermarks added, updated or taken out here, by id (document-tools.md "A watermark"). */
  watermarks: (doc: Y.Doc): ReadonlyMap<WatermarkId, WatermarkEntry> => {
    const entries = new Map<WatermarkId, WatermarkEntry>();
    for (const [key, entry] of doc.getMap<unknown>('document').entries()) {
      const id = Watermark.idOfKey(key);
      const read = id && entry instanceof Y.Map ? Watermark.parseEntry(id, entry.toJSON()) : null;
      if (id && read) entries.set(id, read);
    }
    return entries;
  },
  /** The backgrounds added, updated or taken out here, by id (document-tools.md "A background"). */
  backgrounds: (doc: Y.Doc): ReadonlyMap<BackgroundId, BackgroundEntry> => {
    const entries = new Map<BackgroundId, BackgroundEntry>();
    for (const [key, entry] of doc.getMap<unknown>('document').entries()) {
      const id = Background.idOfKey(key);
      const read = id && entry instanceof Y.Map ? Background.parseEntry(id, entry.toJSON()) : null;
      if (id && read) entries.set(id, read);
    }
    return entries;
  },
  /** The embedded files added, renamed, described or deleted here, by id (document-tools.md "Changing embedded
   *  files"). */
  embeddedFiles: (doc: Y.Doc): ReadonlyMap<EmbeddedFileId, EmbeddedFileEntry> => {
    const entries = new Map<EmbeddedFileId, EmbeddedFileEntry>();
    for (const [key, entry] of doc.getMap<unknown>('document').entries()) {
      const id = EmbeddedFileEntries.idOfKey(key);
      const read =
        id && entry instanceof Y.Map ? EmbeddedFileEntries.parseEntry(id, entry.toJSON()) : null;
      if (id && read) entries.set(id, read);
    }
    return entries;
  },
  /** The fields built here, by id, in the order built (building-fields.md "In the file"). */
  builtFields: (doc: Y.Doc): ReadonlyMap<BuiltFieldId, BuiltField> => {
    const read: [BuiltFieldId, BuiltField][] = [];
    for (const [id, entry] of doc.getMap<unknown>('fields').entries()) {
      const field =
        BuiltFields.isId(id) && entry instanceof Y.Map ? BuiltFields.parse(entry.toJSON()) : null;
      if (field) read.push([id, field]);
    }
    return new Map(read.sort(([a, x], [b, y]) => x.added - y.added || (a < b ? -1 : 1)));
  },
  /** What was changed of the file's own fields, by place (building-fields.md "A field of the file"). */
  fileFieldChanges: (doc: Y.Doc): ReadonlyMap<FileFieldPlaceId, FileFieldChange> => {
    const read = new Map<FileFieldPlaceId, FileFieldChange>();
    for (const [id, entry] of doc.getMap<unknown>('fields').entries()) {
      const change =
        FileFieldChanges.isId(id) && entry instanceof Y.Map
          ? FileFieldChanges.parse(entry.toJSON())
          : null;
      if (change && Object.keys(change).length > 0) read.set(id, change);
    }
    return read;
  },
  bookmarks: (doc: Y.Doc): ReadonlyMap<BookmarkId, BookmarkEntry> => {
    const entries = new Map<BookmarkId, BookmarkEntry>();
    for (const [key, entry] of doc.getMap<unknown>('document').entries()) {
      const id = Bookmarks.idOfKey(key);
      const read = id && entry instanceof Y.Map ? Bookmarks.parseEntry(entry.toJSON()) : null;
      if (id && read) entries.set(id, read);
    }
    return entries;
  },
  /** The calculation order set while fields are built (building-fields.md "Tab order and calculation order"). */
  calculationOrder: (doc: Y.Doc): readonly string[] | null => {
    const entry: unknown = doc.getMap<unknown>('document').get(CALCULATION_ORDER_ENTRY);
    return entry instanceof Y.Map ? FieldCalculationOrder.parse(entry.toJSON()) : null;
  },
  /** The initial view's parts set (document-tools.md "Initial view"); each one not its part's value read as unset. */
  initialView: (doc: Y.Doc): InitialViewSet => {
    const entry: unknown = doc.getMap<unknown>('document').get(INITIAL_VIEW_ENTRY);
    return entry instanceof Y.Map ? InitialView.parseSet(entry.toJSON()) : {};
  },
  /**
   * The properties set (document-tools.md "Description"): each standard one whose value is text within its limit, and
   * each custom one under a custom property's key whose value is that or null; anything else is read as none.
   */
  properties: (doc: Y.Doc): PropertiesSet => {
    const standard: Partial<Record<PdfStandardProperty, string>> = {};
    const custom = new Map<string, string | null>();
    for (const [key, entry] of doc.getMap<unknown>('document').entries()) {
      if (!(entry instanceof Y.Map)) continue;
      if (key === PROPERTIES_ENTRY) {
        for (const property of PDF_STANDARD_PROPERTIES) {
          const value: unknown = entry.get(property);
          if (DocumentProperties.isValue(value)) standard[property] = value;
        }
        continue;
      }
      const name = DocumentProperties.customName(key);
      const value: unknown = entry.get('value');
      if (name && (value === null || DocumentProperties.isValue(value))) custom.set(name, value);
    }
    return { standard, custom };
  },
  /**
   * Whether a bake of the changes rewrites the stored file (saving.md "Addition or rewrite"): a page turned, moved or
   * deleted, a text box edited, a picture or shape placed or deleted, a picture added, or a header and footer set
   * added, updated or taken out. Such a bake does not begin with the stored file.
   */
  rewrites: (doc: Y.Doc): boolean =>
    PdfLiveChanges.pageTurns(doc).size > 0 ||
    PdfLiveChanges.pageBoxes(doc).size > 0 ||
    PdfLiveChanges.pagesMoved(doc) ||
    PdfLiveChanges.pagesDeleted(doc) ||
    PdfLiveChanges.textBoxEdits(doc).length > 0 ||
    PdfLiveChanges.objectEdits(doc).length > 0 ||
    PdfLiveChanges.addedPictures(doc).length > 0 ||
    PdfLiveChanges.addedShapes(doc).length > 0 ||
    PdfLiveChanges.headerFooters(doc).size > 0 ||
    PdfLiveChanges.watermarks(doc).size > 0 ||
    PdfLiveChanges.backgrounds(doc).size > 0,
  /** What of the stored file was deleted, by id. */
  removed: (doc: Y.Doc): ReadonlyMap<string, RemovedKind> => {
    const removed = new Map<string, RemovedKind>();
    for (const [id, entry] of doc.getMap<unknown>('removed').entries()) {
      const kind: unknown = entry instanceof Y.Map ? entry.get('kind') : undefined;
      if (
        kind === 'mark' ||
        kind === 'field' ||
        kind === 'object' ||
        kind === 'link' ||
        kind === 'place'
      )
        removed.set(id, kind);
    }
    return removed;
  },
  /** Each page's tab order set while fields are built, by page name (building-fields.md "Tab order and calculation order"). */
  pageTabs: (doc: Y.Doc): ReadonlyMap<PageName, PageTabs> => {
    const tabs = new Map<PageName, PageTabs>();
    for (const [name, entry] of doc.getMap<unknown>('pages').entries()) {
      const page = PageName.parse(name);
      const set =
        entry instanceof Y.Map ? PageTabOrders.parse(entry.get('tabs'), entry.get('order')) : null;
      if (page && set) tabs.set(page, set);
    }
    return tabs;
  },
  /** How far each turned page stands turned, by page name; a page nobody turned is not named. */
  pageTurns: (doc: Y.Doc): ReadonlyMap<PageName, 0 | 90 | 180 | 270> => {
    const turns = new Map<PageName, 0 | 90 | 180 | 270>();
    for (const [name, entry] of doc.getMap<unknown>('pages').entries()) {
      const page = PageName.parse(name);
      const rotation: unknown = entry instanceof Y.Map ? entry.get('rotation') : undefined;
      if (page && (rotation === 0 || rotation === 90 || rotation === 180 || rotation === 270))
        turns.set(page, rotation);
    }
    return turns;
  },
  /**
   * The boxes each page's entry sets, by page name (live-editing-and-storage.md "A page's own changes"); a page whose
   * entry sets none is not named.
   */
  pageBoxes: (doc: Y.Doc): ReadonlyMap<PageName, PageBoxSet> => {
    const boxes = new Map<PageName, PageBoxSet>();
    for (const [name, entry] of doc.getMap<unknown>('pages').entries()) {
      const page = PageName.parse(name);
      if (!page || !(entry instanceof Y.Map)) continue;
      const set = PageBoxes.parseSet(entry.toJSON());
      if (Object.keys(set).length > 0) boxes.set(page, set);
    }
    return boxes;
  },

  /**
   * The content each replaced page takes, by page name (live-editing-and-storage.md "The layout": A replaced page); a
   * page whose entry holds none, or none that reads, is not named.
   */
  pageContents: (doc: Y.Doc): ReadonlyMap<PageName, PageContent> => {
    const contents = new Map<PageName, PageContent>();
    for (const [name, entry] of doc.getMap<unknown>('pages').entries()) {
      const page = PageName.parse(name);
      if (!page || !(entry instanceof Y.Map)) continue;
      const content = PageContent.parse(entry.get('content'));
      if (content) contents.set(page, content);
    }
    return contents;
  },

  /** The pages' recognised words, by page name (scans.md "What recognition gives"); an entry that is none is skipped. */
  recognised: (doc: Y.Doc): ReadonlyMap<PageName, RecognisedPage> => {
    const pages = new Map<PageName, RecognisedPage>();
    for (const [name, entry] of doc.getMap<unknown>('recognised').entries()) {
      const page = PageName.parse(name);
      const read = page && entry instanceof Y.Map ? RecognisedPage.read(entry.toJSON()) : null;
      if (page && read) pages.set(page, read);
    }
    return pages;
  },

  /**
   * Where each page stands, by page name (live-editing-and-storage.md "The layout": The page order): its rank where
   * it was moved, whether it was deleted and by whom, and where an inserted page came from; a page whose entry says
   * none of these is not named.
   */
  pagePlaces: (doc: Y.Doc): ReadonlyMap<PageName, PagePlace> => {
    const places = new Map<PageName, PagePlace>();
    for (const [name, entry] of doc.getMap<unknown>('pages').entries()) {
      const page = PageName.parse(name);
      if (!page || !(entry instanceof Y.Map)) continue;
      const rank = PageOrder.parseRank(entry.get('rank'));
      const deleted = entry.get('deleted') === true;
      const by: unknown = entry.get('deletedBy');
      const deletedBy =
        deleted && typeof by === 'string' && by.length <= PDF_NAME_MAX_CHARS ? by : undefined;
      // Only an inserted page comes from somewhere: a stored page's entry naming a source is read as naming none.
      const from =
        PageName.objectNumber(page) === null ? PageSource.parse(entry.get('from')) : null;
      const copy: unknown = entry.get('copy');
      const bookmark: unknown = entry.get('bookmark');
      if (rank || deleted || from)
        places.set(page, {
          ...(rank ? { rank } : {}),
          ...(deleted ? { deleted } : {}),
          ...(deletedBy !== undefined ? { deletedBy } : {}),
          ...(from ? { from } : {}),
          ...(from && PageCopy.isCopy(copy) ? { copy } : {}),
          // organising-pages.md "Inserting": only a page of another file brings its file's bookmarks.
          ...(from && 'file' in from && isBookmarkTitle(bookmark) ? { bookmark } : {}),
        });
    }
    return places;
  },
  /** A page's entry as it holds it now, each property a whole value; null where it has none. */
  pageEntry: (doc: Y.Doc, page: PageName): Readonly<Record<string, unknown>> | null => {
    const entry = doc.getMap<unknown>('pages').get(page);
    return entry instanceof Y.Map ? entry.toJSON() : null;
  },
  /**
   * The page label ranges each entry sets, by page name (organising-pages.md "Page labels"): a range starting there,
   * or `false` where the file's range starting there is taken away; a page whose entry says neither is not named.
   */
  pageLabels: (doc: Y.Doc): ReadonlyMap<PageName, PageLabelEntry> => {
    const labels = new Map<PageName, PageLabelEntry>();
    for (const [name, entry] of doc.getMap<unknown>('pages').entries()) {
      const page = PageName.parse(name);
      if (!page || !(entry instanceof Y.Map)) continue;
      const label = PageLabels.parseEntry(entry.get('label'));
      if (label !== undefined) labels.set(page, label);
    }
    return labels;
  },
  /** Whether any page stands at a rank of its own: the page order may differ from the stored file's. */
  pagesMoved: (doc: Y.Doc): boolean =>
    [...PdfLiveChanges.pagePlaces(doc).values()].some((place) => place.rank !== undefined),
  /** Whether any page stands deleted (organising-pages.md "Deleting, extracting and replacing"). */
  pagesDeleted: (doc: Y.Doc): boolean =>
    [...PdfLiveChanges.pagePlaces(doc).values()].some((place) => place.deleted === true),
  /** Every inserted page the file is shown and written with, each after the page it copies (organising-pages.md). */
  insertedPages: (doc: Y.Doc, stored: readonly PageName[]): InsertedPage[] =>
    PageOrder.inserted(stored, PdfLiveChanges.pagePlaces(doc)),
  /** The pages' names in order, from the stored file's in its own order. */
  pageOrder: (doc: Y.Doc, stored: readonly PageName[]): PageName[] =>
    PageOrder.names(stored, PdfLiveChanges.pagePlaces(doc)),

  /** Every root's shared type, in the layout's order. */
  roots: (doc: Y.Doc): readonly Y.Map<unknown>[] => PDF_ROOTS.map((root) => doc.getMap(root)),
  /**
   * What one person's undo watches (live-editing-and-storage.md "Undo"): every root but `stored`. Naming the stored
   * file is nobody's act, so taking a first change back leaves it named.
   */
  undoScope: (doc: Y.Doc): Y.Map<unknown>[] =>
    PdfLiveChanges.roots(doc).filter((_root, at) => PDF_ROOTS[at] !== 'stored'),

  /**
   * The fingerprint of what the changes show ("Replacing the stored file"): the SHA-256 of what every root holds,
   * its keys in order. Two states that show the same changes answer the same, whatever order their updates came in;
   * a replacement names the fingerprint of the changes its file holds, and the room compares it with its own.
   */
  fingerprint: (doc: Y.Doc): Promise<string> => {
    const held = Object.fromEntries(
      PdfLiveChanges.roots(doc).map((root, at): [PdfRoot, unknown] => [
        PDF_ROOTS[at]!,
        root.toJSON(),
      ]),
    );
    return blobKeyOf(new Uint8Array(new TextEncoder().encode(canonical(held))));
  },

  /**
   * Whether nothing was changed since the stored file: such a state is never baked (saving.md "An unchanged file").
   * A stored file that holds threads a bake wrote is never unchanged: a thread deleted since leaves nothing behind,
   * and only a bake takes it out of the file. Text boxes grouped by hand change no file.
   */
  isEmpty: (doc: Y.Doc): boolean =>
    PdfLiveChanges.stored(doc)?.holdsThreads !== true &&
    PDF_ROOTS.every((root) => root === 'stored' || root === 'boxes' || holdsNothing(doc, root)),
} as const;
