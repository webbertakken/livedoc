// A text box's words as they are typed (docs/specs/035-pdf-documents/editing-text.md "Typing"): its characters in
// reading order, each in the look of the fragment it came from. Typed text takes the look of the character before the
// caret, or of the one after it at the box's start. Pure: text and numbers only.

/** Characters of one look: `look` is the page object index of the fragment whose font, size and colour they take. */
export type BoxRun = { readonly text: string; readonly look: number };

/** A box's words, run by run; never two neighbouring runs of one look, never an empty run. */
export type BoxText = readonly BoxRun[];

/** Runs of one look joined, empty ones dropped. */
function merged(runs: readonly BoxRun[]): BoxRun[] {
  const out: BoxRun[] = [];
  for (const run of runs) {
    if (!run.text) continue;
    const last = out.at(-1);
    if (last && last.look === run.look)
      out[out.length - 1] = { text: last.text + run.text, look: run.look };
    else out.push(run);
  }
  return out;
}

/** The runs between two character indexes. */
function slice(text: BoxText, from: number, to: number): BoxRun[] {
  const out: BoxRun[] = [];
  let at = 0;
  for (const run of text) {
    const end = at + run.text.length;
    const start = Math.max(from, at);
    const stop = Math.min(to, end);
    if (start < stop) out.push({ text: run.text.slice(start - at, stop - at), look: run.look });
    at = end;
  }
  return out;
}

export const BoxText = {
  /**
   * Pieces as a box reads them (a fragment's characters, a space between two): every stretch of white space one
   * space, in the look of its first character, none at either end.
   */
  of: (pieces: readonly BoxRun[]): BoxText => {
    const out: BoxRun[] = [];
    let spaced = true;
    for (const { text, look } of pieces) {
      let kept = '';
      for (const character of text) {
        const space = /\s/.test(character);
        if (space && spaced) continue;
        kept += space ? ' ' : character;
        spaced = space;
      }
      out.push({ text: kept, look });
    }
    const runs = merged(out);
    const last = runs.at(-1);
    if (last?.text.endsWith(' ')) runs[runs.length - 1] = { ...last, text: last.text.slice(0, -1) };
    return merged(runs);
  },

  plain: (text: BoxText): string => text.map((run) => run.text).join(''),

  /** The look of the character typed at `at`: the one before it, or the one after at the start. */
  lookAt: (text: BoxText, at: number): number | null => {
    let start = 0;
    for (const run of text) {
      const end = start + run.text.length;
      if (at > start && at <= end) return run.look;
      start = end;
    }
    return text[0]?.look ?? null;
  },

  /**
   * The characters `from` to `to` replaced by `typed`, in the look at `from`; `fallback` where the box is empty, the
   * look its first character had.
   */
  replace: (text: BoxText, from: number, to: number, typed: string, fallback: number): BoxText => {
    const look = BoxText.lookAt(text, from) ?? fallback;
    const length = BoxText.plain(text).length;
    return merged([...slice(text, 0, from), { text: typed, look }, ...slice(text, to, length)]);
  },

  /** Each character's look, in order. */
  looks: (text: BoxText): number[] =>
    text.flatMap((run) => Array.from({ length: run.text.length }, () => run.look)),
} as const;
