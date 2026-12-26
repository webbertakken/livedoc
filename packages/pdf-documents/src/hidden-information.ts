// What Remove hidden information finds and removes (docs/specs/035-pdf-documents/redaction-and-protection.md
// "Removing hidden information"): the kinds in the table's order, what each found and on which pages, and what the
// person ticked. Pure: the engine fills it, the dialog reads it.
import { PDF_HIDDEN_PAGES_LISTED } from './limits';

/** A row of the table: a kind of information a reader does not see. */
export type HiddenKind =
  | 'metadata'
  | 'marks'
  | 'fieldValues'
  | 'embeddedFiles'
  | 'scripts'
  | 'hiddenLayers'
  | 'hiddenText'
  | 'recognisedText'
  | 'croppedContent'
  | 'earlierSaves'
  | 'overlapping'
  | 'privateData'
  | 'links'
  | 'otherData'
  | 'accessibility'
  | 'unread';

/** The rows, in the table's order; recognised text of a scan is listed apart, after hidden text. */
export const HIDDEN_KINDS: readonly HiddenKind[] = [
  'metadata',
  'marks',
  'fieldValues',
  'embeddedFiles',
  'scripts',
  'hiddenLayers',
  'hiddenText',
  'recognisedText',
  'croppedContent',
  'earlierSaves',
  'overlapping',
  'privateData',
  'links',
  'otherData',
  'accessibility',
  'unread',
];

/** What one kind found: how many, and the pages (by place in the file) it is on, where it is on pages. */
export type HiddenFinding = { readonly count: number; readonly pages: readonly number[] };

/** What the search found, every kind named, none found as zero. */
export type HiddenFound = Readonly<Record<HiddenKind, HiddenFinding>>;

/** How marks and comments go: taken away, or drawn into the page. */
export type HiddenMarksRemoval = 'remove' | 'flatten';

/** What the person ticked, and the two choices under rows. */
export type HiddenRemoval = {
  readonly kinds: ReadonlySet<HiddenKind>;
  readonly marks: HiddenMarksRemoval;
  readonly keepTitle: boolean;
};

/** A file with hidden information removed, and the kinds it removed. */
export type HiddenRemoved = {
  readonly bytes: Uint8Array<ArrayBuffer>;
  readonly kinds: readonly HiddenKind[];
  /** The ids of the marks drawn into the pages, as the reader names them, where marks were flattened. */
  readonly flattened: readonly string[];
};

/** Why nothing was removed, where it is the person's to know: a picture that could not be cut to what shows, */
export const PICTURE_UNCUT = 'picture-uncut';
/** and a file that, read again after, still held something of a row ticked. */
export const HIDDEN_LEFT = 'hidden-left';
export type HiddenRemovalRefusal = typeof PICTURE_UNCUT | typeof HIDDEN_LEFT;

/** What removing cannot take away, which is listed and never said to be gone. */
const LISTED_ONLY: ReadonlySet<HiddenKind> = new Set(['overlapping', 'accessibility', 'unread']);
/** Rows there only where they found something: a warning, not a kind of data to look for. */
const WARNINGS: ReadonlySet<HiddenKind> = new Set(['accessibility', 'unread']);
/** Always removed: the rewrite is whole. */
const ALWAYS: ReadonlySet<HiddenKind> = new Set(['earlierSaves']);
/** Found, yet not ticked at first. */
const OFF_AT_FIRST: ReadonlySet<HiddenKind> = new Set(['links', 'recognisedText']);

export const HiddenInformation = {
  /** The file a removal answers with; null where it answered none, by name or not. */
  file: (answer: HiddenRemoved | HiddenRemovalRefusal | null): HiddenRemoved | null =>
    typeof answer === 'string' ? null : answer,

  /** Nothing found of any kind. */
  none: (): HiddenFound =>
    Object.fromEntries(
      HIDDEN_KINDS.map((kind): [HiddenKind, HiddenFinding] => [kind, { count: 0, pages: [] }]),
    ) as HiddenFound,

  /** Whether a row has a tick a person may change. */
  tickable: (found: HiddenFound, kind: HiddenKind): boolean =>
    found[kind].count > 0 && !LISTED_ONLY.has(kind) && !ALWAYS.has(kind),

  /** The rows ticked as the dialog opens: every one that found something, but those that start off; those always gone. */
  ticked: (found: HiddenFound): ReadonlySet<HiddenKind> =>
    new Set(
      HIDDEN_KINDS.filter(
        (kind) =>
          ALWAYS.has(kind) ||
          (found[kind].count > 0 && !LISTED_ONLY.has(kind) && !OFF_AT_FIRST.has(kind)),
      ),
    ),

  /** Whether a row is always removed, its tick on and dimmed. */
  always: (kind: HiddenKind): boolean => ALWAYS.has(kind),

  /** The rows to show: warnings first, and only where there are any, then every other in the table's order. */
  rows: (found: HiddenFound): readonly HiddenKind[] => [
    ...HIDDEN_KINDS.filter((kind) => WARNINGS.has(kind) && found[kind].count > 0),
    ...HIDDEN_KINDS.filter((kind) => !WARNINGS.has(kind)),
  ],

  /** Whether a row is listed only, with no tick. */
  listedOnly: (kind: HiddenKind): boolean => LISTED_ONLY.has(kind),

  /** The pages a row names, at most `most`, and how many more there are; pages counted from one. */
  pagesNamed: (
    finding: HiddenFinding,
    most = PDF_HIDDEN_PAGES_LISTED,
  ): { readonly pages: readonly number[]; readonly more: number } => ({
    pages: finding.pages.slice(0, most).map((page) => page + 1),
    more: Math.max(0, finding.pages.length - most),
  }),

  /** How many kinds were found. */
  kindsFound: (found: HiddenFound): number =>
    HIDDEN_KINDS.filter((kind) => found[kind].count > 0).length,
} as const;
