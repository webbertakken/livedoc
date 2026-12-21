// A PDF document's views (docs/specs/035-pdf-documents/agents.md "Reading", "How each view reads"): the file as an
// agent reads it, printed for the CLI and the MCP. Each opens with one header line; a budget keeps whole lines and says
// what it left out, and with no budget asked a view stops at PDF_VIEW_MAX_CHARS.
import type { ViewDoor } from '@livedoc/api-schema';
import type { AgentMark, PdfAgentReading } from '@livedoc/pdf-documents';
import { fitLines, fitOf, type ViewLine, type ViewResult } from '../budget';
import { CHARS_PER_TOKEN, PDF_VIEW_MAX_CHARS } from '../constants';
import { jsonString, plural } from '../text';

export const PDF_VIEW_NAMES = [
  'overview',
  'outline',
  'text',
  'fields',
  'marks',
  'comments',
  'signatures',
  'find',
] as const;
export type PdfViewName = (typeof PDF_VIEW_NAMES)[number];

export const isPdfViewName = (name: string): name is PdfViewName =>
  (PDF_VIEW_NAMES as readonly string[]).includes(name);

export type PdfViewInput = {
  readonly name: string;
  readonly rev: number;
  readonly reading: PdfAgentReading;
  /** Why the live changes are not in the text, where the room could not bake; null where they are. */
  readonly notBaked: string | null;
};

export type PdfViewOptions = {
  readonly budget?: number;
  readonly door?: ViewDoor;
  /** `text` and `find`: a page or a range, `3` or `3-7`. */
  readonly pages?: string;
  /** `find`: what is looked for. */
  readonly q?: string;
};

export type PdfViewAnswer =
  | ({ readonly ok: true; readonly view: PdfViewName } & ViewResult<unknown>)
  | { readonly ok: false; readonly message: string };

const PAGE_LINE = { one: 'page line', many: 'page lines' };
const BOOKMARK = { one: 'bookmark', many: 'bookmarks' };
const FIELD = { one: 'field', many: 'fields' };
const MARK = { one: 'mark', many: 'marks' };
const COMMENT = { one: 'comment line', many: 'comment lines' };
const SIGNATURE = { one: 'signature', many: 'signatures' };
const MATCH = { one: 'match', many: 'matches' };

/** A ref a line in: the mark's id up to the shortest start no other mark shares, four characters at least. */
export function markRefs(ids: readonly string[]): ReadonlyMap<string, string> {
  const refs = new Map<string, string>();
  for (const id of ids) {
    let length = Math.min(4, id.length);
    while (
      length < id.length &&
      ids.some((other) => other !== id && other.startsWith(id.slice(0, length)))
    )
      length += 1;
    refs.set(id, id.slice(0, length));
  }
  return refs;
}

/** `2.4 MB`, `812 KB`, `920 bytes`. */
export function sizeText(bytes: number): string {
  if (bytes < 1024) return plural(bytes, 'byte', 'bytes');
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function pdfHeader({ name, rev, reading, notBaked }: PdfViewInput): string {
  return [
    `pdf ${jsonString(name)}`,
    plural(reading.pages.length, 'page', 'pages'),
    `PDF ${reading.version ?? 'version unnamed'}`,
    sizeText(reading.bytes),
    `rev ${rev}`,
    ...(notBaked ? [`live changes not in the text: ${notBaked}`] : []),
  ].join(' · ');
}

/** The pages a range names, `3` or `3-7`, within the document; or why not. */
export function pagesIn(
  range: string | undefined,
  count: number,
): { ok: true; from: number; to: number } | { ok: false; message: string } {
  if (range === undefined) return { ok: true, from: 1, to: count };
  const found = /^\s*(\d{1,7})\s*(?:-\s*(\d{1,7})\s*)?$/.exec(range);
  const from = found ? Number(found[1]) : NaN;
  const to = found?.[2] === undefined ? from : Number(found[2]);
  if (!found || from < 1 || to < from)
    return {
      ok: false,
      message: `pages takes a page or a range, like 3 or 3-7, not ${JSON.stringify(range)}`,
    };
  if (from > count)
    return {
      ok: false,
      message: `the document has ${plural(count, 'page', 'pages')}; page ${from} is none of them`,
    };
  return { ok: true, from, to: Math.min(to, count) };
}

/** What the text is matched by: lower case, accents taken off. */
const folded = (text: string): string => text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

const quoted = (text: string, max = 80): string =>
  jsonString(text.replace(/\s+/g, ' ').trim(), max);

function overviewLines(input: PdfViewInput): ViewLine[] {
  const { reading } = input;
  const scanned = reading.pages.filter((page) => page.scan || page.recognised).length;
  const recognised = reading.pages.filter((page) => page.recognised).length;
  const open = reading.threads.filter((thread) => !thread.resolved).length;
  const filled = reading.fields.filter((field) => field.filled).length;
  const { title, author, subject } = reading.properties;
  return [
    {
      text: [
        `signed ${reading.signatures.length}`,
        `scanned ${scanned} (${recognised} recognised)`,
      ].join(' · '),
    },
    {
      text: [
        plural(reading.marks.length, 'mark', 'marks'),
        `threads ${open} open of ${reading.threads.length}`,
        `fields ${filled} filled of ${reading.fields.length}`,
      ].join(' · '),
    },
    ...(title ? [{ text: `title ${quoted(title, 200)}` }] : []),
    ...(author ? [{ text: `author ${quoted(author, 200)}` }] : []),
    ...(subject ? [{ text: `subject ${quoted(subject, 200)}` }] : []),
  ];
}

function outlineLines({ reading }: PdfViewInput): ViewLine[] {
  if (reading.outline.length === 0) return [{ text: 'no bookmarks' }];
  return reading.outline.map((bookmark) => ({
    text: `${'  '.repeat(bookmark.depth)}${jsonString(bookmark.title)} → ${
      bookmark.page === null ? 'nowhere' : `page ${bookmark.page}`
    }`,
    noun: BOOKMARK,
  }));
}

function textLines({ reading }: PdfViewInput, from: number, to: number): ViewLine[] {
  return reading.pages
    .filter((page) => page.number >= from && page.number <= to)
    .flatMap((page): ViewLine[] => {
      const heading = `## Page ${page.number}${page.label ? ` (${page.label})` : ''}${
        page.recognised ? ' · recognised text' : ''
      }`;
      const lines = page.text
        .split(/\r\n?|\n/)
        .map((line) => line.trimEnd())
        .filter((line, at, all) => line !== '' || (at > 0 && at < all.length - 1));
      const body = lines.some((line) => line !== '')
        ? lines.map((line) => ({ text: line, noun: PAGE_LINE }))
        : [{ text: page.scan ? '(No text: a scan, not recognised)' : '(No text)' }];
      return [{ text: heading }, ...body, { text: '' }];
    });
}

function fieldLines({ reading }: PdfViewInput): ViewLine[] {
  if (reading.fields.length === 0) return [{ text: 'no fields' }];
  return reading.fields.map((field) => ({
    text: [
      jsonString(field.name),
      field.type,
      field.type === 'signature' || field.type === 'tick-box'
        ? field.value
        : jsonString(field.value, 200),
      `page ${field.page}`,
      ...(field.required ? ['required'] : []),
      ...(field.readOnly ? ['read-only'] : []),
      ...(field.options.length > 0
        ? [`options ${field.options.map((o) => jsonString(o)).join(' | ')}`]
        : []),
    ].join(' · '),
    noun: FIELD,
  }));
}

function markLine(mark: AgentMark, ref: string): string {
  return [
    `${ref} ${mark.kind}`,
    `page ${mark.page}`,
    ...(mark.text ? [quoted(mark.text)] : []),
    jsonString(mark.author || 'Unknown author'),
    ...(mark.thread ? [`thread ${mark.thread}`] : []),
    ...(mark.fromFile ? ["the file's"] : []),
  ].join(' · ');
}

function markLines({ reading }: PdfViewInput, refs: ReadonlyMap<string, string>): ViewLine[] {
  if (reading.marks.length === 0) return [{ text: 'no marks' }];
  return reading.marks.map((mark) => ({
    text: markLine(mark, refs.get(mark.id) ?? mark.id),
    noun: MARK,
  }));
}

function commentLines({ reading }: PdfViewInput, refs: ReadonlyMap<string, string>): ViewLine[] {
  if (reading.threads.length === 0) return [{ text: 'no comments' }];
  return reading.threads.flatMap((thread): ViewLine[] => [
    {
      text: [
        `${refs.get(thread.mark) ?? thread.mark}`,
        thread.page === null ? 'page unknown' : `page ${thread.page}`,
        ...(thread.anchor ? [quoted(thread.anchor)] : []),
        thread.resolved ? 'resolved' : 'open',
      ].join(' · '),
      noun: COMMENT,
    },
    ...thread.comments.map((comment) => ({
      text: `  ${jsonString(comment.author)} · ${new Date(comment.at).toISOString().slice(0, 16)}Z: ${jsonString(
        comment.words,
        400,
      )}`,
      noun: COMMENT,
    })),
  ]);
}

const COVERS = {
  'whole-file': 'the whole file',
  'earlier-state': 'an earlier state',
  unknown: 'nothing known',
};
const CERTIFIES = {
  'no-changes': 'no changes',
  fields: 'filling fields',
  'fields-and-marks': 'filling fields and marking',
};

function signatureLines({ reading }: PdfViewInput): ViewLine[] {
  if (reading.signatures.length === 0) return [{ text: 'no signatures' }];
  return reading.signatures.map((signature, at) => ({
    text: [
      `${at + 1}. ${jsonString(signature.signer)}`,
      signature.time || 'no time given',
      `covers ${COVERS[signature.covers]}`,
      signature.check,
      ...(signature.certifies ? [`certifies, allowing ${CERTIFIES[signature.certifies]}`] : []),
    ].join(' · '),
    noun: SIGNATURE,
  }));
}

function findLines({ reading }: PdfViewInput, q: string, from: number, to: number): ViewLine[] {
  const asked = folded(q);
  const lines: ViewLine[] = [];
  for (const page of reading.pages) {
    if (page.number < from || page.number > to) continue;
    for (const line of page.text.split(/\r\n?|\n/)) {
      const text = folded(line);
      let at = text.indexOf(asked);
      while (at >= 0) {
        lines.push({ text: `page ${page.number}: ${quoted(line, 120)}`, noun: MATCH });
        at = text.indexOf(asked, at + asked.length);
      }
    }
  }
  return lines;
}

/** One view of a PDF document, or why its options cannot be read. */
export function pdfView(
  view: PdfViewName,
  input: PdfViewInput,
  options: PdfViewOptions = {},
): PdfViewAnswer {
  const pages = pagesIn(options.pages, input.reading.pages.length);
  if (!pages.ok) return pages;
  const refs = markRefs(
    input.reading.marks.map((mark) => mark.id).concat(input.reading.threads.map((t) => t.mark)),
  );
  let lines: ViewLine[];
  let closing: string | undefined;
  if (view === 'find') {
    const q = options.q?.trim() ?? '';
    if (q === '') return { ok: false, message: 'find needs q: what to look for' };
    lines = findLines(input, q, pages.from, pages.to);
    closing = plural(lines.length, 'match', 'matches');
  } else if (view === 'overview') lines = overviewLines(input);
  else if (view === 'outline') lines = outlineLines(input);
  else if (view === 'text') lines = textLines(input, pages.from, pages.to);
  else if (view === 'fields') lines = fieldLines(input);
  else if (view === 'marks') lines = markLines(input, refs);
  else if (view === 'comments') lines = commentLines(input, refs);
  else lines = signatureLines(input);
  const fitted = fitLines({
    header: pdfHeader(input),
    lines,
    budget: options.budget ?? Math.floor(PDF_VIEW_MAX_CHARS / CHARS_PER_TOKEN),
    door: options.door ?? 'cli',
    ...(closing === undefined ? {} : { closing }),
    command: { cli: `livedoc pdf view ${view}`, mcp: 'read_pdf' },
  });
  return {
    ok: true,
    view,
    text: fitted.text,
    json: { view, kind: 'pdf', name: input.name, rev: input.rev, ...input.reading },
    fit: fitOf(fitted),
  };
}
