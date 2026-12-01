// A comments file: the annotations alone, each naming its page, as readers hand comments to one another
// (docs/specs/035-pdf-documents/comments.md "Importing and exporting"). XFDF is XML; FDF is PDF syntax.
import type { FileThread } from './file-threads';
import type { Mark } from './mark';

/** The two formats a comments file is written in; each is also its file's extension. */
export const COMMENTS_FILE_FORMATS = ['xfdf', 'fdf'] as const;

export type CommentsFileFormat = (typeof COMMENTS_FILE_FORMATS)[number];

/** XFDF's own namespace (ISO 19444-1). */
export const XFDF_NAMESPACE = 'http://ns.adobe.com/xfdf/';

/** The annotation flags XFDF names, bit by bit from the lowest. */
export const XFDF_FLAG_NAMES = [
  'invisible',
  'hidden',
  'print',
  'nozoom',
  'norotate',
  'noview',
  'readonly',
  'locked',
  'togglenoview',
  'lockedcontents',
] as const;

/** A border's style as XFDF names it. */
export const XFDF_STYLE_NAMES: Readonly<Record<string, string>> = {
  S: 'solid',
  D: 'dash',
  B: 'bevelled',
  I: 'inset',
  U: 'underline',
};

/** A text box's justification as XFDF names it, by `Q`. */
export const XFDF_JUSTIFICATIONS = ['left', 'centered', 'right'] as const;

/** What a comments file is declared as when it is downloaded. */
export const COMMENTS_FILE_TYPES: Readonly<Record<CommentsFileFormat, string>> = {
  xfdf: 'application/vnd.adobe.xfdf',
  fdf: 'application/vnd.fdf',
};

/** A comments file and how many annotations it holds. */
export type CommentsExported = { readonly bytes: Uint8Array<ArrayBuffer>; readonly count: number };

/** The annotation kinds a comments file carries, by their PDF names: every markup kind both formats name, sounds and
 *  attachments aside. */
export const COMMENTS_FILE_KINDS = [
  'Text',
  'FreeText',
  'Line',
  'Square',
  'Circle',
  'Polygon',
  'PolyLine',
  'Highlight',
  'Underline',
  'Squiggly',
  'StrikeOut',
  'Stamp',
  'Caret',
  'Ink',
] as const;

export type CommentsFileKind = (typeof COMMENTS_FILE_KINDS)[number];

/**
 * An annotation as a comments file gives it, read and bounded (comments.md "Import comments"): its kind, its page from
 * 0, its box, and each entry the formats share, as PDF names it; null where the file says none. Colours are 0 to 1.
 */
export type ImportedAnnotation = {
  readonly kind: CommentsFileKind;
  readonly page: number;
  readonly rect: readonly [number, number, number, number];
  readonly name: string | null;
  /** The annotation it answers, by name, and how: a reply, or grouped with it. */
  readonly irt: string | null;
  readonly grouped: boolean;
  readonly colour: readonly number[] | null;
  readonly interior: readonly number[] | null;
  readonly opacity: number | null;
  readonly flags: number;
  readonly title: string | null;
  readonly subject: string | null;
  readonly contents: string | null;
  readonly modified: string | null;
  readonly created: string | null;
  readonly state: string | null;
  readonly stateModel: string | null;
  readonly icon: string | null;
  readonly quads: readonly number[] | null;
  readonly ink: readonly (readonly number[])[] | null;
  readonly line: readonly [number, number, number, number] | null;
  readonly ends: readonly [string, string] | null;
  readonly vertices: readonly number[] | null;
  readonly width: number | null;
  /** The border's style as PDF names it: `S`, `D`, `B`, `I`, `U`. */
  readonly style: string | null;
  readonly dashes: readonly number[] | null;
  /** 0 left, 1 centred, 2 right. */
  readonly justification: number | null;
  readonly appearance: string | null;
  readonly textStyle: string | null;
  readonly rotation: number | null;
};

/** A comments file read: its annotations and how many it held that were not read (a kind not carried, past the cap,
 *  unreadable); or a refusal: not that format, or holding no annotation. */
export type CommentsFileRead =
  | {
      readonly ok: true;
      readonly annotations: readonly ImportedAnnotation[];
      readonly skipped: number;
    }
  | { readonly ok: false; readonly refusal: 'format' | 'empty' };

/** An annotation with nothing said but its kind, page and box: what a reader fills in. */
export const blankAnnotation = (
  kind: CommentsFileKind,
  page: number,
  rect: readonly [number, number, number, number],
): ImportedAnnotation => ({
  kind,
  page,
  rect,
  name: null,
  irt: null,
  grouped: false,
  colour: null,
  interior: null,
  opacity: null,
  flags: 0,
  title: null,
  subject: null,
  contents: null,
  modified: null,
  created: null,
  state: null,
  stateModel: null,
  icon: null,
  quads: null,
  ink: null,
  line: null,
  ends: null,
  vertices: null,
  width: null,
  style: null,
  dashes: null,
  justification: null,
  appearance: null,
  textStyle: null,
  rotation: null,
});

/** Why an import read nothing: not a comments file LiveDoc reads, past `PDF_IMPORT_COMMENTS_MAX_BYTES`, or none in it. */
export type CommentsImportRefusal = 'format' | 'size' | 'empty';

/**
 * A comments file read onto the open PDF as marks and threads (comments.md "Import comments"): each mark on this PDF's
 * page, its id the file's name for it; each thread on one of those marks, every comment the file's. `skippedPages`
 * counts annotations for a page this PDF lacks; `already` marks the open file holds by that id, left out with their
 * threads; `skipped` the rest not read (a kind LiveDoc does not make, unreadable, past the cap).
 */
export type CommentsImported =
  | {
      readonly ok: true;
      readonly marks: readonly Mark[];
      readonly threads: readonly FileThread[];
      readonly skippedPages: number;
      readonly already: number;
      readonly skipped: number;
    }
  | { readonly ok: false; readonly refusal: CommentsImportRefusal };
