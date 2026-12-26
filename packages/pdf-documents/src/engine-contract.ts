// The one interface a PDF is read, drawn and written through (docs/specs/035-pdf-documents/security.md "The
// boundary", opening.md "What is read", saving.md): the surface, the api and the CLI speak only this, never the
// library beneath it. Every value that crosses it is typed and bounded; nothing of a file crosses as markup.
import type { CommentsLeft } from './comments-taken';
import type { PageTabs } from './field-tab-order';
import type { FaceStyle, GlyphAnswer } from './box-faces';
import type { LinkLook } from './link-look';
import type { AddedTextBoxLook } from './added-text-box';
import type { BoxLayout } from './box-layout';
import type { TextBoxShape } from './text-box-shape';
import type { BoxText } from './box-text';
import type { BoxFormat } from './text-format';
import type { CommentsExported, CommentsFileFormat, CommentsImported } from './comments-file';
import type { EmbeddedFiles } from './embedded-file';
import type { FileThread } from './file-threads';
import type { FieldValue } from './field-value';
import type { CalculatedField } from './field-calculation-order';
import type { AddedObjectEdit, ObjectEdit, PageObjects } from './page-objects';
import type { PageField } from './file-field';
import type { FileSignature, SignatureCheck } from './file-signature';
import type { LaterChanges } from './later-changes';
import type { LinkTarget } from './link-target';
import type { PlacesRead } from './named-place';
import type { Box, Mark, Quad } from './mark';
import type { PageName } from './page-name';
import type { PageLabelPlace } from './page-labels';
import type { PropertiesRead } from './document-properties';
import type { HeadingsRead } from './bookmark-headings';
import type { PdfFontsRead } from './file-fonts';
import type { PdfSizeRead } from './file-size';
import type { PdfSecurityRead } from './file-security';
import type { PdfXmpRead } from './xmp-tree';
import type { InitialView } from './initial-view';
import type { BookmarkId, BookmarkLook } from './bookmarks';
import type { HeaderFooterId, HeaderFootersRead, ShownHeaderFooter } from './header-footer';
import type { ShownWatermark, WatermarksRead } from './watermark';
import type { BackgroundsRead, ShownBackground } from './background';
import type { InsertedPage } from './page-order';
import type { PageContent } from './page-content';
import type { BuiltField, BuiltFieldId } from './built-field';
import type { FileFieldChange, FileFieldPlaceId } from './file-field-change';
import type { FileFieldProperties } from './file-field-options';
import type { PageText } from './page-text';
import type { PageTags } from './page-tags';
import type { PagePictureBytes, PagePictures } from './page-pictures';
import type { PageRules } from './page-rules';
import type { TextLook } from './text-look';
import type { CopiedTextBox } from './text-box-copy';
import type { AddedShapeEntry } from './added-shape';
import type { PageTextBoxes } from './text-boxes';
import type { PageClaims } from './text-box-grouping';
import type { PdfPermissions } from './permissions';
import type { ReduceSettings } from './reduce-settings';
import type { PdfProtectionRead, ProtectionSettings, ProtectWritten } from './protection';
import type {
  HiddenFound,
  HiddenRemoval,
  HiddenRemovalRefusal,
  HiddenRemoved,
} from './hidden-information';
import type { RedactionsApplied } from './redactions-applied';
import type { PdfComparison } from './compare-texts';
import type { ComparedObjects } from './compare-objects';
import type { PageScan } from './page-scan';
import type { PageScaled, PageShrink } from './page-scale';

/** A named reason a PDF is not opened (opening.md "Refusals"). */
export type PdfRefusal =
  | 'pdf_damaged'
  | 'pdf_newer'
  | 'pdf_certificate_protected'
  | 'pdf_rights_protected'
  | 'pdf_stopped';

/**
 * Page space to view space as `[a, b, c, d, e, f]`: `x' = a·x + c·y + e`, `y' = b·x + d·y + f`. View space is the
 * page as shown at 72 dpi, its rotation applied, its origin the top left corner, y running down.
 */
export type PageMatrix = readonly [number, number, number, number, number, number];

export type PageInfo = {
  readonly name: PageName;
  /** The page as shown, its rotation applied, in points. */
  readonly width: number;
  readonly height: number;
  /** How far the file turns the page, clockwise, in degrees: 0, 90, 180 or 270. */
  readonly rotation: 0 | 90 | 180 | 270;
  /** The label the file gives the page ("iv", "A-3"), or null where it gives none. */
  readonly label: string | null;
};

/** The file's own properties, as text (opening.md "What is read": Metadata); empty where the file names none. */
export type PdfProperties = {
  readonly title: string;
  readonly author: string;
  readonly subject: string;
  readonly keywords: string;
  readonly creator: string;
  readonly producer: string;
  /** The dates as the file writes them (`D:20261121140203Z`). */
  readonly created: string;
  readonly modified: string;
};

/** The file's properties as Properties shows them (document-tools.md "Description"), read with the writer. */
export type PdfPropertiesRead = PropertiesRead & {
  /** The program that made it, the producer, and the dates as written (a PDF date, or an XMP date); empty where none. */
  readonly creator: string;
  readonly producer: string;
  readonly created: string;
  readonly modified: string;
  /** Whether it is tagged: marked, with a structure tree. */
  readonly tagged: boolean;
  /** The conformance claims its XMP metadata makes, as "PDF/A-2b". */
  readonly conformance: readonly string[];
  /** Whether it is linearised ("Fast web view"). */
  readonly linearised: boolean;
  /** Its XMP metadata: none, read, or there but not read (too large, not UTF-8, no XMP). */
  readonly xmp: 'none' | 'read' | 'unreadable';
  /** The initial view it opens with (document-tools.md "Initial view"). */
  readonly initialView: InitialView;
};

/** What a file says of itself, read before any page is drawn. */
export type PdfDocumentInfo = {
  /** The PDF version the file names, as "1.7"; null where it names none. */
  readonly version: string | null;
  /** Whether the file is encrypted: by an open password, a permissions password, or both. */
  readonly encrypted: boolean;
  /** What its permissions ask, for the password it was opened with. */
  readonly permissions: PdfPermissions;
  readonly properties: PdfProperties;
  /** Whether it carries a structure tree (accessibility.md). */
  readonly tagged: boolean;
  /** Its interactive form: none, fields, or an XFA form (fields.md "XFA"). */
  readonly form: 'none' | 'fields' | 'xfa';
  /** How many scripts it names for the document as a whole; none is ever run (security.md "Scripts"). */
  readonly scripts: number;
};

export type PdfOpened =
  | { readonly ok: true; readonly pages: readonly PageInfo[]; readonly document: PdfDocumentInfo }
  /**
   * An open password is asked, never a refusal (opening.md "Passwords"); `wrong`: the one given did not open it. The
   * engine holds the file meanwhile, and `unlock` gives it the password.
   */
  | { readonly ok: false; readonly needsPassword: true; readonly wrong?: true }
  | { readonly ok: false; readonly needsPassword?: false; readonly refusal: PdfRefusal };

/** How far a page is drawn turned, in quarters clockwise: Rotate view (reading-surface.md "The pages"). */
export type PageTurns = 0 | 1 | 2 | 3;

/**
 * How a page is shown: as the file says, one person's Dark pages (dark-pages.md), or as it prints, on paper with what
 * shows only when printing (files-print-and-sync.md "Printing"; document-tools.md "A watermark").
 */
export type PageLook = 'paper' | 'dark' | 'print';

/** A part of a page in pixels of the whole page drawn at a scale and a turn: its left, its top and its size. */
export type TileRect = {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
};

/** A page drawn: RGBA, four bytes a pixel, row by row. */
export type PageBitmap = {
  readonly width: number;
  readonly height: number;
  readonly rgba: Uint8ClampedArray<ArrayBuffer>;
  /** Page space to view space for this page, as drawn (turned too); marks are placed and drawn through it. */
  readonly toView: PageMatrix;
};

/** A bookmark: an entry of the file's outline (document-tools.md "Bookmarks"). */
export type OutlineItem = {
  readonly title: string;
  /** How deep it is nested: 0 at the top. The outline is a list in reading order. */
  readonly depth: number;
  /** Where it leads; null where the file names nowhere a reader can go. */
  readonly target: LinkTarget | null;
  /** The stored file's bookmark it is, by its object number; none where it is not changed here (document-tools.md). */
  readonly id?: BookmarkId | null;
  /** Its look, as the stored file's bookmark of that id gives it; plain where none is read. */
  readonly look?: BookmarkLook;
};

export type Outline = {
  readonly items: readonly OutlineItem[];
  /** Whether the file holds more bookmarks than were read (`PDF_OUTLINE_MAX_ITEMS`). */
  readonly cut: boolean;
};

/**
 * What a file is shown and written with besides its own pages (organising-pages.md "In the file"): every inserted page,
 * each after the page it copies, and the content each replaced page takes, by page name.
 */
export type PagesToWrite = {
  readonly inserted?: readonly InsertedPage[];
  readonly replaced?: ReadonlyMap<PageName, PageContent>;
  /**
   * The fields built in Editing, by id, written after the pages: only the file shown takes them here, a bake writing
   * them in a stage of its own (building-fields.md "In the file").
   */
  readonly builtFields?: ReadonlyMap<BuiltFieldId, BuiltField>;
  /** What was changed of the file's own fields, by place, written onto them (building-fields.md "A field of the file"). */
  readonly fileFields?: ReadonlyMap<FileFieldPlaceId, FileFieldChange>;
  /** The places of the file's own fields deleted, taken out of it (building-fields.md "A field of the file"). */
  readonly fileFieldsRemoved?: ReadonlySet<FileFieldPlaceId>;
  /** Each page's tab order set while fields are built: the fields read in it, the file shown left as it is. */
  readonly tabs?: ReadonlyMap<PageName, PageTabs>;
  /** The calculation order set while fields are built: the values shown reckoned in it, the file shown as it is. */
  readonly calculationOrder?: readonly string[] | null;
};

/**
 * How the pages shown stand where the live changes say (organising-pages.md "Rotating, cropping and resizing"): each
 * page's turn, sheet and crop box, by name; a page neither names stands as the file has it.
 */
export type PagesStanding = {
  readonly turns?: ReadonlyMap<PageName, PageInfo['rotation']>;
  /** Each page's sheet, its media box, set by a resize. */
  readonly sheets?: ReadonlyMap<PageName, Box>;
  readonly crops?: ReadonlyMap<PageName, Box>;
};

/**
 * A page's boxes as it is shown, in points in its own space (organising-pages.md "Rotating, cropping and resizing"):
 * its sheet (the media box, inherited or not), the crop box it is shown within, cut to the sheet, and the file's own
 * trim, bleed and art boxes, null where the page has none.
 */
export type PageBoxesRead = {
  readonly media: Box;
  readonly crop: Box;
  readonly trim: Box | null;
  readonly bleed: Box | null;
  readonly art: Box | null;
};

/** What leads to some pages: the file's bookmarks counted, and its links on the other pages by their page and id. */
export type PagesPointedAt = {
  readonly bookmarks: number;
  readonly links: readonly { readonly page: PageName; readonly id: string | null }[];
};

/** A link on a page: its box in page space as left, bottom, right, top, and where it leads. */
export type PageLink = {
  /**
   * Its name, as a mark's: its `NM`, else `o:<object number>` (objects.md "Links"); null where the reader reaches no
   * annotation for it, and it is followed but never changed.
   */
  readonly id: string | null;
  readonly rect: readonly [number, number, number, number];
  readonly target: LinkTarget;
  /** Its look as read (objects.md "Links": Its look as read); null where invisible. */
  readonly look: LinkLook | null;
  /** Whether the file sets its Locked flag. */
  readonly locked: boolean;
  /** Whether the file holds an appearance for it, which the page draws itself. */
  readonly drawn: boolean;
};

/** A point in page space. */
export type PagePoint = { readonly x: number; readonly y: number };

/** The text between two points of a page, with the quadrilaterals of the glyphs it covers, in page space. */
export type TextSelection = { readonly text: string; readonly quads: readonly Quad[] };

/** A mark the file itself holds, as the file says it (marks.md "In the file", comments.md "In the file"). */
export type FileMark = {
  /** Its `NM` where it has one, else `o:<object number>`. */
  readonly id: string;
  /** The file's own word for it, in lower case (`highlight`, `text`, `ink`). */
  readonly subtype: string;
  /** Its box in page space: left, bottom, right, top. */
  readonly rect: readonly [number, number, number, number];
  /** The glyphs a text mark covers; none for every other kind. */
  readonly quads: readonly Quad[];
  /** `#rrggbb`; null where the file names no colour. */
  readonly colour: string | null;
  /** 0 to 1; 1 where the file names none. */
  readonly opacity: number;
  /** The name the file gives as its author. A file can say any name: it is never a LiveDoc person's. */
  readonly author: string;
  /** Its words: the first comment of its thread, or a Text mark's text. */
  readonly words: string;
  /** The short label its maker gave it; empty where there is none. */
  readonly subject: string;
  /** The dates as the file writes them (`D:20261121140203Z`); empty where it gives none. */
  readonly created: string;
  readonly modified: string;
  /** The mark it answers, by id, and whether it is grouped with it rather than a reply; null for a mark of its own. */
  readonly answers: { readonly mark: string; readonly grouped: boolean } | null;
  /** A state reply's state (`Review`, `Accepted`); null for every other mark. */
  readonly state: { readonly model: string; readonly state: string } | null;
  /**
   * The mark as LiveDoc reads it, so it is changed as a mark made here is; null where LiveDoc cannot read it as one
   * (marks.md "Changing a mark": a file's mark as LiveDoc reads it).
   */
  readonly mark: Mark | null;
};

/** An embedded file read out of the PDF to be saved or opened (reading-surface.md "Embedded files"). */
export type EmbeddedFileRead =
  | { readonly ok: true; readonly bytes: Uint8Array<ArrayBuffer> }
  /** `too_large`: past PDF_EMBEDDED_FILE_MAX_BYTES, as the PDF says or as read; `unreadable`: no such file, or none. */
  | { readonly ok: false; readonly refusal: 'too_large' | 'unreadable' };

/** A PDF layer: optional content a file shows or hides (reading-surface.md "The left panel"). */
export type PdfLayer = {
  /** `o:<object number>`. */
  readonly id: string;
  readonly name: string;
  /** Whether the file shows it as it opens. */
  readonly visible: boolean;
  /** Whether the file asks that its state is not changed. */
  readonly locked: boolean;
};

/**
 * Why a bake was not handed out (saving.md "The validators' claim", "Addition or rewrite"; marks.md "Loading": a mark
 * face did not load).
 */
export type BakeRefusal =
  | 'cannot-append'
  | 'reopen'
  | 'unreadable'
  | 'faces-unavailable'
  | 'pictures-unavailable'
  /** The changes hold an edited text box and the runtime has no reader to write it (editing-text.md "In the file"). */
  | 'rewrite-unavailable'
  /** A page regenerated for an edited text box failed a guard (editing-text.md "Guards"): `guard` names it. */
  | 'edit-guard';

/** The page a guard refused a bake for, from 1, and which guard failed (editing-text.md "Guards"). */
export type BakeGuard = {
  readonly page: number;
  readonly reason: 'pixels' | 'colours' | 'readback';
};

/**
 * How a bake is made: `recognised` false leaves the recognised words out (scans.md "Writing it into the file");
 * `unclaimed` takes the conformance claims out of a file nobody changed too, for a signature to be appended to it
 * (saving.md "Conformance claims").
 */
export type BakeOptions = { readonly recognised?: boolean; readonly unclaimed?: boolean };

export type BakeResult =
  | {
      readonly ok: true;
      readonly bytes: Uint8Array<ArrayBuffer>;
      /**
       * `unchanged`: the stored file itself; `addition`: the stored file with one incremental update; `rewrite`:
       * the stored file written anew, with what Reviewing added appended to it.
       */
      readonly kind: 'unchanged' | 'addition' | 'rewrite';
      /** Marks and page turns whose page the stored file does not hold. */
      readonly anchorsLost: number;
      /** Field values the stored file's fields do not take. */
      readonly fieldsLost: number;
      /** The face files text boxes were set in where the file's fonts lack a character (editing-text.md). */
      readonly boxFaces: readonly string[];
    }
  | { readonly ok: false; readonly refusal: BakeRefusal; readonly guard?: BakeGuard };

/** What a flattening writes into the page content (document-tools.md "Flattening"). */
export type FlattenTarget = 'marks' | 'fields' | 'both';

/** Which pages a flattening writes, by place in the order (every one unless given), and whether what does not print
 *  is left as it is. */
export type FlattenOptions = {
  readonly pages?: readonly number[];
  readonly onlyPrinting?: boolean;
};

/** A file with pages' content scaled: how many marks, fields and links moved with it, patterns, and places led anew. */
export type ScaledPages = {
  readonly bytes: Uint8Array<ArrayBuffer>;
  readonly marks: number;
  readonly patterns: number;
  readonly places: number;
};

/** A flattened file, with how many marks were drawn and how many fields flattened. */
export type Flattened = {
  readonly bytes: Uint8Array<ArrayBuffer>;
  readonly marks: number;
  readonly fields: number;
  /** The ids of the marks that left the file, as the reader names them: drawn, or removed as hidden or replies. */
  readonly markIds: readonly string[];
};

/** A file rewritten smaller, with how many duplicate pictures and font files it made one, and pictures it rewrote. */
export type Reduced = {
  readonly bytes: Uint8Array<ArrayBuffer>;
  readonly duplicates: number;
  readonly pictures: number;
  /** What Smallest took away: thumbnails, other programs' private data, unused named destinations. */
  readonly thumbnails: number;
  readonly private: number;
  readonly destinations: number;
  /** Fonts embedded whole that Smallest cut to the glyphs shown. */
  readonly fonts: number;
  /** Fonts every reader has that are no longer embedded. */
  readonly unembedded: number;
  /** What Advanced took away that the file held. */
  readonly removed: readonly ('bookmarks' | 'embeddedFiles' | 'scripts' | 'tags')[];
};

/** A text box typed in (editing-text.md "Typing"): its page, its fragments a line as it was read, and its words now. */
export type TextBoxEdit = {
  readonly page: number;
  readonly lines: readonly (readonly number[])[];
  readonly text: BoxText;
  /** What the box changes of what was measured (editing-text.md "Formatting"). */
  readonly format?: BoxFormat;
  /** An added box's own look (editing-text.md "Boxes as objects": Add): it has no lines, its runs take this look. */
  readonly added?: AddedTextBoxLook;
};

/**
 * Why a file's font is never written with (editing-text.md "Missing glyphs"): its licence flags forbid editing, or it
 * is a Type 3 font, its glyphs drawings with no characters to type.
 */
export type FontLock = 'licence' | 'drawings';

/**
 * A face set in place of a file's font (editing-text.md "Missing glyphs"): the file's font as its name reads, and
 * LiveDoc's family, or null where no face holds them; `lock` where the font is never written with, rather than it
 * having no glyph for them.
 */
export type FontSubstitute = {
  readonly font: string;
  readonly family: string | null;
  readonly lock?: FontLock;
};

/**
 * A family of a page's own fonts as the Font control lists it: its glyph count absent where the file does not embed
 * it, and the weights and slants of its faces, which Bold and Italic look for.
 */
export type PageFontListed = {
  readonly family: string;
  readonly glyphs?: number;
  readonly faces: readonly FaceStyle[];
};

/** A box typed in, laid out against its page's fonts: in its direction's frame, with the characters no font could draw. */
export type TextBoxLaidOut = {
  readonly shape: TextBoxShape;
  readonly layout: BoxLayout;
  /** Characters no font draws, left out. */
  readonly missing: number;
  /** The characters typed that the file's fonts lack, by how each was answered; none where there are none. */
  readonly answered?: Readonly<Partial<Record<GlyphAnswer, number>>>;
  /** The faces set in place of the file's fonts, each pair once. */
  readonly substitutes?: readonly FontSubstitute[];
  /** Each look's own size on the page, in points, by the page object index of its fragment: what a format changes. */
  readonly sizes: Readonly<Record<number, number>>;
  /** Each look's font as the file names it, by the page object index of its fragment: the Font control's own. */
  readonly fonts: Readonly<Record<number, string>>;
  /** Each look's font's own weight and slant, by the page object index of its fragment: what Bold and Italic change. */
  readonly styles: Readonly<Record<number, FaceStyle>>;
  /** The page's own fonts, each family once as the file names it, with its fullest face's glyphs where embedded. */
  readonly pageFonts: readonly PageFontListed[];
  /** Set where the box holds text in a Type 3 font: it is replaced only when asked first. */
  readonly drawings?: true;
};

/**
 * Where the engine writes what it decided (security.md "Logging and telemetry"): a fingerprint made of the engine's
 * own words, counts and names, never of anything a file wrote.
 */
/** A file to combine (organising-pages.md "Combining files"): its bytes, the pages chosen by index, its bookmark's title,
 *  and its password; one `own` is the file this engine has open, or a bake of it, opened with its password. */
export type CombineSource = {
  readonly bytes: Uint8Array;
  readonly pages: readonly number[];
  readonly title: string;
  readonly password: string | null;
  readonly own: boolean;
};

/**
 * What a combine made, counted for its fingerprint; or the file, by its place in the list, it could not combine, null
 * where the engine stopped before it could say.
 */
export type PdfsCombined =
  | {
      readonly ok: true;
      readonly bytes: Uint8Array<ArrayBuffer>;
      readonly pages: number;
      readonly renamed: number;
      readonly bookmarks: number;
    }
  | { readonly ok: false; readonly file: number | null };

/** What a file to combine is: read, with its pages; locked, asking a password; or no PDF the writer can read. */
export type PdfFileFacts =
  | { readonly kind: 'read'; readonly pages: number }
  | { readonly kind: 'locked'; readonly asks: 'open' | 'permissions' }
  | { readonly kind: 'unreadable' };

/** How many pages hold another program's headers and footers, watermarks and backgrounds (document-tools.md). */
export type ArtifactsFound = {
  readonly headers: number;
  readonly watermarks: number;
  readonly backgrounds: number;
};

export type PdfEngineLog = (fingerprint: string) => void;

export type PdfEngine = {
  /** Opens the stored file; whatever was open before is closed. */
  open(bytes: Uint8Array<ArrayBuffer>): Promise<PdfOpened>;
  /**
   * Opens the file the engine holds with a password: the one it asked for, or the permissions password of a file
   * already open, which a wrong one leaves open as it was. The password stays in the engine for as long as the file
   * is open, for a bake, and nowhere else (opening.md "Passwords").
   */
  unlock(password: string): Promise<PdfOpened>;
  /**
   * The open file's pages put in `order`, by name (organising-pages.md "Together"): every page is read and drawn by
   * its place in the order from then on, by every reader of the file; a page `order` leaves out is deleted, never read
   * or drawn until an order names it again. The pages as they now stand; null where `order` is empty, names a page
   * twice or a page the file does not have. Each page shown stands at its turn and within its crop box in `standing`
   * (organising-pages.md "Rotating, cropping and resizing"), the file's own where none is given. `written`: every inserted
   * page, each after the page it copies (live-editing-and-storage.md "The layout": An inserted page), and each replaced
   * page's content; the file is shown with each inserted page written in at its end, so `order` may name them, and
   * each replaced page drawn anew. `files`: the PDFs and pictures those pages take, by blob key, kept with those
   * handed before while the file is open (organising-pages.md "In the file").
   */
  arrangePages(
    order: readonly PageName[],
    standing?: PagesStanding,
    written?: PagesToWrite,
    files?: ReadonlyMap<string, Uint8Array>,
  ): Promise<readonly PageInfo[] | null>;
  /**
   * The pages at those places judged as scans (scans.md "Knowing a scanned page"); null for a place with no page.
   */
  pageScans(indexes: readonly number[]): Promise<readonly (PageScan | null)[]>;
  /** The boxes of the pages at those places, as shown; null for a place with no page. */
  pageBoxes(indexes: readonly number[]): Promise<readonly (PageBoxesRead | null)[]>;
  /**
   * The bounds of what is drawn on the sheet of each page at those places, the file's own marks included, in points in
   * its own space (organising-pages.md "Rotating, cropping and resizing": Remove white margins); null for a page with
   * nothing drawn, or a place with no page.
   */
  whiteMargins(indexes: readonly number[]): Promise<readonly (Box | null)[]>;
  /**
   * What of the file leads to the pages named (organising-pages.md "Deleting, extracting and replacing"): how many of
   * its bookmarks, and each link on a page shown that is none of them, by its page and its id.
   */
  pointingAt(pages: readonly PageName[]): Promise<PagesPointedAt>;
  /**
   * The page at that place in the order, drawn at `scale` (1 is 72 dpi), the file's own marks included, turned
   * `turns` quarters clockwise (none unless asked). `hidden`: the PDF layers one person hides, by id, every other
   * layer shown; none given draws the layers as the file sets them (reading-surface.md "Layers"). `look`: 'dark' shows
   * it as one person's Dark pages, photographs as drawn (dark-pages.md); paper unless asked.
   */
  drawPage(
    index: number,
    scale: number,
    turns?: PageTurns,
    hidden?: readonly string[],
    look?: PageLook,
  ): Promise<PageBitmap | null>;
  /**
   * The page at that place on paper at `scale`, all on it shrunk as `shrink` says but what the header and footer set
   * `set` draws, which stands at its own size (document-tools.md "Shrinking the page to make room").
   */
  drawShrunkPage(
    index: number,
    scale: number,
    set: HeaderFooterId,
    shrink: PageShrink,
  ): Promise<PageBitmap | null>;
  /**
   * `first` (the open file, or a bake or cut of it) with every page of `more` after its own, as a new PDF; null where
   * either cannot be read (files-print-and-sync.md "Printing": a comments summary after the pages printed).
   */
  appendPdf(first: Uint8Array, more: Uint8Array): Promise<Uint8Array<ArrayBuffer> | null>;
  /**
   * A tile: the part `rect` of the page drawn at `scale` and turned `turns` quarters, as the same pixels of the
   * whole page would be (reading-surface.md "The pages"). Null where there is no such page or part.
   */
  drawTile(
    index: number,
    scale: number,
    turns: PageTurns,
    rect: TileRect,
    hidden?: readonly string[],
    look?: PageLook,
  ): Promise<PageBitmap | null>;
  /**
   * The matrix the page at that place is drawn with, turned `turns` quarters (none unless asked), whatever the scale:
   * a place on a page not yet drawn is reckoned with it (reading-surface.md "Following a link"). Null where there is no
   * such page.
   */
  pageMatrix(index: number, turns?: PageTurns): Promise<PageMatrix | null>;
  /** The file's bookmarks, in reading order; none where it has no outline. */
  outline(): Promise<Outline>;
  /** The file's headings, for Bookmarks from headings (document-tools.md "Making bookmarks from headings"). */
  headings(): Promise<HeadingsRead>;
  /** The file's named places, each name once (objects.md "Named places"); none where it has none. */
  places(): Promise<PlacesRead>;
  /** The links on a page, none of them followed. */
  links(index: number): Promise<readonly PageLink[]>;
  /** A page's text with each character's box, or null where there is no such page. */
  pageText(index: number): Promise<PageText | null>;
  /**
   * The file's tags as they reach a page, read with its text (accessibility.md "The accessible tree"); null where
   * there is no such page.
   */
  pageTags(index: number): Promise<PageTags | null>;
  /**
   * A page's pictures, handed over whole in the order drawn, each placed in page points with its bytes (opening.md
   * "What is read": a page's pictures); null where there is no such page.
   */
  pagePictures(index: number): Promise<PagePictures | null>;
  /**
   * A page's own lines and boxes, in the order drawn (fields.md "The page's lines and boxes"); null where there is
   * no such page.
   */
  pageRules(index: number): Promise<PageRules | null>;
  /**
   * The page's text boxes as Editing shows them (editing-text.md "Text boxes"): its fragments grouped by `claims` first
   * (its edits' boxes and those grouped by hand: "Split and Join"), the rest by its tags or its geometry; null where
   * there is no such page.
   */
  pageTextBoxes(index: number, claims?: PageClaims): Promise<PageTextBoxes | null>;
  /**
   * The text boxes typed in (editing-text.md "Typing"), drawn into every page, tile and thumbnail from now on, each
   * box's fragments taken out and its words laid out in their place; answers each laid out, in order, null for one
   * whose page or fragments are not there. None until asked, and none again for a file opened after. The file is
   * never changed.
   */
  showTextEdits(edits: readonly TextBoxEdit[]): Promise<readonly (TextBoxLaidOut | null)[]>;
  /**
   * The header and footer sets standing (document-tools.md "A set"), drawn into every page, tile and thumbnail from
   * now on, each page numbered by its place among the pages shown; the file's own sets `hidden` (updated or taken
   * out here) drawn without. None until asked, and none again for a file opened after. The file is never changed.
   */
  showHeaderFooters(sets: readonly ShownHeaderFooter[], hidden: readonly string[]): Promise<void>;
  /** The header and footer sets the file keeps (document-tools.md "In the file"); null where it cannot be read. */
  headerFooters(): Promise<HeaderFootersRead | null>;
  /**
   * The watermarks standing (document-tools.md "A watermark"), drawn into every page, tile and thumbnail from now on;
   * the file's own `hidden` (updated or taken out here), and another program's where `hidden` names theirs, drawn
   * without. None until asked, and none again for a file opened after. The file is never changed. `sources`: the bytes
   * of the pictures and PDFs they draw, by blob key; none handed keeps those handed last, and one not handed is not
   * drawn.
   */
  showWatermarks(
    watermarks: readonly ShownWatermark[],
    hidden: readonly string[],
    sources?: ReadonlyMap<string, Uint8Array>,
  ): Promise<void>;
  /** The watermarks the file keeps (document-tools.md "A watermark in the file"); null where it cannot be read. */
  watermarks(): Promise<WatermarksRead | null>;
  /**
   * The backgrounds standing (document-tools.md "A background"), drawn behind everything in every page, tile and
   * thumbnail from now on, as `showWatermarks` draws the watermarks; the file's own `hidden`, and another program's
   * where `hidden` names theirs, drawn without. The file is never changed.
   */
  showBackgrounds(
    backgrounds: readonly ShownBackground[],
    hidden: readonly string[],
    sources?: ReadonlyMap<string, Uint8Array>,
  ): Promise<void>;
  /** The backgrounds the file keeps (document-tools.md "A background in the file"); null where it cannot be read. */
  backgrounds(): Promise<BackgroundsRead | null>;
  /**
   * How many of the stored file's pages hold headers and footers, and watermarks, another program added
   * (document-tools.md "Another program's headers and footers"), read once a file; null where it cannot be read.
   */
  artifactsFound(): Promise<ArtifactsFound | null>;
  /**
   * The page's pictures and shapes as Editing reaches them (objects.md "Selecting"), in the order its content draws
   * them; null where there is no such page.
   */
  pageObjects(index: number): Promise<PageObjects | null>;
  /**
   * The pictures and shapes placed, described, replaced or deleted, and the pictures added (objects.md "Placing",
   * "Pictures"), drawn into every page, tile and thumbnail from now on, each in place of what the last call held;
   * each picture from `pictures`, by its key, or from those handed last where none are: one not handed in is not
   * drawn. None until asked, and none again for a file opened after. The file is never changed.
   */
  showObjectEdits(
    edits: readonly ObjectEdit[],
    added?: readonly AddedObjectEdit[],
    pictures?: ReadonlyMap<string, Uint8Array>,
  ): Promise<void>;
  /**
   * One picture of a page's own content, by its index in the page (objects.md "Pictures": Save picture), as the file
   * holds it: a JPEG as its own bytes, any other as its pixels; null where it is no picture or is not read.
   */
  objectPicture(index: number, object: number): Promise<PagePictureBytes | null>;
  /**
   * One shape of a page's own content, by its index in the page, as a copy of it holds it (objects.md "Shapes": A shape
   * of the file's own); null where it is no path, is coloured by a pattern, or is past an added shape's limits.
   */
  objectShape(index: number, object: number): Promise<AddedShapeEntry | null>;
  /**
   * A box laid out as it would be typed in, nothing drawn (editing-text.md "Typing": where the caret stands before a
   * box is changed); null where its page or fragments are not there.
   */
  layTextBox(edit: TextBoxEdit): Promise<TextBoxLaidOut | null>;
  /**
   * A box of the file's own as a copy takes it, standing as `edit` has it (editing-text.md "Boxes as objects": A box of
   * the file's own): an added box in the LiveDoc font nearest its own; null where its page or fragments are not there,
   * or it is past an added box's limits.
   */
  copyTextBox(edit: TextBoxEdit): Promise<CopiedTextBox | null>;
  /**
   * The size and kind of face of the page's own text nearest a place (fields.md "Placing a fill mark": Text); null
   * where the page has no text, or there is no such page.
   */
  textLookAt(index: number, at: PagePoint): Promise<TextLook | null>;
  /** The text between two points of a page, or null where there is none. */
  selectText(index: number, from: PagePoint, to: PagePoint): Promise<TextSelection | null>;
  /** The marks the file itself holds on a page. */
  fileMarks(index: number): Promise<readonly FileMark[]>;
  /** The comment threads the file itself holds, every page's, no page drawn (comments.md "In the file"). */
  fileThreads(): Promise<readonly FileThread[]>;
  /** The places on a page where the file's fields show, each with its field's value. */
  fields(index: number): Promise<readonly PageField[]>;
  /**
   * The certificate signatures the file holds, each checked on Web Crypto (signing.md "The signatures panel"): the
   * first PDF_MAX_SIGNATURES_CHECKED; the rest `not-yet`.
   */
  signatures(): Promise<readonly FileSignature[]>;
  /** One signature checked, by its place in `signatures()`'s list; `unchecked` where there is no such signature. */
  checkSignature(at: number): Promise<SignatureCheck>;
  /** The DER bytes of the certificate a signature's signer names, by its place; null where it carries none. */
  signatureCertificate(at: number): Promise<Uint8Array<ArrayBuffer> | null>;
  /**
   * What changed after a signature, by its place: its signed version and the open file compared (signing.md "The
   * signatures panel"); null where it covers the whole file or nothing that can be said; `unreadable` where its signed
   * version does not open, as after a rewrite: an answer, never a rejection, since a rejection stops a worker's engine.
   */
  laterChanges(at: number): Promise<LaterChanges | 'unreadable' | null>;
  /** The files the PDF carries inside it, listed and never opened. */
  embeddedFiles(): Promise<EmbeddedFiles>;
  /**
   * An embedded file's bytes, by its place in `embeddedFiles()`'s list: read only when a person asks, and never past
   * PDF_EMBEDDED_FILE_MAX_BYTES. Never opened or run here.
   */
  embeddedFile(at: number): Promise<EmbeddedFileRead>;
  /** The file's PDF layers, in the file's order; none where it has none. */
  layers(): Promise<readonly PdfLayer[]>;
  /**
   * Makes ready the drawing of pages with the layers `hidden` off and every other on, and answers whether pages can be
   * drawn so; false leaves them drawn as the file sets them (reading-surface.md "Layers").
   */
  layerView(hidden: readonly string[]): Promise<boolean>;
  /**
   * The file's own marks every page, tile and thumbnail is drawn without from now on, by id: each one changed or
   * deleted here (marks.md "Changing a mark"); with `every`, every mark of the file but its fields and links, as View >
   * Marks hides them for one person. None until asked, and none again for a file opened after. The file is never
   * changed: a bake still reads every mark it holds.
   */
  hideMarks(ids: readonly string[], every?: boolean): Promise<void>;
  /**
   * The values people filled in (fields.md "Filling"), drawn into their fields on every page, tile and thumbnail
   * from now on, each field given none as the stored file holds it; answers how many values the file's fields do not
   * take, which are not shown. None until asked, and none again for a file opened after. The file is never changed.
   * `pictures` holds the bytes of each picture the values name, by key (fields.md "Picture fields"): a picture not
   * handed in leaves its field as the file drew it.
   */
  showFieldValues(
    values: readonly FieldValue[],
    pictures?: ReadonlyMap<string, Uint8Array>,
  ): Promise<number>;
  /**
   * Whether the open file can take an addition; a file opened only by rebuilding it cannot, and its changes are
   * written as a rewritten file (opening.md "Damaged files"). Asking reads the whole file a second time.
   */
  canAppend(): Promise<boolean>;
  /**
   * Every calculated field of the pages shown, the file's and those built, with its calculation, in the order they
   * calculate (building-fields.md "Tab order and calculation order"); empty for a file with no form.
   */
  calculationOrder(): Promise<readonly CalculatedField[]>;
  /**
   * The look of each place of the file's own fields, by its widget's object name, as the stored file has it
   * (building-fields.md "A field of the file": Look); read once a file through the writer; empty with no form.
   */
  fileFieldProperties(): Promise<ReadonlyMap<FileFieldPlaceId, FileFieldProperties>>;
  /**
   * Whether the writer read the open file only by rebuilding where each of its parts lies (opening.md "Damaged
   * files"); false where it read it whole, or cannot read it at all. Asking reads the whole file a second time.
   */
  repaired(): Promise<boolean>;
  /**
   * The conformance claims the stored file makes, as "PDF/A-2b" (saving.md "Conformance claims"); none where it makes
   * none, or its metadata cannot be read. Asking reads the whole file a second time.
   */
  conformanceClaims(): Promise<readonly string[]>;
  /**
   * The open stored file's own page label ranges, each at its first page's place there, from 0 (organising-pages.md
   * "Page labels"); null where the writer cannot read the file. Asking reads the whole file a second time.
   */
  pageLabels(): Promise<readonly PageLabelPlace[] | null>;
  /** The stored file's properties as Properties shows them (document-tools.md "Description"); null where unread. */
  documentProperties(): Promise<PdfPropertiesRead | null>;
  /** Properties > Security: the file's encryption and what it wanted (document-tools.md "Security"); null unread. */
  documentSecurity(): Promise<PdfSecurityRead | null>;
  /** Properties > Fonts: every font the pages use (document-tools.md "Fonts"); null where it cannot be read. */
  documentFonts(): Promise<PdfFontsRead | null>;
  /** Properties > Size: what takes the stored file's bytes (document-tools.md "Size"); null where it cannot be read. */
  documentSize(): Promise<PdfSizeRead | null>;
  /** Properties' Additional metadata: the stored file's XMP as a tree (document-tools.md); null where unread. */
  documentXmp(): Promise<PdfXmpRead | null>;
  /** The stored file's initial view, as a PDF opens afresh (document-tools.md "Initial view"); null where unread. */
  documentInitialView(): Promise<InitialView | null>;
  /**
   * The open stored file with the live changes (one Yjs update) written in; `pictures` the bytes of each picture its
   * marks name, by key (a custom stamp's, custom-stamps.md "Placing one"): one missing refuses the bake by name.
   */
  bake(
    liveChanges: Uint8Array,
    pictures?: ReadonlyMap<string, Uint8Array>,
    options?: BakeOptions,
  ): Promise<BakeResult>;
  /**
   * The pages at `indexes` of `bytes` (the open file, or a bake of it), in that order, as a new PDF; null where it
   * cannot be read or a page is not there (files-print-and-sync.md "Printing").
   */
  cutPages(bytes: Uint8Array, indexes: readonly number[]): Promise<Uint8Array<ArrayBuffer> | null>;
  /**
   * The pages at `indexes` of `bytes` (a bake of the open file) as a new PDF, in the file's order, the other pages
   * gone as a delete takes them, with what only they reach; null where it cannot be read or a page is not there
   * (organising-pages.md "Deleting, extracting and replacing": an extracted document).
   */
  keepPages(bytes: Uint8Array, indexes: readonly number[]): Promise<Uint8Array<ArrayBuffer> | null>;
  /**
   * `bytes` (a bake of the open file) with its comments taken out, LiveDoc's and the file's own, as a new file; null
   * where it cannot be read or written, `comments-left` where the file written still said one (files-print-and-sync.md
   * "PDF without comments", "Taken out of the file").
   */
  withoutComments(bytes: Uint8Array): Promise<Uint8Array<ArrayBuffer> | CommentsLeft | null>;
  /**
   * A file to combine read with `password`: its pages, or the password it asks first (organising-pages.md "Combining
   * files"). Any file, not the one open.
   */
  fileFacts(bytes: Uint8Array, password: string | null): Promise<PdfFileFacts>;
  /**
   * A file to insert as it is kept, its protection lifted by `password`, and its pages; null where it does not open
   * with it or asks not to have its pages organised (organising-pages.md "Inserting"). Any file, not the one open.
   */
  plainFile(
    bytes: Uint8Array,
    password: string | null,
  ): Promise<{ readonly bytes: Uint8Array<ArrayBuffer>; readonly pages: number } | null>;
  /** The files combined into one new PDF titled `name`, in order; or the first that could not be. */
  combinePdfs(sources: readonly CombineSource[], name: string): Promise<PdfsCombined>;
  /**
   * `bytes` (the open file, or a bake of it) with `target` written into the page content, as a new file; null where
   * it cannot be read or written, or a page asked for is not there, `comments-left` where the file written still said
   * a comment of a mark drawn (document-tools.md "Flattening").
   */
  flatten(
    bytes: Uint8Array,
    target: FlattenTarget,
    options?: FlattenOptions,
  ): Promise<Flattened | CommentsLeft | null>;
  /**
   * `bytes` (a bake of the open file) with the content of the pages of `scaled` drawn at its new scale, their marks,
   * fields and links with it, as a new file; `changes`, live changes written into it after, at their own size: a header
   * and footer set. Null where it cannot be read or written, or a page asked for is not there (organising-pages.md
   * "Scaling a page's content").
   */
  scalePages(
    bytes: Uint8Array,
    scaled: readonly PageScaled[],
    changes?: Uint8Array,
  ): Promise<ScaledPages | null>;
  /**
   * `bytes` (a bake of the open file) with its PDF layers merged as shown: `hidden` the layers hidden for the person
   * (null: as the file sets them); a layer off goes with its content, the rest become the pages' own. `bytes` itself
   * where the file has no layers; null where it cannot be read or written (document-tools.md "Flattening").
   */
  mergeLayers(
    bytes: Uint8Array,
    hidden: readonly string[] | null,
  ): Promise<Uint8Array<ArrayBuffer> | null>;
  /**
   * `bytes` (a bake of the open file) rewritten as `settings` ask, as a new file; null where it cannot be read or
   * written (document-tools.md "Reducing file size"). Whether it is smaller is the caller's to judge.
   */
  reduceSize(bytes: Uint8Array, settings: ReduceSettings): Promise<Reduced | null>;
  /**
   * The open file's protection, as Tools > Protect's dialog opens on it (redaction-and-protection.md "The dialog");
   * null where the writer cannot read it.
   */
  protection(): Promise<PdfProtectionRead | null>;
  /**
   * `bytes` (a bake of the open file) rewritten whole as `settings` ask: protected with AES-256, or plain where both
   * passwords are off (redaction-and-protection.md "Writing it"). The passwords stay in this worker.
   */
  protect(bytes: Uint8Array, settings: ProtectionSettings): Promise<ProtectWritten>;
  /**
   * What `bytes` (a bake of the open file) holds that a reader does not see, by row (redaction-and-protection.md
   * "Removing hidden information"); null where it cannot be read.
   */
  findHidden(bytes: Uint8Array): Promise<HiddenFound | null>;
  /**
   * `bytes` (a bake of the open file) with the rows ticked taken away, written whole; null where it cannot be, or by
   * name where a picture could not be cut to what shows (redaction-and-protection.md "Cutting a picture to what shows").
   */
  removeHidden(
    bytes: Uint8Array,
    removal: HiddenRemoval,
  ): Promise<HiddenRemoved | HiddenRemovalRefusal | null>;
  /**
   * `bytes` (a bake of the open file) with every redaction applied, written whole and checked: text left under a mark
   * refuses it (redaction-and-protection.md "Applying", "The test of a redaction").
   */
  applyRedactions(bytes: Uint8Array): Promise<RedactionsApplied>;
  /**
   * What differs between two PDFs' pages' texts, the older on the left (document-tools.md "Comparing"): pure, run
   * here so the page's thread stays answerable; null where the worker has stopped.
   */
  compareTexts(left: readonly string[], right: readonly string[]): Promise<PdfComparison | null>;
  /**
   * Compare text only (document-tools.md "Options"): the two texts as one, pages not matched, page i beside page i;
   * null where the worker has stopped.
   */
  compareWholeTexts(
    left: readonly string[],
    right: readonly string[],
  ): Promise<Extract<PdfComparison, { ok: true }> | null>;
  /** A page's pictures and marks as Compare weighs them (document-tools.md "Pictures and marks"); null where none is. */
  comparedObjects(index: number): Promise<ComparedObjects | null>;
  /**
   * The comments of `bytes` (a bake of the open file) as a comments file in `format` for the PDF `pdfName`: the
   * marks named in `marks` with their threads, every one where it is null; null where it cannot be read
   * (comments.md "Export comments").
   */
  exportComments(
    bytes: Uint8Array,
    format: CommentsFileFormat,
    marks: readonly string[] | null,
    pdfName: string,
  ): Promise<CommentsExported | null>;
  /**
   * A comments file (`bytes`, in `format`) read onto the open file's pages as marks and threads, through a reader of
   * its own; refused where it is past the cap, not that format, or holds none (comments.md "Import comments").
   */
  importComments(bytes: Uint8Array, format: CommentsFileFormat): Promise<CommentsImported>;
  /**
   * Gives a picture's pixels back once they are shown, for the next picture to be drawn into (reading-surface.md "The
   * pages"); they are the engine's from here on.
   */
  givePixels(pixels: Uint8ClampedArray<ArrayBuffer>): Promise<void>;
  /**
   * How many bytes of memory the engine's reader holds. It grows as a file asks and never shrinks, so whoever
   * started the engine ends it past a ceiling (opening.md "Limits").
   */
  heldBytes(): Promise<number>;
  close(): Promise<void>;
};
