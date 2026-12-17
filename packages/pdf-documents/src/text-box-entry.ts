// An edit to page content as the live changes hold it (docs/specs/035-pdf-documents/live-editing-and-storage.md "The
// layout"; editing-text.md "Together"). An object is named by its index in the stored file's page (`o:<n>`); an
// object's edit is keyed by its page name and its object name together, so two people's first edits of one page
// never race to make one map for the page. An edited text box is put whole under its first fragment's name: its
// lines' fragments and its words as runs, each run's look the name of the fragment whose look it takes and its format
// what it changes of it, and the box's own format (editing-text.md "Formatting"). Pure: plain values, checked as they
// arrive, since they come from other people's browsers.
import { AddedName, AddedTextBox, type AddedTextBoxEntry } from './added-text-box';
import type { BoxText } from './box-text';
import type { TextBoxEdit } from './engine-contract';
import { PDF_PAGE_FRAGMENTS_MAX, PDF_TEXT_BOX_MAX_CHARS } from './limits';
import { PageName } from './page-name';
import { BoxFormat, RunFormat } from './text-format';

/** An object of the stored file's page, by its index there. */
export type ObjectName = `o:${number}`;

/** An object's edit, by its page name and its object name: a stored object's, or an added box's. */
export type ObjectKey = `${PageName}/${ObjectName | AddedName}`;

/** A run of one look and format, its look named by the fragment it takes it from. */
export type TextBoxEntryRun = {
  readonly text: string;
  readonly look: ObjectName;
  readonly format?: RunFormat;
};

/** An edited text box: the fragments it replaces, line by line, and its words. */
export type TextBoxEntry = {
  readonly kind: 'text';
  readonly lines: readonly (readonly ObjectName[])[];
  readonly runs: readonly TextBoxEntryRun[];
  readonly format?: BoxFormat;
};

// At most ten digits, as a page's object number: an index past that is no page's.
const OBJECT = /^o:(0|[1-9]\d{0,9})$/;

export const ObjectName = {
  of: (index: number): ObjectName => `o:${index}`,
  parse: (value: unknown): ObjectName | null =>
    typeof value === 'string' && OBJECT.test(value) ? (value as ObjectName) : null,
  index: (name: ObjectName): number => Number(name.slice(2)),
} as const;

export const ObjectKey = {
  of: (page: PageName, object: ObjectName | AddedName): ObjectKey => `${page}/${object}`,
  /** The page and the object a key names; null where it is no key. */
  parse: (value: unknown): { page: PageName; object: ObjectName | AddedName } | null => {
    if (typeof value !== 'string') return null;
    const parts = value.split('/');
    if (parts.length !== 2) return null;
    const page = PageName.parse(parts[0]);
    const object = ObjectName.parse(parts[1]) ?? AddedName.parse(parts[1]);
    return page && object ? { page, object } : null;
  },
} as const;

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

function linesOf(value: unknown): ObjectName[][] | null {
  if (!Array.isArray(value) || value.length === 0) return null;
  const seen = new Set<ObjectName>();
  const lines: ObjectName[][] = [];
  for (const line of value as unknown[]) {
    if (!Array.isArray(line) || line.length === 0) return null;
    const names: ObjectName[] = [];
    for (const item of line as unknown[]) {
      const name = ObjectName.parse(item);
      if (!name || seen.has(name) || seen.size >= PDF_PAGE_FRAGMENTS_MAX) return null;
      seen.add(name);
      names.push(name);
    }
    lines.push(names);
  }
  return lines;
}

function runsOf(value: unknown, fragments: ReadonlySet<ObjectName>): TextBoxEntryRun[] | null {
  if (!Array.isArray(value)) return null;
  const runs: TextBoxEntryRun[] = [];
  let characters = 0;
  for (const run of value as unknown[]) {
    if (!isRecord(run) || typeof run.text !== 'string' || run.text === '') return null;
    const look = ObjectName.parse(run.look);
    // A run takes the look of one of the box's own fragments, never another object's.
    if (!look || !fragments.has(look)) return null;
    const format = RunFormat.parse(run.format);
    if (format === null) return null;
    characters += run.text.length;
    if (characters > PDF_TEXT_BOX_MAX_CHARS) return null;
    runs.push(format ? { text: run.text, look, format } : { text: run.text, look });
  }
  return runs;
}

/**
 * A text box grouped by hand (editing-text.md "Split and Join"; the layout's `boxes`): its lines' fragments, put under
 * its first fragment's name.
 */
export type TextBoxGroupEntry = { readonly lines: readonly (readonly ObjectName[])[] };

export const TextBoxGroupEntry = {
  /** A grouping from its lines' fragments as page object indexes. */
  of: (lines: readonly (readonly number[])[]): TextBoxGroupEntry => ({
    lines: lines.map((line) => line.map(ObjectName.of)),
  }),
  /** The grouping, when the value is one: lines of fragments, none twice; else null, read as no grouping. */
  parse: (value: unknown): TextBoxGroupEntry | null => {
    if (!isRecord(value)) return null;
    const lines = linesOf(value.lines);
    return lines ? { lines } : null;
  },
  /** Where it is held: its page and its first fragment. */
  keyOf: (page: PageName, entry: TextBoxGroupEntry): ObjectKey =>
    ObjectKey.of(page, entry.lines[0]![0]!),
  /** The lines' fragments as page object indexes. */
  lines: (entry: TextBoxGroupEntry): number[][] =>
    entry.lines.map((line) => line.map(ObjectName.index)),
} as const;

/** A page's text edited: a box of its own text, or a box added to it. */
export type PageTextEntry = TextBoxEntry | AddedTextBoxEntry;

export const PageTextEntry = {
  /** The entry an edit's value holds, read as its name says: an added box's under an added name. */
  parse: (name: ObjectName | AddedName, value: unknown): PageTextEntry | null =>
    AddedName.parse(name) ? AddedTextBox.parse(value) : TextBoxEntry.parse(value),
  /** The edit the engine lays out, on the page at `page`. */
  edit: (page: number, entry: PageTextEntry): TextBoxEdit =>
    entry.kind === 'added' ? AddedTextBox.edit(page, entry) : TextBoxEntry.edit(page, entry),
} as const;

export const TextBoxEntry = {
  /** A box's edit from its lines' fragments, its words and its format, as the engine reads them. */
  of: (lines: readonly (readonly number[])[], text: BoxText, format?: BoxFormat): TextBoxEntry => ({
    kind: 'text',
    lines: lines.map((line) => line.map(ObjectName.of)),
    runs: text.map(({ text: words, look, format: own }) =>
      own
        ? { text: words, look: ObjectName.of(look), format: own }
        : { text: words, look: ObjectName.of(look) },
    ),
    ...(format ? { format } : {}),
  }),
  /** The entry, when the value is one within its limits; else null, read as no edit. */
  parse: (value: unknown): TextBoxEntry | null => {
    if (!isRecord(value) || value.kind !== 'text') return null;
    const lines = linesOf(value.lines);
    if (!lines) return null;
    const runs = runsOf(value.runs, new Set(lines.flat()));
    const format = BoxFormat.parse(value.format);
    if (!runs || format === null) return null;
    return format ? { kind: 'text', lines, runs, format } : { kind: 'text', lines, runs };
  },
  /** Where the edit is held: its page and its first fragment. */
  keyOf: (page: PageName, entry: TextBoxEntry): ObjectKey =>
    ObjectKey.of(page, entry.lines[0]![0]!),
  /** The lines' fragments as page object indexes. */
  lines: (entry: TextBoxEntry): number[][] => entry.lines.map((line) => line.map(ObjectName.index)),
  /** The words as the engine takes them, each look a page object index. */
  text: (entry: TextBoxEntry): BoxText =>
    entry.runs.map(({ text, look, format }) =>
      format
        ? { text, look: ObjectName.index(look), format }
        : { text, look: ObjectName.index(look) },
    ),
  /** The edit the engine lays out, on the page at `page`: its lines, its words and the box's format. */
  edit: (page: number, entry: TextBoxEntry): TextBoxEdit => ({
    page,
    lines: TextBoxEntry.lines(entry),
    text: TextBoxEntry.text(entry),
    ...(entry.format ? { format: entry.format } : {}),
  }),
} as const;
