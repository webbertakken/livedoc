// A PDF document changeset's operations read from their text (docs/specs/035-pdf-documents/agents.md "How a changeset
// is written"): one operation a line, words split as a text changeset's are, blank lines and `#` comments skipped. The
// first line that does not read refuses the changeset, naming what the grammar wanted.
import { isQuotedWord, tokeniseLine, type LineWord } from '@livedoc/api-schema';
import type { TextMarkKind } from '../mark';
import {
  PDF_CHANGESET_MAX_CHARS,
  PDF_CHANGESET_MAX_OPERATIONS,
  type PdfOp,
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
