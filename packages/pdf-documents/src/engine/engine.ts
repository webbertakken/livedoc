// The engine over a started reader (docs/specs/035-pdf-documents/security.md "The boundary"): one reader and one
// writer behind the one interface. It holds one open stored file.
import type { PDF } from '@libpdf/core';
import type {
  BakeOptions,
  BakeResult,
  PageInfo,
  PagesStanding,
  PagesToWrite,
  PdfEngine,
  PdfEngineLog,
  PdfOpened,
} from '../engine-contract';
import { BuiltFields, type BuiltField, type BuiltFieldId } from '../built-field';
import type { PageField } from '../file-field';
import type { LinkTarget } from '../link-target';
import type { PageName } from '../page-name';
import { PageContent } from '../page-content';
import type { InsertedPage } from '../page-order';
import { COMMENTS_LEFT } from '../comments-taken';
import { FileSignature, type SignatureCheck } from '../file-signature';
import { FieldTabOrder, PageTabOrders, type PageTabs } from '../field-tab-order';
import { FileFieldChanges, type FileFieldPlaceId } from '../file-field-change';
import type { FileFieldProperties } from '../file-field-options';
import { storedObjectCount } from './stored-objects';
import { PDF_MAX_SIGNATURES_CHECKED } from '../limits';
import type { FileThread } from '../file-threads';
import type { FieldValue } from '../field-value';
import type { AddedObjectEdit, ObjectEdit } from '../page-objects';
import { StampPictureBytes } from '../custom-stamp';
import { bakeChanges } from './bake';
import { bakeLiveChanges } from './bake-live-changes';
import { textRewriteBy } from './text-rewrite';
import { appendPdf } from './append-pdf';
import { drawnPixels } from './draw-page';
import { exportComments } from './comments-export';
import { importComments, type ImportPage } from './comments-import';
import { calculationOrder } from './calculation-order';
import { FieldCalculationOrder, type CalculationOrderAsked } from '../field-calculation-order';
import { tabsOf } from './tab-orders';
import { cutPages } from './cut-pages';
import { keepPages } from './keep-pages';
import { withoutComments } from './without-comments';
import { combinePdfs } from './combine-pdfs';
import { PageScan } from '../page-scan';
import { pdfFileFacts, pdfFilePlain } from './pdf-file-facts';
import { flatten } from './flatten';
import { scalePages } from './scale-pages';
import { reduceSize } from './reduce-size';
import { protectFile, readProtection } from './protect-file';
import { mergeLayersAsShown } from './merge-layers';
import { findHidden, removeHidden } from './remove-hidden';
import { applyRedactions } from './apply-redactions';
import { HiddenInformation } from '../hidden-information';
import { compareTexts } from '../compare-texts';
import { compareWholeTexts } from '../compare-whole';
import { pictureDigest, type ComparedPicture } from '../compare-objects';
import type { PagePicture } from '../page-pictures';

/** A picture as Compare weighs it: its box, and a digest of its bytes, or its size where they were not handed over. */
const comparedPicture = ({ box, width, height, picture }: PagePicture): ComparedPicture => ({
  box: [box.left, box.bottom, box.right, box.top],
  digest: !picture
    ? `${width}x${height}`
    : picture.type === 'rgba'
      ? pictureDigest(picture.pixels, picture.width, picture.height)
      : pictureDigest(picture.bytes, width, height),
});
import { picturesToRewrite, targetsOf, type JpegEncode } from './reduce-pictures';
import { readThreads } from './read-threads';
import { PdfReader, type Pdfium } from './reader';
import { ShownTextEdits } from './shown-text-edits';
import type { FieldsShown } from './show-fields';
import { signerCertificateBytes, signerOf } from './signer';
import { checkSignatures } from './check-signature';
import { DOCUMENT_TIME_STAMP, timeStampOf } from './time-stamp-check';
import type { MarkFaceSource } from './typesetter';
import { drawingCopy } from './drawing-copy';
import { engineLines } from './engine-lines';
import type { ReadingHeld } from './reading-engine';
import { pictureFieldsOf } from './picture-fields';
import { textLimitsOf } from './text-limits';
import { readFileFieldProperties } from './file-field-properties';
import { layersOf, openWriter, unprotecting } from './writer';
import { readBackgrounds, readHeaderFooters, readWatermarks } from './header-footers-file';
import { ShownHeaderFooters } from './shown-header-footers';
import { readPageLabels } from './page-labels-file';
import { readDocumentProperties, readXmpTree } from './document-properties-file';
import { claimsOf, withoutClaims } from './conformance-claims';
import { readInitialView } from './initial-view-file';
import { heldBookmarks, withBookmarkIds } from './bookmarks-file';
import { readFonts, readSecurity } from './properties-tabs-file';
import { readSize } from './size-file';
import { sheetOf } from './page-box-file';
import { withPagesWritten } from './pages-written';
import { namedByDss } from './dss-names';
import { artifactsFound, readPageArtifacts, type PageArtifacts } from './artifacts-file';
import { fileReading } from './later-changes-read';
import { signatureLocks, withLocks, type SignatureLock } from './signature-locks';
import { signatureCoverage, signedContent } from './signature-coverage';
import { fieldOfRange, signedFields } from './signed-fields';
import { LaterChanges } from '../later-changes';
import { laterObjectsOf } from './later-objects-read';

/**
 * The engine over a started reader; `write` is the writer, the engine's own unless a test hands another, and `log`
 * takes what the engine decides: fingerprints of its own words, never a file's. `faces` answers the mark faces' files
 * (marks.md "Loading"); with none, a bake whose marks need a face is refused. `held`: the reader that has read the
 * file so far, taken over with the file open in it (reading-engine.ts).
 */
export function pdfEngineOver(
  pdfium: Pdfium,
  write: typeof bakeChanges = bakeChanges,
  log: PdfEngineLog = () => {},
  faces: MarkFaceSource | null = null,
  jpeg: JpegEncode | null = null,
  held: ReadingHeld | null = null,
): PdfEngine {
  const reader = held?.reader ?? new PdfReader(pdfium);
  const lines = engineLines(log);
  /** An answer on its way out: what was held back in reading it is logged, once a call (security.md "The boundary"). */
  const said = <T>(answer: T): T => lines.said(reader, answer);
  const { stepped } = lines;
  let stored: Uint8Array<ArrayBuffer> | null = null;
  // How many objects the stored file holds: a place past them is LiveDoc's own addition.
  let storedObjects: number | null = null;
  // The file held while its password is asked, and the password it opened with: both the engine's alone.
  let waiting: Uint8Array<ArrayBuffer> | null = null;
  let password: string | null = null;
  // Whether opening the file asked a password: the writer cannot tell once it has opened it.
  let opensAsked = false;
  let pages: readonly PageInfo[] = [];
  // The stored file's pages by name, in its own order: what the writer reads by place (organising-pages.md "Together").
  let storedNames: readonly PageName[] = [];
  // The file the reader shows (organising-pages.md "In the file"): the stored file, or it with the inserted pages
  // written in at its end, their names by object number, and those pages as written; and the replaced pages drawn
  // anew, `replaced` saying with what, of those whose file or picture was to hand.
  let shown: {
    readonly bytes: Uint8Array<ArrayBuffer>;
    readonly names: ReadonlyMap<number, PageName>;
    readonly inserted: readonly InsertedPage[];
    readonly replaced: string;
    /** The inserted pages that ask for their file's bookmarks, with their titles, as one text. */
    readonly bookmarks: string;
    /** The fields built written in, as one text (building-fields.md "In the file"). */
    readonly built: string;
  } | null = null;
  // The fields built the file shown holds: a push button of them that is a picture field is said to be one.
  let builtShown: ReadonlyMap<BuiltFieldId, BuiltField> = new Map();
  // building-fields.md "Tab order and calculation order": each page's tab order set, by name, in place of its `Tabs`.
  let tabsSet: ReadonlyMap<PageName, PageTabs> = new Map();
  // building-fields.md "Tab order and calculation order": the calculation order set, before the file's own.
  let calculationSet: readonly string[] | null = null;
  // The PDFs and pictures inserted and replaced pages take, by blob key, as handed in (organising-pages.md "Inserting").
  let insertFiles = new Map<string, Uint8Array>();
  // The order the pages were put in, where they were moved; the readers made later are put in it too.
  let arranged: { order: readonly PageName[]; standing: PagesStanding } | null = null;
  /** The place in the stored file of the page at `index` in the order. */
  const storedIndex = (index: number): number => {
    const name = pages[index]?.name;
    return name ? storedNames.indexOf(name) : -1;
  };
  // The open file as the writer reads it, read once and only when asked: it reads the whole file a second time.
  let written: Promise<PDF | null> | null = null;
  const writer = (): Promise<PDF | null> =>
    stored ? (written ??= openWriter(stored, password)) : Promise.resolve(null);
  // The file's own threads, read once a file and only when asked (comments.md "In the file").
  let threadsRead: Promise<readonly FileThread[]> | null = null;
  const readFileThreads = async (): Promise<readonly FileThread[]> => {
    const pdf = await writer();
    // The writer reads the stored file: its pages by their names there, whatever order they are shown in now.
    const threads = pdf ? readThreads(pdf, storedNames) : [];
    const comments = threads.reduce((sum, thread) => sum + thread.comments.length, 0);
    // A thread's replies are its comments after its first.
    const replies = comments - threads.length;
    log(`[pdf] threads-read count=${threads.length} replies=${replies} from-file=${comments}`);
    return threads;
  };

  // A person's layers (reading-surface.md "Layers") and the picture fields' values (fields.md "Picture fields"): pages
  // drawn from a copy of the file whose layers are set so and whose picture fields show their pictures, read by a
  // reader of its own, made when asked and kept while the same are asked. The stored file and the writer's copy of it
  // are never touched: the copy is written from a writer of its own.
  let view: { key: string; reader: PdfReader | null; layered: boolean } | null = null;
  // The file's own marks the pages are drawn without (marks.md "Changing a mark"), for every reader that draws them.
  let marksHidden: readonly string[] = [];
  // Every mark of the file hidden but its fields and links (View > Marks), for every reader that draws them.
  let everyMarkHidden = false;
  // The text boxes typed in and the faces they are set in, drawn by both readers.
  const textEdits = new ShownTextEdits(reader, faces, log);
  // The header and footer sets, in the text boxes' faces, drawn by both readers.
  const headerFooters = new ShownHeaderFooters(reader, textEdits.faces, log, () => readArtifacts());
  // The values people filled in, drawn into the fields by every reader that draws the pages (fields.md "Filling").
  let fieldValues: readonly FieldValue[] = [];
  // The values of the picture fields, drawn from the copy, and the bytes of each picture they name that was handed in.
  let pictureValues: readonly FieldValue[] = [];
  // The pictures and shapes placed or deleted (objects.md "Placing"), drawn by every reader of the file.
  let objectEdits: readonly ObjectEdit[] = [];
  let addedObjects: readonly AddedObjectEdit[] = [];
  let objectPictures: ReadonlyMap<string, Uint8Array> = new Map();
  let pictureBytes: ReadonlyMap<string, Uint8Array> = new Map();
  // fields.md "Picture fields": the file's picture fields, read once a file through the writer.
  let picturing: Promise<ReadonlySet<string>> | null = null;
  // Another program's artifacts on the stored file's pages, read once a file and only when asked
  // (document-tools.md "Another program's headers and footers").
  let artifactsRead: Promise<PageArtifacts | null> | null = null;
  const readArtifacts = (): Promise<PageArtifacts | null> =>
    (artifactsRead ??= writer().then((pdf) => {
      if (!pdf) return null;
      const started = Date.now();
      try {
        const read = readPageArtifacts(pdf);
        const { headers, watermarks, backgrounds } = artifactsFound(read);
        log(
          `[pdf] artifacts-found headers=${headers} watermarks=${watermarks} backgrounds=${backgrounds} pages=${pdf.getPageCount()} ms=${Date.now() - started}`,
        );
        return read;
      } catch {
        log('[pdf] artifacts-failed');
        return null;
      }
    }));
  // building-fields.md "A field of the file": the look of each place of the file's fields, read once a file through the
  // writer, and only when asked.
  let fieldPropertiesRead: Promise<ReadonlyMap<FileFieldPlaceId, FileFieldProperties>> | null =
    null;
  const picturesRead = () => (picturing ??= writer().then(pictureFieldsOf));
  // The file's picture fields and those built (building-fields.md "The field tools": a built field fills as any).
  const picturedNames = async (): Promise<ReadonlySet<string>> => {
    const built = [...builtShown.values()].filter(({ type }) => type === 'picture');
    const read = await picturesRead();
    return built.length === 0 ? read : new Set([...read, ...built.map(({ name }) => name)]);
  };
  // The form's calculation order, read once a file through the writer; and whether its form is an XFA form.
  let calculating: Promise<readonly string[] | null> | null = null;
  let xfa = false;
  // The order the pages shown calculate in (building-fields.md "Tab order and calculation order"): the order set,
  // then the stored file's, then the fields calculated built here; none where neither is, every field then in its order.
  const orderOf = async (set = calculationSet): Promise<CalculationOrderAsked | null> => {
    const read = await (calculating ??= writer().then((pdf) =>
      pdf ? calculationOrder(pdf) : null,
    ));
    const built = [...builtShown.values()].flatMap((field) =>
      field.calculation ? [field.name] : [],
    );
    return FieldCalculationOrder.asked(read, built, set);
  };
  // fields.md "Filling": what each page says of its tab order, read once a file through the writer, and only once a
  // page has two fields to order.
  let tabbing: Promise<readonly (string | null)[]> | null = null;
  const tabsRead = () =>
    (tabbing ??= writer().then((pdf) => {
      const tabs = pdf ? tabsOf(pdf) : [];
      const count = (name: string | null) => tabs.filter((each) => each === name).length;
      const named = count('R') + count('C') + count('S');
      log(
        `[pdf] field-tab-orders declared=${tabs.length - named} rows=${count('R')} columns=${count('C')} structure=${count('S')}`,
      );
      return tabs;
    }));
  // signing.md "Certified files": the locks of the signed fields, read once a file through the writer, where it has
  // a signature.
  let locking: Promise<readonly SignatureLock[]> | null = null;
  const locksRead = () => (locking ??= writer().then(signatureLocks));
  // fields.md "What a file's fields are": the limits the reader cannot see, read once a file through the writer, and
  // those of the text fields built.
  let limiting: Promise<ReadonlyMap<string, number>> | null = null;
  const limitsOf = async (): Promise<ReadonlyMap<string, number>> => {
    const read = await (limiting ??= writer().then(textLimitsOf));
    const built = [...builtShown.values()].flatMap((field) => {
      const { limit } = BuiltFields.optionProperties(field);
      return field.type === 'text' && limit > 0 ? [[field.name, limit] as const] : [];
    });
    return built.length === 0 ? read : new Map([...read, ...built]);
  };
  const withLimits = async (fields: readonly PageField[]): Promise<readonly PageField[]> => {
    if (!fields.some((field) => field.type === 'text' && field.maxLength === 0)) return fields;
    const limits = await limitsOf();
    return fields.map((field) =>
      field.type === 'text' && field.maxLength === 0
        ? { ...field, maxLength: limits.get(field.name) ?? 0 }
        : field,
    );
  };
  // building-fields.md "A field of the file": a place past the stored file's objects is a field built here, written
  // into the file shown, and no place of the file's.
  const ownPlaces = (fields: readonly PageField[]): readonly PageField[] => {
    const count = storedObjects;
    if (count === null) return fields;
    const added = (id: string | null) => (FileFieldChanges.objectNumber(id ?? '') ?? 0) >= count;
    return fields.some(({ id }) => added(id))
      ? fields.map((field) => (added(field.id) ? { ...field, id: null } : field))
      : fields;
  };
  const fieldsInOrder = async (index: number) => {
    const unlocked = await withLimits(ownPlaces(said(reader.fields(index))));
    const signed = unlocked.length > 0 && said(reader.signatures(undefined, 0)).length > 0;
    const read = signed ? withLocks(unlocked, await locksRead()) : unlocked;
    // A push button is a picture field where it asks for its icon, which only the writer reads.
    const named = read.some((field) => field.type === 'button') ? await picturedNames() : null;
    const fields = named
      ? read.map((field) =>
          field.type === 'button' && named.has(field.name)
            ? { ...field, type: 'picture' as const }
            : field,
        )
      : read;
    if (fields.length < 2) return fields;
    const name = pages[index]?.name;
    const set = name ? tabsSet.get(name) : undefined;
    if (set && typeof set !== 'string') return FieldTabOrder.byHand(fields, set.hand);
    const tabs = set ? PageTabOrders.tabs(set) : ((await tabsRead())[storedIndex(index)] ?? null);
    return FieldTabOrder.sort(fields, FieldTabOrder.of(tabs));
  };
  const logged = ({ refused, skipped, read }: FieldsShown) => {
    if (read)
      log(
        `[pdf] fields-read count=${read.count} scripted=${read.scripted} understood=${read.understood} xfa=${xfa}`,
      );
    for (const reason of skipped) log(`[pdf] calculation-skipped reason=${reason}`);
    return refused;
  };
  const dropView = () => {
    view?.reader?.close();
    view = null;
  };
  // The values the readers draw themselves: every one but a picture field's.
  const drawnByReaders = () => fieldValues.filter((value) => !pictureValues.includes(value));
  const drawerFor = async (hidden: readonly string[] | undefined): Promise<PdfReader> => {
    if (!stored) return reader;
    const layers = hidden ? [...new Set(hidden)].toSorted() : null;
    const asked = pictureValues.map(
      ({ field, picture }) =>
        `${field}=${picture && pictureBytes.has(picture.key) ? picture.key : ''}`,
    );
    if (!layers && asked.length === 0) return reader;
    const key = `${layers?.join(' ') ?? '-'}|${asked.join(' ')}`;
    if (view?.key !== key) {
      dropView();
      const copy = await drawingCopy(await openWriter(shown?.bytes ?? stored, password), {
        hidden: layers ? new Set(layers) : null,
        pictures: pictureValues,
        bytes: pictureBytes,
      });
      if (pictureValues.length > 0)
        log(
          copy
            ? `[pdf] field-pictures-drawn count=${pictureValues.length} missing=${copy.missing}`
            : '[pdf] field-pictures-failed',
        );
      const drawer = copy?.bytes ? new PdfReader(pdfium) : null;
      const read = drawer?.open(copy!.bytes!, password ?? '', shown?.names);
      if (drawer && read?.ok && (!arranged || drawer.arrange(arranged.order, arranged.standing))) {
        drawer.hideMarks(marksHidden, everyMarkHidden);
        textEdits.drawnBy(drawer);
        headerFooters.drawnBy(drawer);
        drawer.showObjectEdits(objectEdits, addedObjects, objectPictures);
        drawer.showFieldValues(drawnByReaders(), await orderOf());
        view = { key, reader: drawer, layered: copy!.layered };
        if (copy!.layered) log(`[pdf] layer-view hidden=${layers!.length}`);
      } else {
        drawer?.close();
        view = { key, reader: null, layered: false };
        if (copy?.bytes) log('[pdf] layer-view-failed');
      }
    }
    return view?.reader ?? reader;
  };

  // The file the reader opened, or that waits for its password, from here on: nothing of one before it stays.
  const hold = (bytes: Uint8Array<ArrayBuffer>, given: string | null, opened: PdfOpened) => {
    stored = opened.ok ? bytes : null;
    storedObjects = opened.ok ? storedObjectCount(bytes) : null;
    password = opened.ok ? given : null;
    waiting = !opened.ok && opened.needsPassword ? bytes : null;
    written = null;
    threadsRead = null;
    dropView();
    // Another file hides none of its marks until asked.
    marksHidden = [];
    everyMarkHidden = false;
    reader.hideMarks(marksHidden);
    textEdits.forget();
    headerFooters.forget();
    objectEdits = [];
    addedObjects = [];
    objectPictures = new Map();
    reader.showObjectEdits(objectEdits, addedObjects, objectPictures);
    fieldValues = [];
    pictureValues = [];
    pictureBytes = new Map();
    picturing = null;
    builtShown = new Map();
    tabsSet = new Map();
    calculationSet = null;
    artifactsRead = null;
    calculating = null;
    tabbing = null;
    locking = null;
    limiting = null;
    fieldPropertiesRead = null;
    xfa = opened.ok && opened.document.form === 'xfa';
    pages = opened.ok ? opened.pages : [];
    storedNames = pages.map(({ name }) => name);
    arranged = null;
    shown = null;
    insertFiles = new Map();
  };
  const opening = (bytes: Uint8Array<ArrayBuffer>, given: string | null): PdfOpened => {
    const opened = reader.open(bytes, given ?? '');
    hold(bytes, given, opened);
    // security.md "Scripts": counted and never run.
    if (opened.ok && opened.document.scripts > 0)
      log(`[pdf] script-ignored count=${opened.document.scripts}`);
    return said(opened);
  };

  /**
   * Shows the file with every inserted page asked written in and every replaced page drawn anew (organising-pages.md
   * "In the file"): where an inserted page is not in the file shown, or the pages replaced differ from those drawn,
   * the file is written anew with the pages it holds, the new ones and the replacements, and the reader opens it,
   * with what it drew handed in again. A page once written stays in the file shown, hidden where no order names it.
   * False where the file could not be written or read so.
   */
  async function showWritten({
    inserted = [],
    replaced = new Map(),
    builtFields = new Map(),
    fileFields = new Map(),
    fileFieldsRemoved = new Set(),
    tabs = new Map(),
    calculationOrder = null,
  }: PagesToWrite): Promise<boolean> {
    if (!stored) return false;
    tabsSet = tabs;
    calculationSet = calculationOrder;
    // A page held is one written into the file shown; one whose file was not to hand is asked again.
    const held = new Set(shown?.names.values());
    const fresh = inserted.filter(({ name }) => !held.has(name));
    const drawn = PageContent.keyOf(replaced, (key) => insertFiles.has(key));
    // organising-pages.md "Inserting": a page held but no longer asked for, as an insert undone, brings no bookmarks.
    const asked = new Map(
      inserted.flatMap(({ name, bookmark }) => (bookmark ? [[name, bookmark] as const] : [])),
    );
    const bookmarks = JSON.stringify([...asked].sort(([a], [b]) => (a < b ? -1 : 1)));
    // The fields built and the file's own changed, each by its id: a field built's `n:`, a file's place's `o:`.
    const built = JSON.stringify([...builtFields, ...fileFields, ...fileFieldsRemoved]);
    if (
      fresh.length === 0 &&
      drawn === (shown?.replaced ?? '') &&
      bookmarks === (shown?.bookmarks ?? '[]') &&
      built === (shown?.built ?? '[]')
    )
      return true;
    const all = [
      ...(shown?.inserted ?? [])
        .filter(({ name }) => held.has(name))
        .map(({ bookmark: _, ...page }) => {
          const title = asked.get(page.name);
          return title ? { ...page, bookmark: title } : page;
        }),
      ...fresh,
    ];
    const written = await withPagesWritten(
      stored,
      password,
      () => ({ inserted: all, replaced, builtFields, fileFields, fileFieldsRemoved }),
      log,
      insertFiles,
    );
    const opened = written && reader.open(written.bytes, password ?? '', written.inserted.names);
    if (written && opened?.ok) {
      shown = {
        bytes: written.bytes,
        names: written.inserted.names,
        inserted: all,
        replaced: drawn,
        bookmarks,
        built,
      };
      builtShown = builtFields;
      pages = opened.pages;
      arranged = null;
    } else {
      // The reader holds the file it had again, in the order it was shown.
      reader.open(shown?.bytes ?? stored, password ?? '', shown?.names);
      if (arranged) reader.arrange(arranged.order, arranged.standing);
    }
    dropView();
    reader.hideMarks(marksHidden, everyMarkHidden);
    textEdits.drawnBy(reader);
    headerFooters.drawnBy(reader);
    reader.showObjectEdits(objectEdits, addedObjects, objectPictures);
    if (fieldValues.length > 0) reader.showFieldValues(drawnByReaders(), await orderOf());
    return opened?.ok === true;
  }

  async function conformanceClaims(): Promise<readonly string[]> {
    const pdf = await writer();
    return pdf ? claimsOf(pdf) : [];
  }

  /**
   * A bake of the stored file as it is changed further (saving.md "Conformance claims"): claiming nothing, whether the
   * bake took the claims out or changed nothing.
   */
  async function unclaimed(bytes: Uint8Array): Promise<Uint8Array<ArrayBuffer>> {
    const own = bytes as Uint8Array<ArrayBuffer>;
    if ((await conformanceClaims()).length === 0) return own;
    return (await withoutClaims(own, password, log)).bytes;
  }

  async function bake(
    liveChanges: Uint8Array,
    pictures: ReadonlyMap<string, Uint8Array> = new Map(),
    options: BakeOptions = {},
  ): Promise<BakeResult> {
    if (!stored) return { ok: false, refusal: 'unreadable' };
    const baked = await bakeLiveChanges({
      stored,
      liveChanges,
      pictures,
      faces,
      password,
      log,
      write,
      rewrite: textRewriteBy(pdfium),
      ...(options.recognised === false ? { recognised: false } : {}),
      reckon: async (values, calculationOrder) => {
        const reckoning = reader.reckonFieldValues(values, await orderOf(calculationOrder));
        logged({ refused: 0, ...reckoning });
        return reckoning;
      },
    });
    if (!baked.ok) return baked;
    if (baked.kind === 'unchanged')
      return {
        ok: true,
        ...(options.unclaimed
          ? await withoutClaims(baked.bytes, password, log)
          : { bytes: baked.bytes, kind: baked.kind }),
        anchorsLost: 0,
        fieldsLost: 0,
        boxFaces: [],
      };
    const { turns, order, pagesRemoved, pagesInserted } = baked;
    // Handed out only once the reader has opened it again with the pages it had, each turned page standing as it
    // was turned (saving.md "The validators' claim").
    const check = new PdfReader(pdfium);
    const reopened = check.open(baked.bytes, password ?? '');
    check.close();
    const stands =
      reopened.ok &&
      // As many pages as the reader read in the stored file, with those inserted, less those deleted; the turns by
      // the order the writer wrote, its pages by place (a damaged file may hold pages one reads and the other does not).
      reopened.pages.length === storedNames.length + pagesInserted - (pagesRemoved?.count ?? 0) &&
      order.every(
        (name, at) => !turns.has(name) || reopened.pages[at]?.rotation === turns.get(name),
      );
    const { bytes, kind, anchorsLost, fieldsLost, boxFaces: faced } = baked;
    return stands
      ? { ok: true, bytes, kind, anchorsLost, fieldsLost, boxFaces: faced }
      : { ok: false, refusal: 'reopen' };
  }

  const asksPassword = (opened: PdfOpened) => !opened.ok && opened.needsPassword === true;
  if (held?.file) {
    hold(held.file.bytes, null, held.file.opened);
    opensAsked = asksPassword(held.file.opened);
  }

  return {
    open: async (bytes) => {
      const opened = opening(bytes, null);
      opensAsked = asksPassword(opened);
      return opened;
    },
    unlock: async (given) => {
      const held = waiting ?? stored;
      if (!held) return { ok: false, refusal: 'pdf_damaged' };
      const before = { stored, password };
      const opened = opening(held, given);
      if (opened.ok || !opened.needsPassword) return opened;
      // A wrong permissions password leaves an open file open, as it was.
      if (before.stored) opening(before.stored, before.password);
      return { ...opened, wrong: true };
    },
    drawPage: async (index, scale, turns, hidden, look) => {
      const drawer = await drawerFor(hidden);
      return stepped(drawer, drawer.drawPage(index, scale, undefined, turns, look));
    },
    drawShrunkPage: async (index, scale, set, shrink) =>
      stepped(reader, reader.drawShrunkPage(index, scale, set, shrink)),
    drawTile: async (index, scale, turns, rect, hidden, look) => {
      const drawer = await drawerFor(hidden);
      return stepped(drawer, drawer.drawTile(index, scale, turns, rect, look));
    },
    arrangePages: async (order, standing = {}, written = {}, files) => {
      if (files) insertFiles = new Map([...insertFiles, ...files]);
      const reckonedIn = JSON.stringify(calculationSet);
      if (!(await showWritten(written))) {
        log(`[pdf] pages-refused reason=insert count=${written.inserted?.length ?? 0}`);
        return null;
      }
      const arrangedNow = reader.arrange(order, standing);
      if (!arrangedNow) {
        log(`[pdf] pages-refused reason=arrange count=${order.length}`);
        return null;
      }
      const { pages: now, cropped } = arrangedNow;
      const moved = now.filter(({ name }, at) => pages[at]?.name !== name).length;
      const before = new Map(pages.map(({ name, rotation }) => [name, rotation]));
      const turned = now.filter(({ name, rotation }) => before.get(name) !== rotation).length;
      const changed = moved > 0 || turned > 0 || now.length !== pages.length;
      pages = now;
      arranged = { order, standing };
      if (view?.reader && !view.reader.arrange(order, standing)) dropView();
      // What was drawn into the pages by their places is handed in again: the field values here, the edits by the
      // surface as it reads the pages' new places.
      // The values shown are reckoned again in a calculation order set anew.
      const reordered = JSON.stringify(calculationSet) !== reckonedIn;
      if ((changed || reordered) && fieldValues.length > 0) {
        const calculation = await orderOf();
        reader.showFieldValues(drawnByReaders(), calculation);
        view?.reader?.showFieldValues(drawnByReaders(), calculation);
      }
      const shownNow = new Set(order);
      const deleted = storedNames.filter((name) => !shownNow.has(name)).length;
      const own = new Set(storedNames);
      const added = order.filter((name) => !own.has(name)).length;
      log(
        `[pdf] pages-arranged count=${now.length} moved=${moved} deleted=${deleted} turned=${turned} cropped=${cropped} inserted=${added}`,
      );
      return now;
    },
    pageScans: async (indexes) => {
      const read = reader.pageScans(indexes);
      const scans = read.filter((scan) => scan?.scan).length;
      const recognisable = read.filter(PageScan.asksRecognition).length;
      log(`[pdf] page-scans count=${indexes.length} scans=${scans} recognisable=${recognisable}`);
      return said(read);
    },
    pageBoxes: async (indexes) => said(reader.pageBoxes(indexes)),
    whiteMargins: async (indexes) => {
      const { bounds, blank } = reader.whiteMargins(indexes);
      log(`[pdf] white-margins count=${indexes.length} blank=${blank}`);
      return said(bounds);
    },
    pointingAt: async (named) => {
      const chosen = new Set(named);
      const leads = (target: LinkTarget | null): boolean =>
        target?.kind === 'place' && chosen.has(target.page);
      const bookmarks = reader.outline().items.filter((item) => leads(item.target)).length;
      const links = pages.flatMap(({ name }, index) =>
        chosen.has(name)
          ? []
          : reader
              .links(index)
              .filter((link) => leads(link.target))
              .map((link) => ({ page: name, id: link.id })),
      );
      return said({ bookmarks, links });
    },
    pageMatrix: async (index, turns) => said(reader.pageMatrix(index, turns)),
    outline: async () => {
      const outline = said(reader.outline());
      // document-tools.md "Changing bookmarks": the stored file's bookmarks named by their objects, by place.
      const pdf = await writer();
      if (!pdf) return outline;
      const { items, unmatched } = withBookmarkIds(outline.items, heldBookmarks(pdf));
      if (unmatched > 0) log(`[pdf] bookmark-ids-unmatched count=${unmatched}`);
      return { ...outline, items };
    },
    headings: async () => {
      const started = performance.now();
      const read = said(reader.headings());
      log(
        `[pdf] headings source=${read.source} pages=${reader.pageCount()} found=${read.headings.length} cut=${read.cut} ms=${Math.round(performance.now() - started)}`,
      );
      return read;
    },
    places: async () => {
      const read = said(reader.places());
      log(`[pdf] places-read count=${read.places.length} skipped=${read.skipped} cut=${read.cut}`);
      return read;
    },
    links: async (index) => said(reader.links(index)),
    pageText: async (index) => said(reader.pageText(index)),
    pageTags: async (index) => said(reader.pageTags(index)),
    pagePictures: async (index) => said(reader.pagePictures(index)),
    pageRules: async (index) => {
      const rules = said(reader.pageRules(index));
      if (rules)
        log(
          `[pdf] page-rules page=${index + 1} lines=${rules.lines.length} boxes=${rules.boxes.length} cut=${rules.cut}`,
        );
      return rules;
    },
    pageTextBoxes: async (index, claims) => {
      const read = said(reader.pageTextBoxes(index, claims));
      if (read)
        log(`[pdf] boxes source=${read.source} page=${index + 1} count=${read.boxes.length}`);
      return read;
    },
    showTextEdits: (edits) => textEdits.show(edits, () => view?.reader),
    showHeaderFooters: (sets, hidden) => headerFooters.show(sets, hidden, () => view?.reader),
    showWatermarks: (watermarks, hidden, sources) =>
      headerFooters.showWatermarks(watermarks, hidden, () => view?.reader, sources),
    showBackgrounds: (backgrounds, hidden, sources) =>
      headerFooters.showBackgrounds(backgrounds, hidden, () => view?.reader, sources),
    backgrounds: async () => {
      const pdf = await writer();
      if (!pdf) {
        log('[pdf] backgrounds-read-failed');
        return null;
      }
      const read = readBackgrounds(pdf);
      log(`[pdf] backgrounds-read count=${read.sets.size} unreadable=${read.unreadable}`);
      return read;
    },
    watermarks: async () => {
      const pdf = await writer();
      if (!pdf) {
        log('[pdf] watermarks-read-failed');
        return null;
      }
      const read = readWatermarks(pdf);
      log(`[pdf] watermarks-read count=${read.sets.size} unreadable=${read.unreadable}`);
      return read;
    },
    headerFooters: async () => {
      const pdf = await writer();
      if (!pdf) {
        log('[pdf] headers-read-failed');
        return null;
      }
      const read = readHeaderFooters(pdf);
      log(`[pdf] headers-read sets=${read.sets.size} unreadable=${read.unreadable}`);
      return read;
    },
    artifactsFound: async () => {
      const read = await readArtifacts();
      return read ? artifactsFound(read) : null;
    },
    pageObjects: async (index) => said(reader.pageObjects(index)),
    objectPicture: async (index, object) => said(reader.objectPicture(index, object)),
    objectShape: async (index, object) => said(reader.objectShape(index, object)),
    showObjectEdits: async (edits, added = [], handed) => {
      objectEdits = [...edits];
      addedObjects = [...added];
      // No pictures handed keeps those handed last.
      const pictures = handed ?? objectPictures;
      objectPictures = pictures;
      reader.showObjectEdits(objectEdits, addedObjects, objectPictures);
      view?.reader?.showObjectEdits(objectEdits, addedObjects, objectPictures);
      // A picture whose bytes were not handed in, or are not its form's, is not drawn: said by count.
      const missing = [...objectEdits, ...addedObjects].filter(
        (edit) =>
          'picture' in edit &&
          edit.picture &&
          !(
            pictures.has(edit.picture.key) &&
            StampPictureBytes.fit(edit.picture.type, pictures.get(edit.picture.key)!)
          ),
      ).length;
      if (missing > 0) log(`[pdf] object-pictures-missing count=${missing}`);
      const removed = objectEdits.filter((each) => !each.place).length;
      log(`[pdf] object-edits count=${objectEdits.length} removed=${removed}`);
    },
    layTextBox: async (edit) => said(await textEdits.lay(edit)),
    copyTextBox: async (edit) => said(await textEdits.copy(edit)),
    textLookAt: async (index, at) => said(reader.textLookAt(index, at)),
    selectText: async (index, from, to) => said(reader.selectText(index, from, to)),
    fileMarks: async (index) => said(reader.fileMarks(index)),
    comparedObjects: async (index) => {
      const pictures = said(reader.pagePictures(index));
      if (!pictures) return null;
      return {
        pictures: pictures.pictures.map(comparedPicture),
        marks: said(reader.fileMarks(index)).map((mark) => ({
          id: mark.id,
          kind: mark.subtype,
          box: mark.rect,
        })),
      };
    },
    fileThreads: () => (threadsRead ??= readFileThreads()),
    fields: fieldsInOrder,
    signatures: async () => {
      const file = stored ?? new Uint8Array();
      const held = said(reader.signatures());
      if (held.length === 0) return [];
      const started = performance.now();
      const checks = await checkSignatures(held, file, PDF_MAX_SIGNATURES_CHECKED);
      const count = (check: SignatureCheck) => checks.filter((found) => found === check).length;
      log(
        `[pdf] signatures-checked count=${held.length} intact=${count('intact')} changed=${count('changed')} unchecked=${count('unchecked')} ms=${Math.round(performance.now() - started)}`,
      );
      const pdf = await writer();
      const coverages = held.map(({ read, contents }) =>
        contents ? signatureCoverage(read.byteRange, file, contents, unprotecting(pdf)) : null,
      );
      // A time stamp is read with its signature's check: one not checked yet has none to show.
      const stamps = await Promise.all(
        held.map(({ read, contents }, at) => {
          if (!contents || at >= PDF_MAX_SIGNATURES_CHECKED) return Promise.resolve(null);
          const coverage = coverages[at];
          return coverage
            ? timeStampOf(contents, coverage.encoding, signedContent(coverage, file))
            : timeStampOf(contents, read.encoding);
        }),
      );
      const named = await namedByDss(
        file,
        held.map(({ contents }) => contents),
      );
      const fields = signedFields(pdf, file);
      return held.map(({ read, contents }, at) => {
        // What it says of itself is taken from its signed dictionary, where its coverage was read.
        const coverage = coverages[at] ?? null;
        const said = coverage
          ? { ...coverage, permission: coverage.permission ?? read.permission }
          : read;
        return FileSignature.of({
          said,
          signedBytes: coverage?.signedBytes ?? null,
          fileBytes: file.length,
          // A document time stamp has no signer: the certificate it carries is its authority's.
          signer: contents && said.encoding !== DOCUMENT_TIME_STAMP ? signerOf(contents) : null,
          check: checks[at]!,
          timeStamp: stamps[at] ?? null,
          verificationInformation: named[at] ?? false,
          field: fieldOfRange(fields, read.byteRange),
        });
      });
    },
    checkSignature: async (at) => {
      const one = said(reader.signatures()).slice(at, at + 1);
      if (!stored || one.length === 0) return 'unchecked';
      const [check] = await checkSignatures(one, stored, 1);
      return check!;
    },
    laterChanges: async (at) => {
      const held = said(reader.signatures())[at];
      if (!stored || !held?.contents) return null;
      const coverage = signatureCoverage(held.read.byteRange, stored, held.contents);
      if (!coverage || coverage.signedBytes === stored.length) return null;
      const { signedBytes } = coverage;
      const started = performance.now();
      const earlier = new PdfReader(pdfium);
      try {
        const opened = earlier.open(stored.slice(0, signedBytes), password ?? '');
        if (!opened.ok) {
          const reason = 'refusal' in opened ? opened.refusal : 'password';
          log(`[pdf] later-changes-unread reason=${reason} bytes=${signedBytes}`);
          return 'unreadable';
        }
        const objects = await laterObjectsOf(stored, signedBytes, password, log);
        const changes = LaterChanges.of(
          fileReading(earlier, opened.pages),
          said(fileReading(reader, pages)),
          objects,
        );
        const marks =
          changes.marksAdded.length + changes.marksChanged.length + changes.marksRemoved.length;
        log(
          `[pdf] later-changes-read marks=${marks} fields=${changes.fieldsFilled} signatures=${changes.signatures} pages=${changes.pages} drawn=${changes.drawn.length} verification=${changes.verification} other=${changes.other} ms=${Math.round(performance.now() - started)}`,
        );
        return changes;
      } finally {
        earlier.close();
      }
    },
    signatureCertificate: async (at) => {
      const contents = said(reader.signatures())[at]?.contents;
      const certificate = contents ? signerCertificateBytes(contents) : null;
      return certificate ? new Uint8Array(certificate) : null;
    },
    embeddedFiles: async () => said(reader.embeddedFiles()),
    embeddedFile: async (at) => {
      const read = reader.embeddedFile(at);
      log(
        read.ok
          ? `[pdf] embedded-read bytes=${read.bytes.length}`
          : `[pdf] embedded-refused reason=${read.refusal}`,
      );
      return read;
    },
    layers: async () => {
      const { layers, cut } = layersOf(await writer());
      if (cut) log('[pdf] value-clamped what=list count=1');
      return layers;
    },
    layerView: async (hidden) => {
      await drawerFor(hidden);
      return view?.reader !== null && view?.layered === true;
    },
    hideMarks: async (ids, every = false) => {
      marksHidden = [...new Set(ids)];
      everyMarkHidden = every;
      reader.hideMarks(marksHidden, every);
      view?.reader?.hideMarks(marksHidden, every);
      log(`[pdf] marks-hidden count=${marksHidden.length} every=${every ? 'yes' : 'no'}`);
    },
    showFieldValues: async (values, pictures = new Map()) => {
      fieldValues = [...values];
      const named = fieldValues.length > 0 ? await picturesRead() : new Set<string>();
      pictureValues = fieldValues.filter((value) => named.has(value.field));
      pictureBytes = new Map(
        pictureValues.flatMap(({ picture }) => {
          const bytes = picture ? pictures.get(picture.key) : undefined;
          return picture && bytes && StampPictureBytes.fit(picture.type, bytes)
            ? [[picture.key, bytes] as const]
            : [];
        }),
      );
      const order = await orderOf();
      const refused = logged(reader.showFieldValues(drawnByReaders(), order));
      view?.reader?.showFieldValues(drawnByReaders(), order);
      log(`[pdf] field-values-shown count=${fieldValues.length} refused=${refused}`);
      return refused;
    },
    calculationOrder: async () => {
      const asked = await orderOf();
      const { behaviours } = reader.reckonFieldValues([], asked);
      const names = FieldCalculationOrder.resolve(asked, [...behaviours.keys()]);
      const calculated = [...new Set(names)].flatMap((name) => {
        const calculation = behaviours.get(name)?.calculation;
        return calculation ? [{ name, calculation }] : [];
      });
      log(
        `[pdf] calculation-order count=${calculated.length} set=${calculationSet ? 'yes' : 'no'}`,
      );
      return calculated;
    },
    fileFieldProperties: async () => {
      const started = Date.now();
      const looks = await (fieldPropertiesRead ??= writer().then(readFileFieldProperties));
      log(`[pdf] file-field-properties count=${looks.size} ms=${Date.now() - started}`);
      return looks;
    },
    canAppend: async () => (await writer())?.canSaveIncrementally() === null,
    repaired: async () => (await writer())?.recoveredViaBruteForce ?? false,
    conformanceClaims,
    pageLabels: async () => {
      const started = Date.now();
      const pdf = await writer();
      if (!pdf) {
        log('[pdf] page-labels-failed');
        return null;
      }
      const places = readPageLabels(pdf, storedNames.length);
      log(`[pdf] page-labels ranges=${places.length} ms=${Date.now() - started}`);
      return places;
    },
    documentProperties: async () => {
      const started = Date.now();
      const pdf = await writer();
      if (!pdf || !stored) {
        log('[pdf] properties-failed');
        return null;
      }
      const read = readDocumentProperties(pdf, stored);
      log(
        `[pdf] properties custom=${read.custom.length} xmp=${read.xmp} ms=${Date.now() - started}`,
      );
      return read;
    },
    documentSecurity: async () => {
      const started = Date.now();
      const pdf = await writer();
      if (!pdf) {
        log('[pdf] properties-failed part=security');
        return null;
      }
      const read = readSecurity(pdf, password !== null && password !== '');
      const actions = [...read.wanted.values()].reduce((sum, count) => sum + count, 0);
      log(
        `[pdf] security-read actions=${actions} scripts=${read.scripts} ms=${Date.now() - started}`,
      );
      return read;
    },
    documentFonts: async () => {
      const started = Date.now();
      const pdf = await writer();
      if (!pdf) {
        log('[pdf] properties-failed part=fonts');
        return null;
      }
      const read = readFonts(pdf);
      log(`[pdf] fonts-read count=${read.fonts.length} cut=${read.cut} ms=${Date.now() - started}`);
      return read;
    },
    documentSize: async () => {
      const started = Date.now();
      const pdf = await writer();
      if (!pdf || !stored) {
        log('[pdf] properties-failed part=size');
        return null;
      }
      const read = readSize(pdf, stored.length);
      log(
        `[pdf] size-read bytes=${read.bytes} other=${read.parts.get('other') ?? 0} ms=${Date.now() - started}`,
      );
      return read;
    },
    documentXmp: async () => {
      const started = Date.now();
      const pdf = await writer();
      if (!pdf) {
        log('[pdf] properties-failed part=xmp');
        return null;
      }
      const read = readXmpTree(pdf);
      const tree = read.state === 'read' ? read.tree : { nodes: 0, cut: false };
      log(
        `[pdf] xmp-read state=${read.state} nodes=${tree.nodes} cut=${tree.cut} ms=${Date.now() - started}`,
      );
      return read;
    },
    documentInitialView: async () => {
      const pdf = await writer();
      if (!pdf) {
        log('[pdf] initial-view-failed');
        return null;
      }
      const { pageIndex: _, ...view } = readInitialView(pdf);
      return view;
    },
    bake,
    cutPages: async (bytes, indexes) => cutPages(await unclaimed(bytes), indexes, password),
    keepPages: async (bytes, indexes) => {
      const kept = await keepPages(await unclaimed(bytes), indexes, password);
      if (kept) log(`[pdf] pages-kept count=${new Set(indexes).size} of=${kept.of}`);
      return kept?.bytes ?? null;
    },
    withoutComments: async (bytes) => {
      const left = await withoutComments(await unclaimed(bytes), password);
      if (left === COMMENTS_LEFT) {
        log('[pdf] comments-left of=without-comments');
        return left;
      }
      if (left)
        log(
          `[pdf] comments-left-out notes=${left.notes} replies=${left.replies} words=${left.words}`,
        );
      return left?.bytes ?? null;
    },
    fileFacts: async (bytes, given) => pdfFileFacts(bytes, given),
    plainFile: async (bytes, given) => pdfFilePlain(bytes, given),
    combinePdfs: async (sources, name) => {
      const combined = await combinePdfs(
        sources.map((source) => (source.own ? { ...source, password } : source)),
        name,
      );
      if (combined.ok)
        log(
          `[pdf] pdfs-combined files=${sources.length} pages=${combined.pages} renamed=${combined.renamed} bookmarks=${combined.bookmarks}`,
        );
      else log(`[pdf] pdfs-combine-refused file=${combined.file}`);
      return combined;
    },
    flatten: async (bytes, target, options) => {
      const flattened = await flatten(await unclaimed(bytes), target, password, options);
      if (flattened === COMMENTS_LEFT) {
        log('[pdf] comments-left of=flatten');
        return flattened;
      }
      log(
        flattened
          ? `[pdf] flatten marks=${flattened.marks} fields=${flattened.fields}`
          : '[pdf] flatten-failed',
      );
      return flattened;
    },
    scalePages: async (bytes, scaled, changes) => {
      const started = Date.now();
      const pages = await scalePages(await unclaimed(bytes), scaled, password);
      if (!pages) {
        log('[pdf] pages-scale-failed reason=unwritten');
        return null;
      }
      const written = changes
        ? await bakeLiveChanges({
            stored: pages.bytes,
            liveChanges: changes,
            pictures: new Map(),
            faces,
            password,
            log,
            write,
            rewrite: textRewriteBy(pdfium),
          })
        : ({ ok: true, bytes: pages.bytes } as const);
      if (!written.ok) {
        log(`[pdf] pages-scale-failed reason=changes refusal=${written.refusal}`);
        return null;
      }
      // Handed out only once the reader has opened it again (saving.md "The validators' claim").
      const check = new PdfReader(pdfium);
      const reopened = check.open(written.bytes, password ?? '');
      check.close();
      if (!reopened.ok) {
        log('[pdf] pages-scale-failed reason=reopen');
        return null;
      }
      log(
        `[pdf] pages-scaled count=${scaled.length} marks=${pages.marks} patterns=${pages.patterns} places=${pages.places} ms=${Date.now() - started}`,
      );
      return { ...pages, bytes: written.bytes };
    },
    compareTexts: async (left, right) => {
      const started = Date.now();
      const compared = compareTexts(left, right);
      log(
        compared.ok
          ? `[pdf] compare pages=${Math.max(left.length, right.length)} differences=${compared.differences.length} ms=${Date.now() - started}`
          : `[pdf] compare-too-different matched=${compared.matched} pages=${compared.pages}`,
      );
      return compared;
    },
    compareWholeTexts: async (left, right) => {
      const started = Date.now();
      const { words, ...compared } = compareWholeTexts(left, right);
      log(
        `[pdf] compare-text words=${words} differences=${compared.differences.length} ms=${Date.now() - started}`,
      );
      return compared;
    },
    reduceSize: async (bytes, settings) => {
      const started = Date.now();
      const source = await unclaimed(bytes);
      const targets = targetsOf(settings);
      const rewrites =
        targets.colour || targets.grey || targets.mono !== null
          ? await picturesToRewrite(pdfium, source, password, targets, jpeg)
          : new Map();
      const reduced = rewrites ? await reduceSize(source, settings, password, rewrites) : null;
      log(
        reduced
          ? `[pdf] reduce before=${bytes.length} after=${reduced.bytes.length} preset=${settings.preset} duplicates=${reduced.duplicates} pictures=${reduced.pictures} thumbnails=${reduced.thumbnails} private=${reduced.private} destinations=${reduced.destinations} fonts=${reduced.fonts} unembedded=${reduced.unembedded} removed=${reduced.removed.join('+') || 'none'} ms=${Date.now() - started}`
          : '[pdf] reduce-failed',
      );
      return reduced;
    },
    protection: async () => {
      const pdf = await writer();
      return pdf ? readProtection(pdf, opensAsked) : null;
    },
    protect: async (bytes, settings) => {
      const written = await protectFile(await unclaimed(bytes), settings, password);
      log(
        written.ok
          ? settings.open === null && settings.permissions === null
            ? '[pdf] protection removed'
            : `[pdf] protection set open=${settings.open !== null} permissions=${settings.permissions !== null}`
          : `[pdf] protection-failed why=${written.why}`,
      );
      return written;
    },
    findHidden: async (bytes) => {
      const found = await findHidden(pdfium, bytes, password, log);
      log(
        found
          ? `[pdf] hidden-found kinds=${HiddenInformation.kindsFound(found)}`
          : '[pdf] hidden-failed why=unreadable',
      );
      return found;
    },
    mergeLayers: async (bytes, hidden) => {
      const merged = await mergeLayersAsShown(pdfium, bytes, hidden, password);
      log(
        merged ? `[pdf] layers-merged hidden=${hidden?.length ?? 0}` : '[pdf] layers-merge-failed',
      );
      return merged;
    },
    removeHidden: async (bytes, removal) => {
      const removed = await removeHidden(pdfium, await unclaimed(bytes), removal, password, {
        jpeg,
        log,
      });
      const file = HiddenInformation.file(removed);
      log(
        file
          ? `[pdf] hidden-removed kinds=${file.kinds.length}`
          : `[pdf] hidden-failed why=${typeof removed === 'string' ? removed : 'unwritten'}`,
      );
      return removed;
    },
    applyRedactions: async (bytes) => {
      const applied = await applyRedactions(pdfium, await unclaimed(bytes), password, log);
      if (applied.ok) {
        log('[pdf] redaction-verified text-left=0');
        log(
          `[pdf] redactions applied=${applied.applied} widened=${applied.widened} names=${applied.names} pages=${applied.pages}`,
        );
      } else if (applied.why === 'text-left')
        log(`[pdf] redaction-verified text-left=${applied.textLeft}`);
      else log(`[pdf] redactions-failed why=${applied.why}`);
      return applied;
    },
    appendPdf: async (first, more) => appendPdf(await unclaimed(first), more, password),
    exportComments: async (bytes, format, marks, pdfName) =>
      exportComments(bytes, format, marks, pdfName, password),
    importComments: async (bytes, format) => {
      const file = await writer();
      const sheets = file?.getPages() ?? [];
      const laid = pages.map((info, at): ImportPage => {
        const page = sheets[storedIndex(at)];
        const turned = info.rotation === 90 || info.rotation === 270;
        return {
          info,
          box:
            file && page
              ? sheetOf(file, page.dict)
              : [0, 0, turned ? info.height : info.width, turned ? info.width : info.height],
        };
      });
      const held = new Set(pages.flatMap((_, at) => reader.fileMarks(at).map((mark) => mark.id)));
      return said(await importComments(bytes, format, laid, pdfium, held));
    },
    givePixels: async (pixels) => drawnPixels.give(pixels),
    heldBytes: async () => reader.heldBytes(),
    close: async () => {
      dropView();
      reader.close();
      stored =
        waiting =
        password =
        written =
        threadsRead =
        storedObjects =
        fieldPropertiesRead =
          null;
      pages = [];
    },
  };
}
