// Reading and drawing a PDF with PDFium in WebAssembly (docs/specs/035-pdf-documents/opening.md "What is read",
// security.md "The boundary"). With the files it calls, the only code that drives the reader's C interface;
// everything it answers is typed and bounded on the way out. No script runtime is built into the engine, so no
// script of a file can run.
import type { HeadingsRead } from '../bookmark-headings';
import type { CalculationOrderAsked } from '../field-calculation-order';
import type {
  EmbeddedFileRead,
  FileMark,
  Outline,
  PageBitmap,
  PageInfo,
  PageLook,
  PageMatrix,
  PageTurns,
  TileRect,
  PageBoxesRead,
  PageLink,
  PagePoint,
  PagesStanding,
  PdfOpened,
  PdfRefusal,
  TextBoxEdit,
  TextBoxLaidOut,
  TextSelection,
} from '../engine-contract';
import { PDF_WORKER_MAX_BYTES } from '../limits';
import type { Box } from '../mark';
import { startWithin } from './reader-memory';
import { PageBoxes } from '../page-boxes';
import { PageName } from '../page-name';
import { readPageBoxes, setCropBox, setMediaBox, sheetOf, whiteMarginsOf } from './page-boxes-read';
import type { HeldTextEdit } from './drawn-text-edits';
import { boxFaceNeeds, layTextEdit } from './text-edits';
import { readCopiedLooks } from './read-text-box-copy';
import { readFileShape } from './shape-paths';
import type { AddedShapeEntry } from '../added-shape';
import type { CopiedLook } from '../text-box-copy';
import type { HeaderFooterId, ShownHeaderFooter } from '../header-footer';
import type { PageShrink } from '../page-scale';
import type { ShownWatermark } from '../watermark';
import {
  headerFooterFacesWanted,
  type HeaderFootersShown,
  type PaginationAsked,
} from './drawn-header-footers';
import type { BoxFaceRack } from './box-face-rack';
import type { EmbeddedFiles } from '../embedded-file';
import type { PageField } from '../file-field';
import type { PageTags } from '../page-tags';
import type { PagePictureBytes, PagePictures } from '../page-pictures';
import { readObjectPicture, readPagePictures, type PictureLimits } from './read-pictures';
import { heldObjectEdits, readPageObjects } from './drawn-object-edits';
import type { AddedObjectEdit, ObjectEdit, PageObjects } from '../page-objects';
import { readPageRules } from './read-rules';
import { readTextLook } from './read-text-look';
import type { TextLook } from '../text-look';
import type { PageRules } from '../page-rules';
import type { PageText } from '../page-text';
import { darkened, pagePlace } from './dark-step';
import { drawPage, drawShrunkPage, drawTile, pageMatrix } from './draw-page';
import { readDocument, readPages } from './read-document';
import { readEmbeddedFile, readEmbeddedFiles } from './read-embedded-files';
import { readFields } from './read-fields';
import { reckonFieldValues, showFieldValues, type FieldsShown } from './show-fields';
import type { FieldValue } from '../field-value';
import { readMarks } from './read-marks';
import { readHeadings } from './read-headings';
import { readLinks, readOutline } from './read-outline';
import { readSignatures, type SignatureHeld } from './read-signatures';
import { readPageTags, type TagLimits } from './read-tags';
import { readPageText, selectText } from './read-text';
import { readPageScan } from './page-scan-read';
import type { PageScan } from '../page-scan';
import { readTextBoxes } from './read-text-boxes';
import type { PageTextBoxes } from '../text-boxes';
import type { PageClaims } from '../text-box-grouping';
import { ReaderFile, type Clamped, type DarkStep, type Pdfium } from './reader-file';
import { readPlaces } from './read-places';
import type { PlacesRead } from '../named-place';

export type { Pdfium } from './reader-file';

/** The pages as they now stand, and how many of them were shown within another crop box than before. */
export type PagesArranged = { readonly pages: PageInfo[]; readonly cropped: number };

// FPDF_GetLastError's answers.
const ERROR_PASSWORD = 4;
const ERROR_SECURITY = 5;
// A file encrypted to certificates names this handler (opening.md "Refusals").
const CERTIFICATE_HANDLER = new TextEncoder().encode('/Adobe.PubSec');

// A Worker compiles nothing (worker-reader.ts), and its types say so to the api, which reads this file's.
const compiler = WebAssembly as unknown as {
  compile(binary: ArrayBuffer | Uint8Array): Promise<WebAssembly.Module>;
};

/** The reader, started once from its WebAssembly binary. */
export async function startReader(wasm: ArrayBuffer | Uint8Array): Promise<Pdfium> {
  // Loaded here, not at the top: a host that never starts the reader never resolves it (the CLI, cli.md CLI54).
  const { init } = await import('@embedpdf/pdfium');
  return startWithin(init, await compiler.compile(wasm), PDF_WORKER_MAX_BYTES);
}

function holds(bytes: Uint8Array, needle: Uint8Array): boolean {
  outer: for (let at = bytes.length - needle.length; at >= 0; at -= 1) {
    for (let n = 0; n < needle.length; n += 1) if (bytes[at + n] !== needle[n]) continue outer;
    return true;
  }
  return false;
}

function refusalOf(error: number, bytes: Uint8Array): PdfRefusal {
  if (error !== ERROR_SECURITY) return 'pdf_damaged';
  return holds(bytes, CERTIFICATE_HANDLER) ? 'pdf_certificate_protected' : 'pdf_rights_protected';
}

/** One open PDF: everything the engine reads of it. Each part is read by its own file beside this one. */
export class PdfReader {
  private readonly file: ReaderFile;
  /** The faces a text box's characters its file's fonts lack are set in (editing-text.md "Missing glyphs"). */
  private faces: BoxFaceRack | null = null;
  /** Each page's own turn, as the file opened with it, by name: a page no turn names stands at it. */
  private ownTurns = new Map<PageName, PageInfo['rotation']>();
  /** The sheet and the box each page cropped or resized here was shown with as it was first changed, by name: its own. */
  private ownBoxes = new Map<PageName, { readonly sheet: Box; readonly crop: Box }>();
  /** The sheet and crop box each page changed here is shown with now, by name. */
  private boxesShown = new Map<PageName, { readonly sheet: Box; readonly crop: Box }>();

  constructor(pdfium: Pdfium) {
    this.file = new ReaderFile(pdfium);
  }

  /**
   * Opens the bytes, with the password given; none is the empty one, which opens a file that asks for none. `names`:
   * the inserted pages' names by their object numbers, where the bytes hold any (organising-pages.md "In the file").
   */
  open(
    bytes: Uint8Array,
    password = '',
    names: ReadonlyMap<number, PageName> = new Map(),
  ): PdfOpened {
    const { file } = this;
    try {
      if (!file.load(bytes, password)) {
        const error = file.p.FPDF_GetLastError();
        file.close();
        if (error === ERROR_PASSWORD) return { ok: false, needsPassword: true };
        return { ok: false, refusal: refusalOf(error, bytes) };
      }
      file.count = file.p.FPDF_GetPageCount(file.doc);
      file.names = names;
      if (file.count <= 0) {
        file.close();
        return { ok: false, refusal: 'pdf_newer' };
      }
      const pages = readPages(file);
      this.ownTurns = new Map(pages.map(({ name, rotation }) => [name, rotation]));
      this.ownBoxes = new Map();
      this.boxesShown = new Map();
      return { ok: true, pages, document: readDocument(file) };
    } catch {
      // A trap inside the reader: it is ended here, and a fresh one serves the next file.
      file.forget();
      return { ok: false, refusal: 'pdf_stopped' };
    }
  }

  /**
   * The pages put in `order`, by name (organising-pages.md "Moving and duplicating"): each moved within the open file,
   * so every page is read and drawn by its place in the order from now on. A page the order leaves out is deleted
   * ("Deleting, extracting and replacing"): it stands hidden after the pages shown, never read or drawn, until an order
   * names it again. Each page shown stands at its turn and within its crop box in `standing`, or its own where none
   * is given ("Rotating, cropping and resizing"). The pages as they now stand; null where `order` is empty, names a
   * page twice or a page the file does not have, or the reader fails.
   */
  arrange(order: readonly PageName[], standing: PagesStanding = {}): PagesArranged | null {
    const turns: ReadonlyMap<PageName, PageInfo['rotation']> = standing.turns ?? new Map();
    const { file } = this;
    if (!file.doc) return null;
    const { p } = file;
    // Every page of the open file, the hidden ones after those shown.
    const now = Array.from({ length: p.FPDF_GetPageCount(file.doc) }, (_, index) =>
      file.pageName(index),
    );
    const held = new Set(now);
    if (order.length === 0 || new Set(order).size !== order.length) return null;
    if (order.some((name) => !held.has(name))) return null;
    const one = file.alloc(4);
    try {
      let moved = 0;
      for (let to = 0; to < order.length; to += 1) {
        if (now[to] === order[to]) continue;
        const from = now.indexOf(order[to]!, to);
        file.runtime.setValue(one, from, 'i32');
        // Taken out, then put in at `to`: every page before `to` already stands in its place.
        if (!p.FPDF_MovePages(file.doc, one, 1, to)) return null;
        now.splice(to, 0, ...now.splice(from, 1));
        moved += 1;
      }
      let turned = 0;
      order.forEach((name, index) => {
        const wanted = turns.get(name) ?? this.ownTurns.get(name) ?? 0;
        if (p.EPDF_GetPageRotationByIndex(file.doc, index) * 90 === wanted) return;
        const page = p.FPDF_LoadPage(file.doc, index);
        if (!page) return;
        p.FPDFPage_SetRotation(page, wanted / 90);
        p.FPDF_ClosePage(page);
        turned += 1;
      });
      const counted = file.count;
      file.count = order.length;
      const cropped = this.crop(order, standing.sheets ?? new Map(), standing.crops ?? new Map());
      if (moved > 0 || turned > 0 || cropped > 0 || counted !== order.length) file.forgetPlaces();
      return { pages: readPages(file), cropped };
    } catch {
      file.forget();
      return null;
    } finally {
      if (file.doc) file.free(one);
    }
  }

  /**
   * Shows each page of `order` on its sheet in `sheets` and within its crop box in `crops`, or its own where they
   * name none; answers how many changed. A page's own are those it was shown with as it was first changed here.
   */
  private crop(
    order: readonly PageName[],
    sheets: ReadonlyMap<PageName, Box>,
    crops: ReadonlyMap<PageName, Box>,
  ): number {
    const { file } = this;
    let cropped = 0;
    order.forEach((name, index) => {
      const own = this.ownBoxes.get(name);
      if (!own && !sheets.has(name) && !crops.has(name)) return;
      file.withPage(index, (page) => {
        const read = own ? null : sheetOf(file, page);
        const mine = own ?? (read ? { sheet: read.sheet, crop: read.shown } : null);
        if (!mine) return;
        this.ownBoxes.set(name, mine);
        // A crop box set here stands within the sheet set here; a page resized alone is shown whole on its new sheet.
        const sheet = sheets.get(name) ?? mine.sheet;
        const wanted = { sheet, crop: crops.get(name) ?? (sheets.has(name) ? sheet : mine.crop) };
        const now = this.boxesShown.get(name) ?? mine;
        if (PageBoxes.same(now.sheet, wanted.sheet) && PageBoxes.same(now.crop, wanted.crop))
          return;
        setMediaBox(file, page, wanted.sheet);
        setCropBox(file, page, wanted.crop);
        this.boxesShown.set(name, wanted);
        cropped += 1;
      });
    });
    return cropped;
  }

  /** Each page judged as a scan, by its place; null for a place with no page. */
  pageScans(indexes: readonly number[]): (PageScan | null)[] {
    return indexes.map((index) => readPageScan(this.file, index));
  }

  /** Each page's boxes as shown, by its place; null for a place with no page. */
  pageBoxes(indexes: readonly number[]): (PageBoxesRead | null)[] {
    return indexes.map((index) =>
      this.file.withPage(index, (page) => readPageBoxes(this.file, page)),
    );
  }

  /** The bounds of what is drawn on each page's sheet, by its place; null for a page with nothing drawn, or none. */
  whiteMargins(indexes: readonly number[]): { bounds: (Box | null)[]; blank: number } {
    let blank = 0;
    const bounds = indexes.map((index) => {
      const found = whiteMarginsOf(this.file, index);
      if (found === null) blank += 1;
      return found ?? null;
    });
    return { bounds, blank };
  }

  /** The file's own marks its pages are drawn without from now on, by id, or every one but its fields and links; none
   *  again once another file opens. */
  hideMarks(ids: readonly string[], every = false): void {
    this.file.marksHidden = new Set(ids);
    this.file.everyMarkHidden = every;
  }

  /** Sets text boxes' missing characters in the faces `rack` reads. */
  useFaces(rack: BoxFaceRack): void {
    this.faces = rack;
  }

  /** The face files the edits' characters ask for that are not read yet; none without faces. */
  boxFacesWanted(edits: readonly TextBoxEdit[]): ReadonlySet<string> {
    return this.faces ? boxFaceNeeds(this.file, edits, this.faces).wanted : new Set();
  }

  /**
   * The header and footer sets and the watermarks drawn into its pages from now on (document-tools.md "A set", "A
   * watermark"), each page numbered by its place among the pages shown; the file's own `hidden` drawn without, and
   * another program's of the kinds hidden. Laid out as each page is drawn.
   */
  showHeaderFooters(asked: PaginationAsked): void {
    const { sets, watermarks, backgrounds, hidden, othersHidden } = asked;
    this.file.headerFooters =
      sets.length + watermarks.length + backgrounds.length + hidden.size + othersHidden.size > 0
        ? this.#headerFooters(asked)
        : null;
    this.file.headerFooterHeld.clear();
    this.file.artifactsUnmatched.clear();
    // A sheet not made is tried again: its file may be handed in now.
    for (const [key, sheet] of this.file.watermarkSheets)
      if (!sheet) this.file.watermarkSheets.delete(key);
  }

  /**
   * The lines drawing the sets and watermarks gave since last asked, once each, for the engine to log: another
   * program's artifacts unmatched, and the watermarks' sheets not made, by why.
   */
  takePaginationLines(): string[] {
    const { file } = this;
    const lines: string[] = [];
    if (file.sourcesMissing > 0)
      lines.push(`[pdf] watermark-sources-missing count=${file.sourcesMissing}`);
    for (const reason of file.sheetsRefused)
      lines.push(`[pdf] watermark-source-refused reason=${reason}`);
    file.sourcesMissing = 0;
    file.sheetsRefused = [];
    for (const [index, line] of this.file.artifactsUnmatched)
      if (line !== null) {
        lines.push(line);
        this.file.artifactsUnmatched.set(index, null);
      }
    return lines;
  }

  /** The face files the sets' and watermarks' characters ask for that are not read yet; none without faces. */
  headerFooterFacesWanted(
    sets: readonly ShownHeaderFooter[],
    watermarks: readonly ShownWatermark[] = [],
  ): ReadonlySet<string> {
    if (!this.faces || sets.length + watermarks.length === 0) return new Set();
    const asked: PaginationAsked = {
      sets,
      watermarks,
      hidden: new Set(),
      othersHidden: new Set(),
      others: new Map(),
      sources: new Map(),
      backgrounds: [],
    };
    return headerFooterFacesWanted(this.file, this.#headerFooters(asked), this.faces);
  }

  #headerFooters(asked: PaginationAsked): HeaderFootersShown {
    const { file } = this;
    return {
      ...asked,
      numberOf: (index) =>
        Number.isInteger(index) && index >= 0 && index < file.count
          ? { page: index + 1, pages: file.count }
          : null,
      supply: this.faces ? { rack: this.faces } : null,
    };
  }

  /**
   * The text boxes typed in, laid out and drawn into its pages from now on (editing-text.md "Typing"); each laid out,
   * null for one whose page or fragments are not there.
   */
  showTextEdits(edits: readonly TextBoxEdit[]): (TextBoxLaidOut | null)[] {
    const held = new Map<number, HeldTextEdit[]>();
    this.file.textEdits = new Map();
    const supply = this.faces ? { rack: this.faces } : null;
    const laid = edits.map((edit) => {
      const lay = layTextEdit(this.file, edit, supply);
      if (!lay) return null;
      const list = held.get(edit.page);
      if (list) list.push(lay.held);
      else held.set(edit.page, [lay.held]);
      return lay.laidOut;
    });
    this.file.textEdits = held;
    return laid;
  }

  /** A box laid out as it would be typed in, nothing drawn; null where its page or fragments are not there. */
  layTextBox(edit: TextBoxEdit): TextBoxLaidOut | null {
    return layTextEdit(this.file, edit, this.faces ? { rack: this.faces } : null)?.laidOut ?? null;
  }

  /** Each look the words of a box laid out as `laid` are in, for a copy of it; null where one is not there. */
  copiedLooks(edit: TextBoxEdit, laid: TextBoxLaidOut): ReadonlyMap<number, CopiedLook> | null {
    return readCopiedLooks(this.file, edit, laid);
  }

  /**
   * Shows the values filled in the form its pages are drawn with, its calculations run in `order` (the order asked,
   * where the file gives one or one is set; else the form's).
   */
  showFieldValues(
    values: readonly FieldValue[],
    order: CalculationOrderAsked | null = null,
  ): FieldsShown {
    return showFieldValues(this.file, values, order);
  }

  /** What the form's calculations come to over the values given, nothing drawn; with each field's behaviour. */
  reckonFieldValues(values: readonly FieldValue[], order: CalculationOrderAsked | null = null) {
    return reckonFieldValues(this.file, values, order);
  }

  drawPage(
    index: number,
    scale: number,
    ceiling?: number,
    turns: PageTurns = 0,
    look: PageLook = 'paper',
  ): PageBitmap | null {
    const { file } = this;
    if (look === 'print') {
      file.drawIntent = 'print';
      try {
        return drawPage(file, index, scale, ceiling, turns, true);
      } finally {
        file.drawIntent = 'screen';
      }
    }
    const drawn = drawPage(file, index, scale, ceiling, turns);
    if (!drawn || look === 'paper') return drawn;
    return darkened(file, index, drawn, pagePlace(file, index, turns, drawn.width));
  }

  /** The page on paper, all on it shrunk but what the set `set` draws. */
  drawShrunkPage(
    index: number,
    scale: number,
    set: HeaderFooterId,
    shrink: PageShrink,
  ): PageBitmap | null {
    return drawShrunkPage(this.file, index, scale, set, shrink);
  }

  drawTile(
    index: number,
    scale: number,
    turns: PageTurns,
    rect: TileRect,
    look: PageLook = 'paper',
  ): PageBitmap | null {
    const { file } = this;
    const drawn = drawTile(file, index, scale, turns, rect);
    if (!drawn || look !== 'dark') return drawn;
    const place = {
      factor: scale,
      x: Math.max(0, Math.floor(rect.x)),
      y: Math.max(0, Math.floor(rect.y)),
    };
    return darkened(file, index, drawn, place);
  }

  /** What the last Dark pages step took, once: the engine logs it. */
  takeDarkStep(): DarkStep | null {
    const step = this.file.darkStep;
    this.file.darkStep = null;
    return step;
  }

  pageMatrix(index: number, turns: PageTurns = 0): PageMatrix | null {
    return pageMatrix(this.file, index, turns);
  }

  outline(most?: number): Outline {
    return readOutline(this.file, most);
  }

  /** The file's headings, by its tags or the sizes of its text (document-tools.md "Making bookmarks from headings"). */
  headings(): HeadingsRead {
    return readHeadings(this.file);
  }

  /** The file's named places (objects.md "Named places"), at most `most`. */
  places(most?: number): PlacesRead {
    const { places, cut, skipped } = readPlaces(this.file, most);
    return { places, cut, skipped };
  }

  links(index: number, most?: number): readonly PageLink[] {
    return readLinks(this.file, index, most);
  }

  pageText(index: number, most?: number): PageText | null {
    return readPageText(this.file, index, most);
  }

  pageTags(index: number, limits?: TagLimits): PageTags | null {
    return readPageTags(this.file, index, limits);
  }

  pagePictures(index: number, limits?: PictureLimits): PagePictures | null {
    return readPagePictures(this.file, index, limits);
  }

  /** The page's pictures and shapes as Editing reaches them (objects.md "Selecting"). */
  pageObjects(index: number, most?: number): PageObjects | null {
    return readPageObjects(this.file, index, most);
  }

  /**
   * The pictures and shapes placed, described, replaced or deleted, and the pictures added, drawn into its pages from
   * now on (objects.md "Placing", "Pictures"), each picture from the bytes handed in by its key.
   */
  showObjectEdits(
    edits: readonly ObjectEdit[],
    added: readonly AddedObjectEdit[] = [],
    pictures: ReadonlyMap<string, Uint8Array> = this.file.objectPictures,
  ): void {
    this.file.objectEdits = heldObjectEdits(edits);
    this.file.addedObjects = heldObjectEdits(added);
    this.file.objectPictures = pictures;
  }

  /** One picture of a page's own content, as the file holds it (objects.md "Pictures": Save picture). */
  objectPicture(index: number, object: number): PagePictureBytes | null {
    return readObjectPicture(this.file, index, object);
  }

  /** One shape of a page's own content, as a copy of it holds it (objects.md "Shapes": A shape of the file's own). */
  objectShape(index: number, object: number): AddedShapeEntry | null {
    return readFileShape(this.file, index, object);
  }

  pageRules(index: number, most?: number): PageRules | null {
    return readPageRules(this.file, index, most);
  }

  pageTextBoxes(index: number, claims: PageClaims = [], most?: number): PageTextBoxes | null {
    return readTextBoxes(this.file, index, claims, most);
  }

  textLookAt(index: number, at: PagePoint): TextLook | null {
    return readTextLook(this.file, index, at);
  }

  selectText(index: number, from: PagePoint, to: PagePoint): TextSelection | null {
    return selectText(this.file, index, from, to);
  }

  fileMarks(index: number, most?: number): readonly FileMark[] {
    return readMarks(this.file, index, most);
  }

  fields(index: number, most?: number): readonly PageField[] {
    return readFields(this.file, index, most);
  }

  signatures(most?: number, mostBytes?: number): SignatureHeld[] {
    return readSignatures(this.file, most, mostBytes);
  }

  embeddedFiles(most?: number): EmbeddedFiles {
    return readEmbeddedFiles(this.file, most);
  }

  embeddedFile(at: number, most?: number): EmbeddedFileRead {
    return readEmbeddedFile(this.file, at, most);
  }

  /** What was held back of the file since this was last asked (security.md "The boundary"). */
  takeClamped(): ReadonlyMap<Clamped, number> {
    return this.file.takeClamped();
  }

  /** The bytes of memory the reader holds: its heap, which grows and never shrinks. */
  heldBytes(): number {
    return this.file.heap.length;
  }

  /** How many pages the open file has; 0 when none is open. */
  pageCount(): number {
    return this.file.count;
  }

  close(): void {
    this.file.close();
  }
}
