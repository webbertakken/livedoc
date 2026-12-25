// Word wrapping for arrow labels (docs/specs/008-canvas/arrow-labels.md).
//
// A layout wraps the same label at many widths before it settles on one. So a text is measured once, word by word
// (measuredText), every trial wrap only adds widths up, and the lines are written for the wrap that is kept.

export type TextMeasure = (s: string) => number;

type WrappedText = { lines: string[]; width: number };

/** A wrap of a measured text: how wide and how many lines it is, and its lines when they are asked for. */
export type MeasuredWrap = { width: number; lineCount: number; lines: () => string[] };

export type MeasuredText = {
  longestWord: number;
  /** Greedy wrap at `maxWidth`, keeping the author's explicit line breaks. A word wider than `maxWidth` sits on its
   *  own line unbroken. */
  greedy: (maxWidth: number) => MeasuredWrap;
  /** The narrowest wrap with the same line count as the greedy wrap at `maxWidth`, so a two-line label splits evenly
   *  instead of stranding a word. */
  balanced: (maxWidth: number) => MeasuredWrap;
};

// Binary-search steps for the balanced width; 8 halvings of a <= 320px range
// land within about a pixel.
const BALANCE_STEPS = 8;

export function measuredText(text: string, measure: TextMeasure): MeasuredText {
  const space = measure(' ');
  const paragraphs = text.split('\n').map((line) => {
    const words = line.split(/\s+/).filter(Boolean);
    return { words, widths: words.map(measure) };
  });
  const longestWord = paragraphs.reduce(
    (widest, p) => p.widths.reduce((most, w) => Math.max(most, w), widest),
    0,
  );

  // Every line of the greedy wrap, as the words of its paragraph it takes and its width.
  const eachLine = (
    maxWidth: number,
    line: (words: readonly string[], from: number, to: number, width: number) => void,
  ) => {
    for (const { words, widths } of paragraphs) {
      let from = 0;
      let width = widths[0] ?? 0;
      for (let i = 1; i < widths.length; i++) {
        const next = width + space + widths[i]!;
        if (next <= maxWidth) width = next;
        else {
          line(words, from, i, width);
          from = i;
          width = widths[i]!;
        }
      }
      line(words, from, words.length, width);
    }
  };

  const greedy = (maxWidth: number): MeasuredWrap => {
    let lineCount = 0;
    let widest = 0;
    eachLine(maxWidth, (_words, _from, _to, width) => {
      lineCount++;
      widest = Math.max(widest, width);
    });
    const lines = () => {
      const out: string[] = [];
      eachLine(maxWidth, (words, from, to) => out.push(words.slice(from, to).join(' ')));
      return out;
    };
    return { width: widest, lineCount, lines };
  };

  const balance = (maxWidth: number): MeasuredWrap => {
    const first = greedy(maxWidth);
    if (first.lineCount <= 1) return first;
    let lo = longestWord;
    let hi = first.width;
    let best = first;
    for (let i = 0; i < BALANCE_STEPS && lo < hi; i++) {
      const mid = (lo + hi) / 2;
      const trial = greedy(mid);
      if (trial.lineCount <= first.lineCount) {
        best = trial;
        hi = trial.width;
      } else {
        lo = mid + 0.01;
      }
    }
    // The search stops within a pixel of the optimum; one wrap at the exact
    // lower bound catches the case where it is reachable.
    const floor = greedy(lo);
    if (floor.lineCount <= first.lineCount && floor.width < best.width) best = floor;
    return best;
  };
  const balancedAt = new Map<number, MeasuredWrap>();
  return {
    longestWord,
    greedy,
    balanced: (maxWidth) => {
      const known = balancedAt.get(maxWidth) ?? balance(maxWidth);
      balancedAt.set(maxWidth, known);
      return known;
    },
  };
}

/** `MeasuredText.balanced`, for a text wrapped once. */
export function wrapBalanced(text: string, maxWidth: number, measure: TextMeasure): WrappedText {
  const wrap = measuredText(text, measure).balanced(maxWidth);
  return { lines: wrap.lines(), width: wrap.width };
}
