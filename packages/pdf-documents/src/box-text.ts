// A text box's words as they are typed (docs/specs/035-pdf-documents/editing-text.md "Typing", "Formatting"): its
// characters in reading order, each in the look of the fragment it came from and the format it was given. Typed text
// takes the look and the format of the character before the caret, or of the one after it at the box's start. Pure:
// text and numbers only.
import { RunFormat, type RunFormatPatch } from './text-format';

/**
 * Characters of one look and one format: `look` is the page object index of the fragment whose font, size and colour
 * they take, `format` what they change of it.
 */
export type BoxRun = { readonly text: string; readonly look: number; readonly format?: RunFormat };

/** A box's words, run by run; never two neighbouring runs of one look and format, never an empty run. */
export type BoxText = readonly BoxRun[];

const run = (text: string, look: number, format: RunFormat | undefined): BoxRun =>
  format ? { text, look, format } : { text, look };

/** Runs of one look and format joined, empty ones dropped. */
function merged(runs: readonly BoxRun[]): BoxRun[] {
  const out: BoxRun[] = [];
  for (const each of runs) {
    if (!each.text) continue;
    const last = out.at(-1);
    if (last && last.look === each.look && RunFormat.same(last.format, each.format))
      out[out.length - 1] = run(last.text + each.text, each.look, each.format);
    else out.push(each);
  }
  return out;
}

/** The runs between two character indexes. */
function slice(text: BoxText, from: number, to: number): BoxRun[] {
  const out: BoxRun[] = [];
  let at = 0;
  for (const each of text) {
    const end = at + each.text.length;
    const start = Math.max(from, at);
    const stop = Math.min(to, end);
    if (start < stop) out.push(run(each.text.slice(start - at, stop - at), each.look, each.format));
    at = end;
  }
  return out;
}

const lengthOf = (text: BoxText) => text.reduce((sum, each) => sum + each.text.length, 0);

/** Each character, one entry per UTF-16 unit, of a run's. */
const perCharacter = <T>(text: BoxText, of: (run: BoxRun) => T): T[] =>
  text.flatMap((each) => Array.from({ length: each.text.length }, () => of(each)));

export const BoxText = {
  /**
   * Pieces as a box reads them (a fragment's characters, a space between two): every stretch of white space one
   * space, in the look of its first character, none at either end.
   */
  of: (pieces: readonly BoxRun[]): BoxText => {
    const out: BoxRun[] = [];
    let spaced = true;
    for (const { text, look, format } of pieces) {
      let kept = '';
      for (const character of text) {
        const space = /\s/.test(character);
        if (space && spaced) continue;
        kept += space ? ' ' : character;
        spaced = space;
      }
      out.push(run(kept, look, format));
    }
    const runs = merged(out);
    const last = runs.at(-1);
    if (last?.text.endsWith(' ')) runs[runs.length - 1] = { ...last, text: last.text.slice(0, -1) };
    return merged(runs);
  },

  plain: (text: BoxText): string => text.map((each) => each.text).join(''),

  /** The run whose look and format a character typed at `at` takes: the one before it, or after it at the start. */
  runAt: (text: BoxText, at: number): BoxRun | null => {
    let start = 0;
    for (const each of text) {
      const end = start + each.text.length;
      if (at > start && at <= end) return each;
      start = end;
    }
    return text[0] ?? null;
  },

  /** The look of the character typed at `at`. */
  lookAt: (text: BoxText, at: number): number | null => BoxText.runAt(text, at)?.look ?? null,

  /**
   * The characters `from` to `to` replaced by `typed`, in the look and the format at `from`; `fallback` where the box
   * is empty, the look its first character had.
   */
  replace: (text: BoxText, from: number, to: number, typed: string, fallback: number): BoxText => {
    const at = BoxText.runAt(text, from);
    return merged([
      ...slice(text, 0, from),
      run(typed, at?.look ?? fallback, at?.format),
      ...slice(text, to, lengthOf(text)),
    ]);
  },

  /** The characters `from` to `to` replaced by `put`, in the look and the format of `like`. */
  put: (text: BoxText, from: number, to: number, put: string, like: BoxRun): BoxText =>
    merged([
      ...slice(text, 0, from),
      run(put, like.look, like.format),
      ...slice(text, to, lengthOf(text)),
    ]),

  /**
   * The characters `from` to `to` (at least one) replaced by `put`, in the look and the format of the first of them
   * (editing-text.md "Find and replace").
   */
  swap: (text: BoxText, from: number, to: number, put: string): BoxText => {
    const first = BoxText.runAt(text, from + 1);
    return merged([
      ...slice(text, 0, from),
      ...(first ? [run(put, first.look, first.format)] : []),
      ...slice(text, to, lengthOf(text)),
    ]);
  },

  /** The runs between two character indexes, as they are formatted. */
  between: (text: BoxText, from: number, to: number): BoxText => merged(slice(text, from, to)),

  /**
   * The characters `from` to `to` with the patch applied to each one's format; a patch read of each run where what it
   * sets depends on the run's look.
   */
  format: (
    text: BoxText,
    from: number,
    to: number,
    patch: RunFormatPatch | ((run: BoxRun) => RunFormatPatch),
  ): BoxText =>
    merged([
      ...slice(text, 0, from),
      ...slice(text, from, to).map((each) =>
        run(
          each.text,
          each.look,
          RunFormat.patch(each.format, typeof patch === 'function' ? patch(each) : patch),
        ),
      ),
      ...slice(text, to, lengthOf(text)),
    ]),

  /** Each character's look, in order. */
  looks: (text: BoxText): number[] => perCharacter(text, (each) => each.look),

  /** Each character's format, in order. */
  formats: (text: BoxText): (RunFormat | undefined)[] => perCharacter(text, (each) => each.format),
} as const;
