// The live state of a text document (docs/specs/034-text-documents/live-editing-and-storage.md "The live model"): a
// Yjs document whose root XML fragment `body` holds the first document tab's body as ProseMirror nodes (y-prosemirror's
// layout: a `paragraph` element holding text). The room, the editor, the api and agents read and write it here.
import * as Y from 'yjs';
import { withoutDeletedContent, type DeleteSet } from '@livedoc/live-updates';
import { convertLive } from './live/live-convert';
import type { ConversionLoss } from './convert';
import { conversionRecordOf, type ImportRecord, type TextDocumentReport } from './report-record';
import { appendLiveConversion, readLiveReport, writeLiveImportRecord } from './live/live-report';
import type { Body, Paragraph } from './body';
import type { Style, StyleDefaults } from './model/styles';
import type { TextDocument, TextDocumentFormat } from './model/text-document';
import {
  liveMediaOf,
  readLiveDefaults,
  readLiveDocument,
  readLiveSection,
  readLiveStyles,
} from './live/live-read';
import { everWritten } from './live/live-content';
import { BODY_FRAGMENT, tabFragment } from './live/live-root';
import { liveTabFragments, liveTabIds } from './live/live-tabs';
import { storyFragment, type LiveHeaders } from './live/live-stories';
import { DOCUMENT_MAP, LISTS_MAP, MEDIA_MAP, STYLES_MAP } from './live/live-names';
import type { PictureMedia } from './model/pictures';
import type { Section } from './model/sections';
import type { Watermark } from './model/watermark';
import { Summary } from './model/summary';
import type { ListDefinition } from './model/lists';
import { paragraphElementsOf } from './live/live-tables';
import {
  liveDrawingNames,
  liveDrawingPlace,
  liveGalleryImages,
  liveGalleryImagesWritten,
} from './live/live-media';
import {
  addLiveStyle,
  setLiveList,
  setLiveFirstHeaders,
  setLiveSection,
  setLiveTabInterval,
  setLiveStyles,
  writeLiveDocument,
  writeLiveMedia,
} from './live/live-write';

export { BODY_FRAGMENT };

/** The client id the seed is written by, so the seed is the same bytes everywhere and merges with itself. */
export const TEXT_DOCUMENT_SEED_CLIENT = 0;

// The seed: one empty paragraph, written by client 0 (docs/specs/034-text-documents/live-editing-and-storage.md
// "Storage"). Pinned as bytes, never recomputed, so a Yjs upgrade cannot change what every stored state starts from.
// Every state is read as the seed merged with what is stored, so no surface ever invents a first paragraph.
const SEED = Uint8Array.of(
  1,
  1,
  0,
  0,
  7,
  1,
  4,
  98,
  111,
  100,
  121,
  3,
  9,
  112,
  97,
  114,
  97,
  103,
  114,
  97,
  112,
  104,
  0,
);

const PARAGRAPH = 'paragraph';

// Every paragraph in reading order, those in tables' cells included (tables.md "In the editor").
const paragraphsOf = (fragment: Y.XmlFragment): Body =>
  paragraphElementsOf(fragment).map((node) => ({ text: textOf(node) }));

function textOf(element: Y.XmlElement): string {
  return element
    .toArray()
    .map((child) =>
      child instanceof Y.XmlText
        ? (child.toDelta() as { insert: unknown }[])
            .map((d) => (typeof d.insert === 'string' ? d.insert : ''))
            .join('')
        : '',
    )
    .join('');
}

function paragraphNode(paragraph: Paragraph): Y.XmlElement {
  const element = new Y.XmlElement(PARAGRAPH);
  if (paragraph.text.length > 0) element.insert(0, [new Y.XmlText(paragraph.text)]);
  return element;
}

const metadataOf = (doc: Y.Doc): TextDocument['metadata'] =>
  (doc.getMap<unknown>(DOCUMENT_MAP).get('metadata') as TextDocument['metadata'] | undefined) ?? {};

export const TextDocumentState = {
  /** The seed's bytes (a copy). */
  seed: (): Uint8Array => SEED.slice(),
  /**
   * A live document holding the seed and the given updates. Garbage collection is off: versions are snapshots that
   * need deleted items kept (live-editing-and-storage.md "Copies, snapshots and versions").
   */
  load: (updates: readonly Uint8Array[] = []): Y.Doc => {
    const doc = new Y.Doc({ gc: false });
    Y.applyUpdate(doc, SEED);
    for (const update of updates) Y.applyUpdate(doc, update);
    return doc;
  },
  /**
   * The updates as one update holding none of the deleted content, built without a document (live-editing-and-storage.md
   * "What the room loads"). `drop`: the deletions whose content goes (default: all of them).
   */
  standing: (updates: readonly Uint8Array[], drop?: DeleteSet): Uint8Array =>
    withoutDeletedContent(Y.mergeUpdates([...updates]), drop),
  /** `load` for the room and the api, which draw no versions: their memory follows what the document holds. */
  loadStanding: (updates: readonly Uint8Array[], drop?: DeleteSet): Y.Doc =>
    TextDocumentState.load([TextDocumentState.standing(updates, drop)]),
  /** The seed and the updates as one update, without a live document. */
  merge: (updates: readonly Uint8Array[]): Uint8Array => Y.mergeUpdates([SEED, ...updates]),
  /** Whether the bytes decode as a Yjs update; a frame that does not is refused before anything stores it. */
  decodes: (update: Uint8Array): boolean => {
    try {
      Y.decodeUpdate(update);
      return true;
    } catch {
      return false;
    }
  },
  /** The characters an update inserts (text only; what it deletes is not counted), read without a document. */
  insertedCharacters: (update: Uint8Array): number =>
    Y.decodeUpdate(update).structs.reduce(
      (n, struct) =>
        struct instanceof Y.Item && struct.content instanceof Y.ContentString
          ? n + struct.content.str.length
          : n,
      0,
    ),
  /** Whether anything was ever written in the updates' state, taken out since or not, read without a document. */
  everWritten: (updates: readonly Uint8Array[]): boolean => everWritten(updates),
  /** The state vector of an update: what it holds, client by client (live-editing-and-storage.md "Reconnecting"). */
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
  /** What `update` holds beyond `stateVector`: a catch-up's answer, small when the reader is nearly current. */
  since: (update: Uint8Array, stateVector: Uint8Array): Uint8Array =>
    Y.diffUpdate(update, stateVector),
  body: (doc: Y.Doc): Y.XmlFragment => doc.getXmlFragment(BODY_FRAGMENT),
  /** Every document tab's paragraphs as plain values, tab by tab in the outline's order. */
  paragraphs: (doc: Y.Doc): Body => liveTabFragments(doc).flatMap(paragraphsOf),
  /** The document tab's body (live-editing-and-storage.md "The layout"). */
  tabBody: (doc: Y.Doc, tab: string): Y.XmlFragment => tabFragment(doc, tab),
  /** The document tabs' ids in the outline's order. */
  tabIds: (doc: Y.Doc): string[] => liveTabIds(doc),
  /** A header's or footer's paragraphs as plain values (page-layout.md "Headers and footers"). */
  storyParagraphs: (doc: Y.Doc, id: string): Body => paragraphsOf(storyFragment(doc, id)),
  /** Replace the whole body with these paragraphs, as one transaction; an empty body keeps one empty paragraph. */
  replaceBody: (doc: Y.Doc, body: Body): void => {
    const fragment = TextDocumentState.body(doc);
    const paragraphs = body.length > 0 ? body : [{ text: '' }];
    doc.transact(() => {
      fragment.delete(0, fragment.length);
      fragment.insert(0, paragraphs.map(paragraphNode));
    });
  },
  /** The whole state as one update. */
  encode: (doc: Y.Doc): Uint8Array => Y.encodeStateAsUpdate(doc),
  /** The live state as the model, in the tab's format (live-editing-and-storage.md "The layout"). */
  document: (doc: Y.Doc, format: TextDocumentFormat): TextDocument => readLiveDocument(doc, format),
  /**
   * Converts the state to the other format in one transaction under `origin` (standard-mapping.md "Conversion"),
   * the losses recorded in the import report in the same transaction (files-and-print.md "Import report").
   */
  convert: (
    doc: Y.Doc,
    from: TextDocumentFormat,
    to: TextDocumentFormat,
    origin?: unknown,
  ): ConversionLoss[] => {
    let losses: ConversionLoss[] = [];
    doc.transact(() => {
      losses = convertLive(doc, from, to, origin);
      const record = conversionRecordOf(from, to, losses);
      if (record) appendLiveConversion(doc, record);
    }, origin);
    return losses;
  },
  /** The import report the state holds (files-and-print.md "Import report"). */
  report: (doc: Y.Doc): TextDocumentReport => readLiveReport(doc),
  /** The live state's styles alone, cheap to read again as the writing changes (links-and-navigation.md). */
  styles: (doc: Y.Doc, format: TextDocumentFormat): readonly Style[] => readLiveStyles(doc, format),
  /** The live state's style defaults alone, under every style (text-and-paragraphs.md "Text formatting"). */
  defaults: (doc: Y.Doc, format: TextDocumentFormat): StyleDefaults =>
    readLiveDefaults(doc, format),
  /** Adds a style the live state lacks, after its others (text-and-paragraphs.md "Paragraph styles"). */
  addStyle: (doc: Y.Doc, style: Style): void => addLiveStyle(doc, style),
  /** Sets styles by id as one transaction with `origin`, the format's set written first while it stands. */
  setStyles: (
    doc: Y.Doc,
    format: TextDocumentFormat,
    styles: readonly Style[],
    origin?: unknown,
  ): void => setLiveStyles(doc, format, styles, origin),
  /** The first section's setup, or a new document's (page-layout.md "Page setup"). */
  section: (doc: Y.Doc, format: TextDocumentFormat): Section => readLiveSection(doc, format),
  /** Sets the first section, as one transaction with `origin`. */
  setSection: (doc: Y.Doc, section: Section, origin?: unknown): void =>
    setLiveSection(doc, section, origin),
  /** Sets the first section's own headers and footers by story id, as one transaction with `origin`. */
  setFirstHeaders: (
    doc: Y.Doc,
    format: TextDocumentFormat,
    headers: LiveHeaders | undefined,
    origin?: unknown,
  ): void => setLiveFirstHeaders(doc, format, headers, origin),
  /**
   * Sets the document's interval between its default tab stops in points, in its paragraph defaults, as one
   * transaction with `origin` (text-and-paragraphs.md "Tab stops").
   */
  setTabInterval: (
    doc: Y.Doc,
    format: TextDocumentFormat,
    interval: number,
    origin?: unknown,
  ): void => setLiveTabInterval(doc, format, interval, origin),
  /** Whether the document is pageless (page-layout.md "Pageless"). */
  pageless: (doc: Y.Doc): boolean => doc.getMap<unknown>(DOCUMENT_MAP).get('pageless') === true,
  /** Turns pageless on or off, as one transaction with `origin`. */
  setPageless: (doc: Y.Doc, on: boolean, origin?: unknown): void => {
    const meta = doc.getMap<unknown>(DOCUMENT_MAP);
    doc.transact(() => (on ? meta.set('pageless', true) : meta.delete('pageless')), origin);
  },
  /** The document's watermark (page-layout.md "Watermark"); none where it has none. */
  watermark: (doc: Y.Doc): Watermark | undefined =>
    doc.getMap<unknown>(DOCUMENT_MAP).get('watermark') as Watermark | undefined,
  /** Sets the watermark, or takes it away, as one transaction with `origin`. */
  setWatermark: (doc: Y.Doc, watermark: Watermark | undefined, origin?: unknown): void => {
    const meta = doc.getMap<unknown>(DOCUMENT_MAP);
    doc.transact(() => {
      if (watermark) meta.set('watermark', JSON.parse(JSON.stringify(watermark)) as Watermark);
      else meta.delete('watermark');
    }, origin);
  },
  /** The text document's summary, its metadata's description (links-and-navigation.md "The summary"); '' for none. */
  summary: (doc: Y.Doc): string => metadataOf(doc).description ?? '',
  /**
   * Writes the summary as held (removed when empty) in one transaction with `origin`, none of the writing's undo by
   * default; false when it is unchanged.
   */
  setSummary: (doc: Y.Doc, text: string, origin?: unknown): boolean => {
    const held = Summary.held(text);
    const metadata = metadataOf(doc);
    if (held === (metadata.description ?? '')) return false;
    const { description: _, ...rest } = metadata;
    const next = held ? { ...rest, description: held } : rest;
    doc.transact(() => doc.getMap<unknown>(DOCUMENT_MAP).set('metadata', next), origin);
    return true;
  },
  /** The document's language (tools.md "Language"): a BCP 47 tag, or null for none (the browser's then). */
  language: (doc: Y.Doc): string | null => metadataOf(doc).language?.trim() || null,
  /** Writes the language, removed for none, in one transaction with `origin`; false when it is unchanged. */
  setLanguage: (doc: Y.Doc, tag: string | null, origin?: unknown): boolean => {
    const held = tag?.trim() || null;
    const metadata = metadataOf(doc);
    if (held === (metadata.language?.trim() || null)) return false;
    const { language: _, ...rest } = metadata;
    const next = held ? { ...rest, language: held } : rest;
    doc.transact(() => doc.getMap<unknown>(DOCUMENT_MAP).set('metadata', next), origin);
    return true;
  },
  /** The live state's document map (metadata, defaults, the first section), which the editor's undo also tracks. */
  metaType: (doc: Y.Doc): Y.Map<unknown> => doc.getMap<unknown>(DOCUMENT_MAP),
  /** The live state's list definitions by id (lists.md). */
  lists: (doc: Y.Doc): Record<string, ListDefinition> =>
    Object.fromEntries(doc.getMap<unknown>(LISTS_MAP).entries()) as Record<string, ListDefinition>,
  /** Sets a list's definition, as one transaction with `origin` (lists.md "Making a list"). */
  setList: (doc: Y.Doc, id: string, list: ListDefinition, origin?: unknown): void =>
    setLiveList(doc, id, list, origin),
  /** The live state's media map, to observe as media arrives (objects.md "In the editor"). */
  mediaType: (doc: Y.Doc): Y.Map<unknown> => doc.getMap<unknown>(MEDIA_MAP),
  /** A picture's media by its key, as the state holds it (objects.md "In the editor"). */
  media: (doc: Y.Doc, key: string): PictureMedia | undefined => liveMediaOf(doc, key),
  /** Media a paste brought, each written once by its key; a key the state holds keeps its own bytes. */
  addMedia: (doc: Y.Doc, media: Readonly<Record<string, PictureMedia>>): void =>
    doc.transact(() => writeLiveMedia(doc.getMap<unknown>(MEDIA_MAP), Object.entries(media))),
  /** The ids of the gallery images its pictures hold: the tab's references (objects.md "Where the bytes live"). */
  galleryImages: (doc: Y.Doc): string[] => liveGalleryImages(doc),
  /** The gallery images the media an update writes name, read from the update alone (images.md). */
  galleryImagesWritten: (update: Uint8Array): string[] => liveGalleryImagesWritten(update),
  /** How many pictures name each drawing tab, by its id (objects.md "One drawing, one picture"). */
  drawingNames: (doc: Y.Doc): ReadonlyMap<string, number> => liveDrawingNames(doc),
  /** The document tab whose body holds the drawing tab's picture (objects.md "The document around it"), or null. */
  drawingPlace: (doc: Y.Doc, drawingTabId: string): string | null =>
    liveDrawingPlace(doc, drawingTabId),
  /** The live state's lists map, which the editor's undo also tracks. */
  listsType: (doc: Y.Doc): Y.Map<unknown> => doc.getMap<unknown>(LISTS_MAP),
  /** The live state's styles map, which the editor's undo also tracks (live-editing-and-storage.md "Undo"). */
  stylesType: (doc: Y.Doc): Y.Map<unknown> => doc.getMap<unknown>(STYLES_MAP),
  /** A state holding exactly this model, as one update to store beside the seed. */
  fromDocument: (document: TextDocument, imported: ImportRecord | null = null): Uint8Array => {
    const doc = TextDocumentState.load();
    writeLiveDocument(doc, document);
    if (imported) writeLiveImportRecord(doc, imported);
    return Y.encodeStateAsUpdate(doc);
  },
  /** A state holding exactly these paragraphs, as one update to store beside the seed. */
  fromBody: (body: Body): Uint8Array => {
    const doc = TextDocumentState.load();
    TextDocumentState.replaceBody(doc, body);
    return Y.encodeStateAsUpdate(doc);
  },
} as const;
