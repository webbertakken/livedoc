// A PDF document changeset's operations read from their text (docs/specs/035-pdf-documents/agents.md "How a changeset
// is written"): one operation a line, words split as a text changeset's are, blank lines and `#` comments skipped. The
// first line that does not read refuses the changeset, naming what the grammar wanted.
import { isQuotedWord, tokeniseLine, type LineWord } from '@livedoc/api-schema';
import type { TextMarkKind } from '../mark';
import { PDF_MAX_PAGES } from '../limits';
import {
  PDF_CHANGESET_MAX_CHARS,
  PDF_CHANGESET_MAX_OPERATIONS,
  PDF_PROPERTY_KEYS,
  type PdfOp,
  type PdfPageList,
  type PdfOpLine,
  type PdfOpName,
  type PdfOpRejection,
  type PdfTextTarget,
} from './pdf-ops';

/** How each operation is written, as a refusal names it. */
export const PDF_OP_USAGE: Readonly<Record<PdfOpName, string>> = {
  highlight: 'highlight "<text>" [--page <n>]',
  underline: 'underline "<text>" [--page <n>]',
  strikethrough: 'strikethrough "<text>" [--page <n>]',
  note: 'note "<text>" "<words>" [--page <n>], or note page <n> <x> <y> "<words>"',
  comment: 'comment "<text>" "<words>" [--page <n>], or comment <ref> "<words>"',
  resolve: 'resolve <ref>',
  reopen: 'reopen <ref>',
  fill: 'fill "<field>" "<value>"',
  remove: 'remove <ref>',
  'replace-text': 'replace-text "<old>" "<new>" [--page <n>]',
  pages:
    'pages rotate <pages> 90|180|270|-90, pages move <pages> before|after <n>, pages delete <pages>, ' +
    'pages insert-blank before|after <n>, or pages insert-from <document> before|after <n>',
  bookmark:
    'bookmark add "<title>" page <n>, bookmark rename "<title>" "<new>", bookmark delete "<title>", or ' +
    'bookmark move "<title>" before|after|inside "<title>"',
  properties: 'properties title|author|subject|keywords "<value>"',
  'allow-invalidating-signatures': 'allow-invalidating-signatures, a line of its own',
};

const OP_NAMES = Object.keys(PDF_OP_USAGE) as PdfOpName[];
const isOpName = (word: string): word is PdfOpName => (OP_NAMES as string[]).includes(word);

const MARK_KINDS: Readonly<Partial<Record<PdfOpName, TextMarkKind>>> = {
  highlight: 'highlight',
  underline: 'underline',
  strikethrough: 'strikeout',
};

const CLOSING_QUOTE = 'a closing "';
const UNCLOSED_HINT = ' (a quoted text ends on its line: write \\n for a line break in it)';
const WHOLE = /^[0-9]+$/;
const NUMBER = /^-?[0-9]+(?:\.[0-9]+)?$/;

/** What a line wanted, thrown from deep in its reading and caught once per line. */
class Refusal extends Error {}

const quoted = (word: LineWord | undefined, what: string): string => {
  if (!word || !isQuotedWord(word)) throw new Refusal(`${what} as a quoted text`);
  if (word.value.trim() === '') throw new Refusal(`${what}, not empty`);
  return word.value;
};

const bare = (word: LineWord | undefined, what: string): string => {
  if (!word || isQuotedWord(word) || word.value === '') throw new Refusal(what);
  return word.value;
};

const pageNumber = (word: LineWord | undefined): number => {
  const value = word && !isQuotedWord(word) ? word.value : '';
  if (!WHOLE.test(value) || Number(value) < 1) throw new Refusal('a page number, from 1');
  return Number(value);
};

const point = (word: LineWord | undefined, what: string): number => {
  const value = word && !isQuotedWord(word) ? word.value : '';
  if (!NUMBER.test(value)) throw new Refusal(`${what} in points`);
  return Number(value);
};

/** The words left once a trailing `--page <n>` is taken, and the page it names. */
function pageFlag(words: readonly LineWord[]): { words: LineWord[]; page: number | null } {
  const at = words.findIndex((word) => !isQuotedWord(word) && word.value === '--page');
  if (at < 0) return { words: [...words], page: null };
  if (at !== words.length - 2) throw new Refusal('--page <n> at the line’s end');
  return { words: words.slice(0, at), page: pageNumber(words[at + 1]) };
}

const PAGE_LIST = /^[0-9]+(?:-[0-9]+)?(?:,[0-9]+(?:-[0-9]+)?)*$/;

/** Pages as written, `3`, `3-7` or `1,3-4`: their numbers in order, each once. */
const pageList = (word: LineWord | undefined): PdfPageList => {
  const written = word && !isQuotedWord(word) ? word.value : '';
  if (!PAGE_LIST.test(written)) throw new Refusal('pages as 3, 3-7 or 1,3-4');
  const numbers = new Set<number>();
  for (const part of written.split(',')) {
    const [first, last = first] = part.split('-').map(Number) as [number, number?];
    if (first < 1 || last < first) throw new Refusal('pages from 1, each range rising');
    if (last - first >= PDF_MAX_PAGES) throw new Refusal(`at most ${PDF_MAX_PAGES} pages`);
    for (let n = first; n <= last; n += 1) numbers.add(n);
  }
  return { numbers: [...numbers].sort((a, b) => a - b), written };
};

const oneOf = <T extends string>(
  word: LineWord | undefined,
  all: readonly T[],
  what: string,
): T => {
  const value = word && !isQuotedWord(word) ? word.value : '';
  if (!(all as readonly string[]).includes(value)) throw new Refusal(`${what}: ${all.join(', ')}`);
  return value as T;
};

const TURNS = { '90': 90, '180': 180, '270': 270, '-90': 270 } as const;

function pagesOperation(all: readonly LineWord[]): PdfOp {
  const what = oneOf(
    all[0],
    ['rotate', 'move', 'delete', 'insert-blank', 'insert-from'] as const,
    'pages',
  );
  switch (what) {
    case 'rotate':
      done(all, 3);
      return {
        op: 'pages-rotate',
        pages: pageList(all[1]),
        turn: TURNS[oneOf(all[2], ['90', '180', '270', '-90'] as const, 'a turn')],
      };
    case 'move':
      done(all, 4);
      return {
        op: 'pages-move',
        pages: pageList(all[1]),
        side: oneOf(all[2], ['before', 'after'] as const, 'where'),
        at: pageNumber(all[3]),
      };
    case 'delete':
      done(all, 2);
      return { op: 'pages-delete', pages: pageList(all[1]) };
    case 'insert-blank':
      done(all, 3);
      return {
        op: 'pages-insert-blank',
        side: oneOf(all[1], ['before', 'after'] as const, 'where'),
        at: pageNumber(all[2]),
      };
    case 'insert-from':
      done(all, 4);
      return {
        op: 'pages-insert-from',
        document: bare(all[1], 'the document’s id'),
        side: oneOf(all[2], ['before', 'after'] as const, 'where'),
        at: pageNumber(all[3]),
      };
  }
}

function bookmarkOperation(all: readonly LineWord[]): PdfOp {
  const what = oneOf(all[0], ['add', 'rename', 'delete', 'move'] as const, 'bookmark');
  const title = quoted(all[1], 'the bookmark’s title');
  switch (what) {
    case 'add':
      done(all, 4);
      oneOf(all[2], ['page'] as const, 'then');
      return { op: 'bookmark-add', title, page: pageNumber(all[3]) };
    case 'rename':
      done(all, 3);
      return { op: 'bookmark-rename', title, to: quoted(all[2], 'its new title') };
    case 'delete':
      done(all, 2);
      return { op: 'bookmark-delete', title };
    case 'move':
      done(all, 4);
      return {
        op: 'bookmark-move',
        title,
        side: oneOf(all[2], ['before', 'after', 'inside'] as const, 'where'),
        other: quoted(all[3], 'the other bookmark’s title'),
      };
  }
}

const done = (words: readonly LineWord[], count: number): void => {
  if (words.length > count) throw new Refusal(`nothing after word ${count + 1}`);
};

function operation(name: PdfOpName, all: readonly LineWord[]): PdfOp {
  const kind = MARK_KINDS[name];
  if (kind) {
    const { words, page } = pageFlag(all);
    done(words, 1);
    return { op: 'mark', kind, target: { text: quoted(words[0], 'the text'), page } };
  }
  switch (name) {
    case 'note': {
      if (all[0] && !isQuotedWord(all[0]) && all[0].value === 'page') {
        done(all, 5);
        return {
          op: 'note',
          at: {
            kind: 'place',
            page: pageNumber(all[1]),
            x: point(all[2], 'x'),
            y: point(all[3], 'y'),
          },
          words: quoted(all[4], 'the words'),
        };
      }
      const { words, page } = pageFlag(all);
      done(words, 2);
      const target: PdfTextTarget = { text: quoted(words[0], 'the text'), page };
      return { op: 'note', at: { kind: 'text', target }, words: quoted(words[1], 'the words') };
    }
    case 'comment': {
      if (all[0] && !isQuotedWord(all[0])) {
        done(all, 2);
        return {
          op: 'comment',
          on: { kind: 'ref', ref: bare(all[0], 'a ref') },
          words: quoted(all[1], 'the words'),
        };
      }
      const { words, page } = pageFlag(all);
      done(words, 2);
      const target: PdfTextTarget = { text: quoted(words[0], 'the text'), page };
      return { op: 'comment', on: { kind: 'text', target }, words: quoted(words[1], 'the words') };
    }
    case 'fill': {
      done(all, 2);
      const field = all[0]?.value ?? '';
      if (field === '') throw new Refusal('the field’s name');
      const value = all[1];
      if (!value) throw new Refusal('the value');
      return { op: 'fill', field, value: value.value };
    }
    case 'replace-text': {
      const { words, page } = pageFlag(all);
      done(words, 2);
      const target: PdfTextTarget = { text: quoted(words[0], 'the text to replace'), page };
      const to = words[1];
      if (!to || !isQuotedWord(to)) throw new Refusal('the new text as a quoted text');
      return { op: 'replace-text', target, to: to.value };
    }
    case 'pages':
      return pagesOperation(all);
    case 'bookmark':
      return bookmarkOperation(all);
    case 'properties': {
      done(all, 2);
      const value = all[1];
      if (!value || !isQuotedWord(value)) throw new Refusal('the value as a quoted text');
      return {
        op: 'properties',
        key: oneOf(all[0], PDF_PROPERTY_KEYS, 'a property'),
        value: value.value,
      };
    }
    case 'allow-invalidating-signatures':
      done(all, 0);
      return { op: 'allow-invalidating-signatures' };
    default:
      done(all, 1);
      return name === 'remove'
        ? { op: 'remove', ref: bare(all[0], 'a ref') }
        : { op: name as 'resolve' | 'reopen', ref: bare(all[0], 'a ref') };
  }
}

const refusal = (line: number, operation: number, message: string): PdfOpRejection => ({
  error: 'invalid_operation',
  line,
  operation,
  message,
});

/** One line read as its operation, or why it does not read. */
function readLine(text: string, line: number, index: number): PdfOpLine | PdfOpRejection {
  if (text.trimStart().startsWith('['))
    return refusal(line, index, 'operations as text, one a line, not a JSON list of them');
  const tokens = tokeniseLine(text);
  if ('error' in tokens)
    return refusal(
      line,
      index,
      `column ${tokens.error.column}: expected ${tokens.error.expected}${
        tokens.error.expected === CLOSING_QUOTE ? UNCLOSED_HINT : ''
      }`,
    );
  const [head, ...rest] = tokens.words;
  const name = head && !isQuotedWord(head) ? head.value : '';
  if (!isOpName(name)) return refusal(line, index, `an operation: ${OP_NAMES.join(', ')}`);
  try {
    return { line, operation: index, op: operation(name, rest) };
  } catch (error) {
    if (!(error instanceof Refusal)) throw error;
    return refusal(line, index, `${error.message}: ${PDF_OP_USAGE[name]}`);
  }
}

/** The changeset's operations in order, or the first refusal. */
export function parsePdfOps(
  text: string,
): { ok: true; ops: PdfOpLine[] } | ({ ok: false } & PdfOpRejection) {
  if (text.length > PDF_CHANGESET_MAX_CHARS)
    return {
      ok: false,
      ...refusal(0, 0, `at most ${PDF_CHANGESET_MAX_CHARS} characters of operations`),
    };
  const lines = text
    .split('\n')
    .map((source, i) => ({
      source: source.endsWith('\r') ? source.slice(0, -1) : source,
      line: i + 1,
    }))
    .filter(({ source }) => {
      const trimmed = source.trim();
      return trimmed !== '' && !trimmed.startsWith('#');
    });
  if (lines.length === 0) return { ok: false, ...refusal(0, 0, 'at least one operation') };
  if (lines.length > PDF_CHANGESET_MAX_OPERATIONS)
    return {
      ok: false,
      ...refusal(0, 0, `at most ${PDF_CHANGESET_MAX_OPERATIONS} operations; ${lines.length} given`),
    };
  const ops: PdfOpLine[] = [];
  for (const [i, { source, line }] of lines.entries()) {
    const read = readLine(source, line, i + 1);
    if ('error' in read) return { ok: false, ...read };
    ops.push(read);
  }
  return { ok: true, ops };
}
