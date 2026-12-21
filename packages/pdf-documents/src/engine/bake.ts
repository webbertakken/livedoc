// Baking (docs/specs/035-pdf-documents/saving.md "Addition or rewrite"): the stored file with the live changes
// written in, in at most two stages. Where a change rewrites (a page turned), or the file cannot take an addition,
// the stored file is rewritten first; what Reviewing added is then appended as one incremental update. With
// writer.ts, the only files that drive the writer. Deterministic: every date, id and order comes from the changes,
// never the clock.
import {
  PdfArray,
  PdfDict,
  PdfName,
  PdfNumber,
  PdfRef,
  PdfString,
  type PDF,
  type PdfObject,
  type PDFPage,
} from '@libpdf/core';
import { PageTabOrders, type PageTabs } from '../field-tab-order';
import { calculationOrder, writeCalculationOrder } from './calculation-order';
import { widgetsInOrder } from './widget-order';
import { FieldBehaviour } from '../field-scripts';
import type { FieldValue } from '../field-value';
import type { Box, Mark } from '../mark';
import type { PageBoxHeld, PageBoxSet } from '../page-boxes';
import { MarkOrder } from '../mark-order';
import { PageName } from '../page-name';
import type { PageLabelEntry } from '../page-labels';
import { PageOrder, type PagePlace } from '../page-order';
import { PdfDate } from '../pdf-date';
import type { RemovedKind } from '../pdf-change';
import type { PdfThread } from '../threads';
import { annotate, type MarkFaceWriting, type MarkWriting } from './annotate';
import { holdList, listApart, nameOf } from './page-annotations';
import { writeThreads, type ThreadsWritten } from './write-threads';
import { writeLinks, type LinksWritten } from './write-links';
import { writePlaces, type PlacesWritten } from './write-places';
import { removePages, type PagesRemoved } from './remove-pages';
import { pageNamesOf } from './insert-pages';
import { pageLabelsFor, writePageLabels } from './page-labels-file';
import { writeDocumentProperties, type PropertiesWritten } from './document-properties-file';
import type { PropertiesSet } from '../document-properties';
import type { InitialViewSet } from '../initial-view';
import { writeInitialView, type InitialViewWritten } from './initial-view-file';
import { writeBookmarks, type BookmarksWritten } from './bookmarks-file';
import { writeHeaderFooters, type HeaderFootersWritten } from './header-footers-file';
import { writeEmbeddedFiles, type EmbeddedFilesWritten } from './embedded-files-file';
import { writeBuiltFields, type BuiltFieldsWritten } from './built-fields-file';
import { writeFileFieldChanges, type FileFieldsWritten } from './file-fields-file';
import type { BuiltField, BuiltFieldId } from '../built-field';
import {
  FileFieldChanges,
  type FileFieldChange,
  type FileFieldPlaceId,
} from '../file-field-change';
import type { EmbeddedFileEntry } from '../embedded-file-entry';
import type { EmbeddedFileId } from '../embedded-file';
import type { ShownWatermark } from '../watermark';
import type { ShownBackground } from '../background';
import type { ShownHeaderFooter } from '../header-footer';
import type { BookmarkEntry, BookmarkId } from '../bookmarks';
import type { PlaceEntry, PlaceId } from '../named-place';
import type { AddedLinkEdited } from '../live-changes';
import { embeddedFaces } from './embedded-faces';
import type { Typesetter } from './typesetter';
import { pictureFieldsOf, placePicture } from './picture-fields';
import { openWriter } from './writer';
import { writeRecognisedText, type RecognisedTextWritten } from './recognised-text-file';
import type { RecognisedPage } from '../recognised-page';

/** What a bake writes: the live changes as plain values. */
export type BakeChanges = {
  readonly marks: readonly Mark[];
  readonly fieldValues: readonly FieldValue[];
  readonly removed: ReadonlyMap<string, RemovedKind>;
  readonly turns: ReadonlyMap<PageName, 0 | 90 | 180 | 270>;
  /** The boxes set on each page (organising-pages.md "Rotating, cropping and resizing"); none where none is set. */
  readonly boxes?: ReadonlyMap<PageName, PageBoxSet>;
  /** Where each page stands (organising-pages.md "Together"); none where no page was moved. */
  readonly places?: ReadonlyMap<PageName, PagePlace>;
  /** The page label ranges set here, by page name (organising-pages.md "Page labels"); none where none is set. */
  readonly labels?: ReadonlyMap<PageName, PageLabelEntry>;
  /** The bookmarks changed or added (document-tools.md "Changing bookmarks"); none where none is. */
  readonly bookmarks?: ReadonlyMap<BookmarkId, BookmarkEntry>;
  /** The properties set (document-tools.md "Description"); none where none is set. */
  readonly properties?: PropertiesSet;
  /** The initial view's parts set (document-tools.md "Initial view"); none where none is set. */
  readonly initialView?: InitialViewSet;
  /**
   * The header and footer sets standing, kept in the file (document-tools.md "In the file"); none where none was added,
   * updated or taken out. Their words were drawn into the pages before.
   */
  readonly headerFooters?: readonly ShownHeaderFooter[];
  /** The watermarks standing, kept beside the sets (document-tools.md "A watermark in the file"), given with them. */
  readonly watermarks?: readonly ShownWatermark[];
  /** The backgrounds standing, kept with the sets (document-tools.md "A background in the file"). */
  readonly backgrounds?: readonly ShownBackground[];
  /** The embedded files added, renamed, described or deleted (document-tools.md "Changing embedded files"); an added
   *  one's bytes among `pictures`, by its key. */
  readonly embeddedFiles?: ReadonlyMap<EmbeddedFileId, EmbeddedFileEntry>;
  /** The fields built in Editing, in the order built (building-fields.md "In the file"); none where none was. */
  readonly builtFields?: ReadonlyMap<BuiltFieldId, BuiltField>;
  /** What was changed of the file's own fields, by place (building-fields.md "A field of the file"). */
  readonly fileFields?: ReadonlyMap<FileFieldPlaceId, FileFieldChange>;
  /** Each page's tab order set while fields are built (building-fields.md "Tab order and calculation order"). */
  readonly tabs?: ReadonlyMap<PageName, PageTabs>;
  /** The calculation order set while fields are built (building-fields.md "Tab order and calculation order"). */
  readonly calculationOrder?: readonly string[] | null;
  /** The inserted pages' names by their object numbers, written into the file before (organising-pages.md). */
  readonly names?: ReadonlyMap<number, PageName>;
  /** Each blob the changes name, by key: a custom stamp's picture, a picture field's, an embedded file's bytes. */
  readonly pictures?: ReadonlyMap<string, Uint8Array>;
  /** The links added in Editing (objects.md "In the file"); none where there are none. */
  readonly links?: readonly AddedLinkEdited[];
  /** The named places added and the file's renamed (objects.md "Named places"); none where there are none. */
  readonly namedPlaces?: ReadonlyMap<PlaceId, PlaceEntry>;
  /** The comment threads, each on its mark (comments.md "In the file"); none where there are none. */
  readonly threads?: readonly PdfThread[];
  /** Each page's recognised words, written as invisible text (scans.md "Writing it into the file"); none to leave them. */
  readonly recognised?: ReadonlyMap<PageName, RecognisedPage>;
  /** What the form's calculations came to over the values, by field (fields.md "Formats and calculations"). */
  readonly reckoned?: ReadonlyMap<string, string>;
  /** Each field's format, by full name: a value is drawn in it and held as typed. */
  readonly behaviours?: ReadonlyMap<string, FieldBehaviour>;
};

export type Written =
  | {
      readonly ok: true;
      readonly bytes: Uint8Array<ArrayBuffer>;
      readonly kind: 'addition' | 'rewrite';
      /** The stored file's pages in the order written, by name. */
      readonly order: readonly PageName[];
      readonly anchorsLost: number;
      readonly fieldsLost: number;
      /** Whether a value written would contradict the file's XFA data, which was removed (fields.md "XFA"). */
      readonly xfaRemoved: boolean;
      /** Characters no mark face has, set as the missing box (marks.md "Words in every script"). */
      readonly glyphsMissing: number;
      /** The threads written into the file, their replies, and those whose mark it lacks. */
      readonly threadsWritten: ThreadsWritten;
      /** The links added in Editing written into the file, and those whose page it lacks. */
      readonly linksWritten: LinksWritten;
      /** The named places written into the file, where they changed, and those left out. */
      readonly placesWritten: PlacesWritten;
      /** What left the file with the pages deleted (organising-pages.md "In the file"); null where none was. */
      readonly pagesRemoved: PagesRemoved | null;
      /** How many page label ranges were written anew; null where the file's own stand (organising-pages.md). */
      readonly labelsWritten: number | null;
      /** What writing the outline did (document-tools.md "Changing bookmarks"); null where none was changed. */
      readonly bookmarksWritten: BookmarksWritten | null;
      /** What writing the properties did (document-tools.md "Description"); null where none was set. */
      readonly propertiesWritten: PropertiesWritten | null;
      /** What writing the initial view did (document-tools.md "Initial view"); null where none was set. */
      readonly initialViewWritten: InitialViewWritten | null;
      /** What keeping the header and footer sets did (document-tools.md "In the file"); null where none changed. */
      readonly headerFootersWritten: HeaderFootersWritten | null;
      /** What writing the embedded files did (document-tools.md "An embedded file in the file"); null where none. */
      readonly embeddedFilesWritten: EmbeddedFilesWritten | null;
      /** What writing the built fields did (building-fields.md "In the file"); null where none was built. */
      readonly builtFieldsWritten: BuiltFieldsWritten | null;
      /** What writing the file's own fields changed did (building-fields.md "A field of the file"); null where none. */
      readonly fileFieldsWritten: FileFieldsWritten | null;
      /** How many fields the calculation order set written holds; null where none was set or the file has no form. */
      readonly calculationOrderWritten: number | null;
      /** What writing the recognised words did (scans.md "Writing it into the file"); null where none were given. */
      readonly recognisedWritten: RecognisedTextWritten | null;
    }
  | { readonly ok: false; readonly refusal: 'cannot-append' | 'unreadable' };

const startsWith = (bytes: Uint8Array, prefix: Uint8Array): boolean =>
  bytes.length >= prefix.length && prefix.every((byte, at) => bytes[at] === byte);

type Pages = ReadonlyMap<PageName, PDFPage>;

/** The bytes of a file identifier (ISO 32000-2, 14.4): sixteen. */
const FILE_ID_BYTES = 16;

/**
 * Gives a file with no identifier one (saving.md "A file with no identifier"): the first bytes of the stored file's
 * SHA-256, twice, where the writer would draw random ones and the bake would differ wherever it runs.
 */
async function identify(pdf: PDF, stored: Uint8Array<ArrayBuffer>): Promise<void> {
  const { trailer } = pdf.context.info;
  const ids = trailer.getArray('ID');
  if (ids && ids.length >= 2 && ids.toArray().every((id) => id instanceof PdfString)) return;
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', stored));
  const id = digest.slice(0, FILE_ID_BYTES);
  trailer.set('ID', PdfArray.of(new PdfString(id, 'hex'), new PdfString(id, 'hex')));
}

/** The writer's pages under the names the live changes use: the stored file's own, in the stored file's order. */
const pagesOf = (pdf: PDF, order: readonly PageName[]): Pages =>
  new Map(pdf.getPages().map((page, at) => [order[at]!, page]));

/**
 * Puts the writer's pages, named `names` in their order now, in `order` (organising-pages.md "In the file"); the pages
 * `order` leaves out stand after it, in their own order.
 */
function arrange(pdf: PDF, names: readonly PageName[], order: readonly PageName[]): void {
  const now = [...names];
  for (let to = 0; to < order.length; to += 1) {
    const from = now.indexOf(order[to]!, to);
    if (from === to) continue;
    pdf.movePage(from, to);
    now.splice(to, 0, ...now.splice(from, 1));
  }
}

/**
 * The changes that stand on the pages written (organising-pages.md "Deleting, extracting and replacing"): what was
 * made on a deleted page, a link to one, and a value of a field that left with one, leave with it, never counted lost.
 */
function standing(
  changes: BakeChanges,
  order: readonly PageName[],
  fieldsRemoved: readonly string[],
): BakeChanges {
  const shown = new Set(order);
  if (fieldsRemoved.length === 0 && [...(changes.places?.values() ?? [])].every((p) => !p.deleted))
    return changes;
  const marks = changes.marks.filter((mark) => shown.has(mark.page));
  const offPage = new Set(
    changes.marks.filter((mark) => !shown.has(mark.page)).map(({ id }) => id),
  );
  const gone = (field: string) =>
    fieldsRemoved.some((name) => field === name || field.startsWith(`${name}.`));
  return {
    ...changes,
    marks,
    fieldValues: changes.fieldValues.filter((value) => !gone(value.field)),
    ...(changes.reckoned
      ? { reckoned: new Map([...changes.reckoned].filter(([field]) => !gone(field))) }
      : {}),
    ...(changes.threads ? { threads: changes.threads.filter((t) => !offPage.has(t.mark)) } : {}),
    ...(changes.links
      ? {
          links: changes.links.filter(
            (link) => shown.has(link.page) && (!('page' in link.to) || shown.has(link.to.page)),
          ),
        }
      : {}),
    ...(changes.builtFields
      ? {
          builtFields: new Map(
            [...changes.builtFields].filter(([, field]) => shown.has(field.page)),
          ),
        }
      : {}),
    ...(changes.namedPlaces
      ? {
          namedPlaces: new Map(
            [...changes.namedPlaces].filter(
              ([, entry]) => entry.kind !== 'added' || shown.has(entry.page),
            ),
          ),
        }
      : {}),
  };
}

/** Turns each page named; answers how many the file does not hold. */
function turn(pages: Pages, turns: BakeChanges['turns']): number {
  let lost = 0;
  for (const [name, rotation] of turns) {
    const page = pages.get(name);
    if (page) page.setRotation(rotation);
    else lost += 1;
  }
  return lost;
}

// The key each box is written under (organising-pages.md "In the file").
const BOX_KEYS: Readonly<Record<PageBoxHeld, string>> = {
  media: 'MediaBox',
  crop: 'CropBox',
  trim: 'TrimBox',
  bleed: 'BleedBox',
  art: 'ArtBox',
};

/** Sets each page's boxes named, in place of the file's own, inherited or not; answers how many pages it lacks. */
function setBoxes(pages: Pages, boxes: NonNullable<BakeChanges['boxes']>): number {
  let lost = 0;
  for (const [name, set] of boxes) {
    const page = pages.get(name);
    if (!page) {
      lost += 1;
      continue;
    }
    for (const [kind, box] of Object.entries(set) as [PageBoxHeld, Box][])
      page.dict.set(BOX_KEYS[kind], new PdfArray(box.map((n) => PdfNumber.of(n))));
  }
  return lost;
}

/**
 * Appends each mark to its page as one annotation (marks.md "In the file"), each page's in their rank order ("Changing
 * a mark": Arrange); answers how many have no page.
 */
function addMarks(pdf: PDF, pages: Pages, marks: readonly Mark[], written: MarkWriting): number {
  let lost = 0;
  for (const mark of MarkOrder.drawn(marks)) {
    const page = pages.get(mark.page);
    if (!page) {
      lost += 1;
      continue;
    }
    holdList(pdf, page);
    const annotation = annotate(pdf, page, mark, written);
    annotation.set('NM', PdfString.fromString(mark.id));
    if (mark.subject) annotation.set('Subj', PdfString.fromString(mark.subject));
    annotation.set('M', PdfString.fromString(PdfDate.write(mark.modifiedAt)));
    annotation.set('CreationDate', PdfString.fromString(PdfDate.write(mark.createdAt)));
  }
  return lost;
}

/**
 * Writes each group of the marks as the standard's own (marks.md "In the file"): on its page, the head is the mark the
 * group is named for where the page holds it, else its first mark written; every other mark of it written here answers
 * the head, grouped. A group of one is none.
 */
function groupMarks(pdf: PDF, pages: Pages, marks: readonly Mark[]): void {
  const groups = new Map<string, Mark[]>();
  for (const mark of marks) {
    if (!mark.group || !pages.has(mark.page)) continue;
    const key = `${mark.page} ${mark.group}`;
    const list = groups.get(key);
    if (list) list.push(mark);
    else groups.set(key, [mark]);
  }
  for (const members of groups.values()) {
    const [first] = members;
    if (!first?.group || members.length < 2) continue;
    const annotations = new Map(
      pages
        .get(first.page)!
        .getAnnotations()
        .flatMap((annotation) => {
          const name = nameOf(pdf, annotation.ref ?? annotation.dict);
          return name ? [[name, annotation] as const] : [];
        }),
    );
    const head = annotations.get(first.group) ?? annotations.get(first.id);
    if (!head?.ref) continue;
    for (const mark of members) {
      const annotation = annotations.get(mark.id);
      if (!annotation || annotation === head) continue;
      annotation.dict.set('IRT', head.ref);
      annotation.dict.set('RT', PdfName.of('Group'));
    }
  }
}

/**
 * Removes the stored file's own marks and links that were deleted (objects.md "Links"), each named as the reader names
 * it; a link's removal takes nothing but a link.
 */
function removeMarks(pdf: PDF, pages: Pages, removed: BakeChanges['removed']): void {
  const kinds = [...removed.values()];
  if (!kinds.includes('mark') && !kinds.includes('link')) return;
  for (const page of pages.values()) {
    const deleted = (entry: PdfObject): boolean => {
      const kind = removed.get(nameOf(pdf, entry) ?? '');
      return kind === 'mark' || (kind === 'link' && isLink(pdf, entry));
    };
    // A page none of whose marks was deleted is left as it is, its list where the file wrote it.
    if ([...(listApart(pdf, page) ?? [])].some(deleted)) holdList(pdf, page);
    for (const annotation of page.getAnnotations())
      if (deleted(annotation.ref ?? annotation.dict)) page.removeAnnotation(annotation);
  }
}

/** Whether an entry of a page's list is a link. */
function isLink(pdf: PDF, entry: PdfObject): boolean {
  const annotation = entry instanceof PdfRef ? pdf.getObject(entry) : entry;
  return annotation instanceof PdfDict && annotation.getName('Subtype')?.value === 'Link';
}

/** A text field's value set with `act` while it takes one: a calculated field the file made read-only takes its result. */
function writable(
  field: {
    acroField(): {
      get(key: string): unknown;
      set(key: string, value: PdfObject): void;
      delete(key: string): boolean;
    };
    flags: number;
  },
  act: () => void,
): void {
  const dict = field.acroField();
  const own = dict.get('Ff');
  dict.set('Ff', PdfNumber.of(field.flags & ~READ_ONLY));
  try {
    act();
  } finally {
    if (own === undefined) dict.delete('Ff');
    else dict.set('Ff', own as PdfObject);
  }
}

/**
 * Removes the AcroForm's XFA data (fields.md "XFA"); false where it holds none. The AcroForm and the catalogue that
 * may hold it are marked changed, so the addition carries the AcroForm without it.
 */
function removeXfa(pdf: PDF): boolean {
  const acroForm = pdf.getForm()?.acroForm().getDict();
  if (!acroForm?.has('XFA')) return false;
  acroForm.delete('XFA');
  acroForm.dirty = true;
  pdf.getCatalog().dirty = true;
  return true;
}

/** The field flag that makes a field read-only. */
const READ_ONLY = 1;

/**
 * Writes one value into its field with its appearance (fields.md "In the file"); false where the file's field does
 * not take it: there is no such field, it is read-only, a button or a signature field, or the value is none of its
 * options. A text field's appearance shows the value in its format, and the field holds the value as typed
 * ("Formats and calculations"); a value `reckoned` by a calculation is written into a read-only field too.
 */
/**
 * A dropdown's or a list's value as the file stores it (fields.md "Filling"): LiveDoc holds an option by its shown
 * name, the file by its stored value; a value that is no option's shown name is kept as it is.
 */
function storedOf(
  options: readonly { readonly value: string; readonly display: string }[],
  value: string,
): string {
  if (options.some((option) => option.value === value)) return value;
  return options.find((option) => option.display === value)?.value ?? value;
}

function fillField(
  pdf: PDF,
  { field, value }: Pick<FieldValue, 'field' | 'value'>,
  behaviour: FieldBehaviour = FieldBehaviour.none(),
  reckoned = false,
): boolean {
  const form = pdf.getForm();
  const found = form?.getField(field);
  if (!form || !found || (found.isReadOnly() && !reckoned)) return false;
  try {
    if (typeof value !== 'string') {
      const list = form.getListBox(field);
      list?.setValue(value.map((one) => storedOf(list.getOptions(), one)));
      return list !== undefined;
    }
    const tick = form.getCheckbox(field);
    if (tick) {
      if (value === 'Off') tick.uncheck();
      else tick.check();
      return true;
    }
    const text = form.getTextField(field);
    if (text) {
      const shown = value === '' ? value : FieldBehaviour.shown(behaviour, value);
      const set = () => text.setValue(shown);
      if (text.isReadOnly()) writable(text, set);
      else set();
      if (shown !== value) text.acroField().set('V', PdfString.fromString(value));
      return true;
    }
    const dropdown = form.getDropdown(field);
    if (dropdown) {
      dropdown.setValue(storedOf(dropdown.getOptions(), value));
      return true;
    }
    const radio = form.getRadioGroup(field);
    radio?.setValue(value);
    return radio !== undefined;
  } catch {
    // The writer refuses a value that is none of the field's options.
    return false;
  }
}

/**
 * The stored file with the changes written in. The stored bytes are never touched: the writer works on a copy, is
 * asked first whether it can append, and an addition is checked to hold what it was appended to as a prefix.
 */
export async function bakeChanges(
  stored: Uint8Array<ArrayBuffer>,
  changes: BakeChanges,
  // The password the file was opened with: a protected file is written only where its password is.
  password: string | null = null,
  // The mark faces loaded for the marks whose words need them; none where Helvetica writes every mark.
  typesetter: Typesetter | null = null,
): Promise<Written> {
  const first = await openWriter(stored, password);
  if (!first) return { ok: false, refusal: 'unreadable' };
  await identify(first, stored);
  const own = pageNamesOf(first, changes.names ?? new Map());
  const held = new Set(own);
  // The stored file's own pages stand at their own ranks; an inserted page, written at the end, at its entry's.
  const storedOwn = own.filter((name) => PageName.objectNumber(name) !== null);
  const order = changes.places
    ? PageOrder.names(storedOwn, changes.places).filter((name) => held.has(name))
    : own;
  const moved = order.some((name, at) => name !== own[at]);
  const deleting = order.length < own.length;
  // Read before any page moves: the file's ranges are by place.
  const labelsWritten = pageLabelsFor(first, own, order, changes.labels ?? new Map());
  // A silent fall back to a rewrite is a defect: the writer says whether it can append before anything is written.
  const rewrites =
    changes.headerFooters !== undefined ||
    changes.turns.size > 0 ||
    (changes.boxes?.size ?? 0) > 0 ||
    moved ||
    deleting ||
    first.canSaveIncrementally() !== null;
  let base = stored;
  let pdf = first;
  let anchorsLost = 0;
  let pagesRemoved: PagesRemoved | null = null;
  // document-tools.md "Changing bookmarks": written where the stored file's objects still bear their numbers, which a
  // rewrite renumbers; before the pages go, so a bookmark to one removed goes nowhere as the file's own do.
  let bookmarksWritten: BookmarksWritten | null = null;
  // document-tools.md "In the file": the pages' artifacts named and the sets kept, written whole with the pages.
  const headerFootersWritten = changes.headerFooters
    ? writeHeaderFooters(first, changes.headerFooters, changes.watermarks, changes.backgrounds)
    : null;
  // building-fields.md "A field of the file": written where the stored file's objects still bear their numbers.
  const fileFieldsRemoved = new Set(
    [...changes.removed].flatMap(([id, kind]) =>
      kind === 'field' && FileFieldChanges.isId(id) ? [id] : [],
    ),
  );
  const fileFieldsWritten = writeFileFieldChanges(
    first,
    changes.fileFields ?? new Map(),
    fileFieldsRemoved,
  );
  if (rewrites) {
    anchorsLost += turn(pagesOf(first, own), changes.turns);
    if (changes.boxes) anchorsLost += setBoxes(pagesOf(first, own), changes.boxes);
    if (changes.bookmarks)
      bookmarksWritten = writeBookmarks(first, changes.bookmarks, pagesOf(first, own));
    if (moved || deleting) arrange(first, own, order);
    if (deleting) pagesRemoved = removePages(first, own.map((_, at) => at).slice(order.length));
    // The writer hands back the bytes it read where it sees nothing changed: the catalogue is marked changed, its
    // content as it was, so a file that cannot take an addition is written anew whatever the changes are.
    first.getCatalog().dirty = true;
    base = (await first.save()) as Uint8Array<ArrayBuffer>;
    const rewritten = await openWriter(base, password);
    if (!rewritten || rewritten.canSaveIncrementally() !== null)
      return { ok: false, refusal: 'cannot-append' };
    pdf = rewritten;
  }
  const pages = pagesOf(pdf, order);
  // A field that left with its pages, or with every place of it deleted, takes no value.
  const onPages = standing(changes, order, [
    ...(pagesRemoved?.fields ?? []),
    ...(fileFieldsWritten?.gone ?? []),
  ]);
  const faces = typesetter ? embeddedFaces(pdf, typesetter) : null;
  const writing: MarkFaceWriting | null =
    typesetter && faces
      ? {
          faces,
          setter: {
            shape: typesetter.shape,
            advance: (face, glyph) => typesetter.face(face).advances[glyph] ?? 0,
            levels: typesetter.levels,
            split: typesetter.split,
          },
        }
      : null;
  // The file's own removed first: a mark of the file changed here is written under its own id, in its place.
  removeMarks(pdf, pages, onPages.removed);
  anchorsLost += addMarks(pdf, pages, onPages.marks, {
    writing,
    pictures: onPages.pictures ?? new Map(),
  });
  groupMarks(pdf, pages, onPages.marks);
  const threadsWritten = writeThreads(pdf, pages, onPages.threads ?? [], onPages.marks);
  const { nameOf, ...placesWritten } = writePlaces(
    pdf,
    pages,
    onPages.namedPlaces ?? new Map(),
    onPages.removed,
  );
  const linksWritten = writeLinks(pdf, pages, onPages.links ?? [], nameOf);
  // scans.md "Writing it into the file": appended to each page standing, its own content kept as it was.
  const recognisedWritten =
    changes.recognised && changes.recognised.size > 0
      ? writeRecognisedText(pdf, pages, changes.recognised)
      : null;
  const glyphsMissing = faces?.finish().missing ?? 0;
  // building-fields.md "In the file": the fields built made before any value is filled, so theirs are filled too.
  const ownCalculationOrder = changes.calculationOrder ? calculationOrder(pdf) : null;
  const builtFieldsWritten = onPages.builtFields
    ? writeBuiltFields(pdf, pages, onPages.builtFields)
    : null;
  // building-fields.md "Tab order and calculation order": each page's tab order set, as its `Tabs`.
  for (const [name, set] of changes.tabs ?? []) {
    const page = pages.get(name);
    if (!page) continue;
    if (typeof set === 'string') page.dict.set('Tabs', PdfName.of(PageTabOrders.tabs(set)));
    else {
      widgetsInOrder(pdf, page.dict, set.hand);
      page.dict.delete('Tabs');
    }
  }
  // building-fields.md "Tab order and calculation order": the order set, as the form's CO.
  const calculationOrderWritten = changes.calculationOrder
    ? writeCalculationOrder(pdf, changes.calculationOrder, ownCalculationOrder)
    : null;
  const behaviourOf = (name: string) => onPages.behaviours?.get(name);
  // fields.md "In the file": a picture field's value is written as its face; a picture given any other field is not.
  const pictureFields = pictureFieldsOf(pdf);
  // fields.md "XFA": the XFA data holds the fields' own values; a value written other than a field's own, or a picture
  // placed, contradicts it.
  const valueOf = (name: string) => JSON.stringify(pdf.getForm()?.getField(name)?.getValue());
  let contradicts = false;
  const written = (name: string, write: () => boolean): boolean => {
    const was = valueOf(name);
    const wrote = write();
    contradicts ||= wrote && valueOf(name) !== was;
    return wrote;
  };
  const fieldsLost = onPages.fieldValues.filter((value) => {
    if (!pictureFields.has(value.field))
      return (
        value.picture !== undefined ||
        !written(value.field, () => fillField(pdf, value, behaviourOf(value.field)))
      );
    const placed = placePicture(
      pdf,
      value.field,
      value.picture ?? null,
      value.picture ? (onPages.pictures?.get(value.picture.key) ?? null) : null,
    );
    contradicts ||= placed;
    return !placed;
  }).length;
  for (const [field, value] of onPages.reckoned ?? [])
    written(field, () => fillField(pdf, { field, value }, behaviourOf(field), true));
  const xfaRemoved = contradicts && removeXfa(pdf);
  if (labelsWritten) writePageLabels(pdf, labelsWritten);
  if (!rewrites && changes.bookmarks)
    bookmarksWritten = writeBookmarks(pdf, changes.bookmarks, pages);
  const propertiesWritten = changes.properties
    ? writeDocumentProperties(pdf, changes.properties)
    : null;
  const initialViewWritten = changes.initialView
    ? writeInitialView(pdf, changes.initialView, pages)
    : null;
  const embeddedFilesWritten = changes.embeddedFiles
    ? writeEmbeddedFiles(pdf, changes.embeddedFiles, changes.pictures ?? new Map())
    : null;
  const bytes = (await pdf.save({ incremental: true })) as Uint8Array<ArrayBuffer>;
  if (!startsWith(bytes, base)) return { ok: false, refusal: 'cannot-append' };
  return {
    ok: true,
    bytes,
    kind: rewrites ? 'rewrite' : 'addition',
    order,
    anchorsLost,
    fieldsLost,
    xfaRemoved,
    glyphsMissing,
    threadsWritten,
    linksWritten,
    placesWritten,
    pagesRemoved,
    labelsWritten: labelsWritten?.length ?? null,
    bookmarksWritten,
    propertiesWritten,
    initialViewWritten,
    headerFootersWritten,
    embeddedFilesWritten,
    builtFieldsWritten,
    fileFieldsWritten,
    calculationOrderWritten,
    recognisedWritten,
  };
}
