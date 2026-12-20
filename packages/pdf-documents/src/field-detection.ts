// Detecting fields on a flat form (docs/specs/035-pdf-documents/building-fields.md "Detecting fields"): the blanks of
// one page, read from its lines and boxes and its text, each a text field or a tick box with the words that label it.
// A line or a run of underscores is a text field standing on it; a tick-sized box a tick box, several alike side by side
// one comb field; a box a line high a text field. Pure: the engine reads the page, the app names and makes the fields.
import {
  PDF_DETECT_COMB_MIN,
  PDF_DETECT_LABEL_ABOVE_PT,
  PDF_DETECT_LABEL_GAP_PT,
  PDF_DETECT_LINE_MIN_PT,
  PDF_DETECT_SQUARE_SLACK,
  PDF_DETECT_TEXT_HEIGHT_PT,
  PDF_DETECT_TEXT_MAX_HEIGHT_PT,
  PDF_DETECT_TEXT_MIN_HEIGHT_PT,
  PDF_DETECT_TICK_MAX_PT,
  PDF_DETECT_TICK_MIN_PT,
  PDF_DETECT_UNDERSCORES_MIN,
  PDF_FIELD_NAME_MAX_CHARS,
} from './limits';
import type { Box } from './mark';
import type { PageRules } from './page-rules';
import type { PageText } from './page-text';

/** A blank found: its type, its box in page space, its label's words ('' where none) and a comb's box count. */
export type DetectedBlank = {
  readonly type: 'text' | 'tick-box';
  readonly rect: Box;
  readonly label: string;
  readonly comb: number | null;
};

/** Words on one line of the page, as one run: their text and the box around them. */
type TextRun = { readonly text: string; readonly box: Box };

/** How close, in points, two edges count as one: a line drawn on a box's side, a box against the next. */
const TOUCH_PT = 1.5;
/** How much of a blank a field already there must cover for it to be passed over. */
const COVERED_SHARE = 0.5;
/** How much of a line words standing on it must span for it to be their underline, not a blank. */
const UNDERLINED_SHARE = 0.5;

const widthOf = (box: Box) => box[2] - box[0];
const heightOf = (box: Box) => box[3] - box[1];
const middleOf = (box: Box) => (box[1] + box[3]) / 2;
const areaOf = (box: Box) => Math.max(0, widthOf(box)) * Math.max(0, heightOf(box));
const overlapOf = (a: Box, b: Box): number =>
  areaOf([Math.max(a[0], b[0]), Math.max(a[1], b[1]), Math.min(a[2], b[2]), Math.min(a[3], b[3])]);
const around = (boxes: readonly Box[]): Box => [
  Math.min(...boxes.map((box) => box[0])),
  Math.min(...boxes.map((box) => box[1])),
  Math.max(...boxes.map((box) => box[2])),
  Math.max(...boxes.map((box) => box[3])),
];

/** The page's words, each its characters and the box around them; a run of underscores is a word of its own. */
function wordsOf(text: PageText): TextRun[] {
  const words: TextRun[] = [];
  let chars = '';
  let boxes: Box[] = [];
  const close = () => {
    if (chars !== '' && boxes.length > 0) words.push({ text: chars, box: around(boxes) });
    chars = '';
    boxes = [];
  };
  for (let at = 0; at < text.text.length; at += 1) {
    const char = text.text[at]!;
    const [left, bottom, right, top] = text.boxes.subarray(at * 4, at * 4 + 4);
    const box: Box = [left!, bottom!, right!, top!];
    if (/\s/.test(char) || (areaOf(box) === 0 && right === left)) {
      close();
      continue;
    }
    // An underscore starts or ends a word: a label typed against its blank stays a label.
    if (chars !== '' && (char === '_') !== chars.endsWith('_')) close();
    chars += char;
    boxes.push(box);
  }
  close();
  return words;
}

const isUnderscores = (word: TextRun) => /^_+$/.test(word.text);

/** Words gathered into runs along their lines, in the page's order: a word joins the last where it follows on its line. */
function runsOf(words: readonly TextRun[]): TextRun[] {
  const runs: TextRun[] = [];
  for (const word of words) {
    const last = runs.at(-1);
    const height = Math.max(heightOf(word.box), 1);
    const sameLine = last && Math.abs(middleOf(last.box) - middleOf(word.box)) <= height / 2;
    const gap = last ? word.box[0] - last.box[2] : Infinity;
    if (last && sameLine && gap >= -TOUCH_PT && gap <= height * 1.5)
      runs[runs.length - 1] = {
        text: `${last.text} ${word.text}`,
        box: around([last.box, word.box]),
      };
    else runs.push(word);
  }
  return runs;
}

// A character a label may close with that its name leaves out: an underscore, a colon, or spacing.
const isClosing = (character: string): boolean =>
  character === '_' || character === ':' || /\s/u.test(character);

/** `label` without the closing characters it ends with, read from the end: linear however many there are. */
function withoutClosing(label: string): string {
  let end = label.length;
  while (end > 0 && isClosing(label[end - 1]!)) end -= 1;
  return label.slice(0, end);
}

/** A label's words as a field's name: no closing colon or underscores, a dot a space, within a name's length. */
const nameOf = (label: string): string =>
  withoutClosing(label)
    .replace(/\./g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, PDF_FIELD_NAME_MAX_CHARS)
    .trim();

const isTickSized = (box: Box): boolean => {
  const [short, long] = [
    Math.min(widthOf(box), heightOf(box)),
    Math.max(widthOf(box), heightOf(box)),
  ];
  return (
    short >= PDF_DETECT_TICK_MIN_PT &&
    long <= PDF_DETECT_TICK_MAX_PT &&
    long <= short * (1 + PDF_DETECT_SQUARE_SLACK)
  );
};

const isTextBox = (box: Box): boolean =>
  heightOf(box) >= PDF_DETECT_TEXT_MIN_HEIGHT_PT &&
  heightOf(box) <= PDF_DETECT_TEXT_MAX_HEIGHT_PT &&
  widthOf(box) >= PDF_DETECT_LINE_MIN_PT;

/** Tick-sized boxes alike, side by side, each starting where the last ends: the rows of a comb, and the rest alone. */
function combsOf(boxes: readonly Box[]): { combs: Box[][]; alone: Box[] } {
  const sorted = boxes.toSorted((a, b) => a[1] - b[1] || a[0] - b[0]);
  const rows: Box[][] = [];
  for (const box of sorted) {
    const row = rows.at(-1);
    const last = row?.at(-1);
    const alike =
      last &&
      Math.abs(box[1] - last[1]) <= TOUCH_PT &&
      Math.abs(heightOf(box) - heightOf(last)) <= TOUCH_PT &&
      Math.abs(widthOf(box) - widthOf(last)) <= TOUCH_PT &&
      Math.abs(box[0] - last[2]) <= TOUCH_PT;
    if (row && alike) row.push(box);
    else rows.push([box]);
  }
  return {
    combs: rows.filter((row) => row.length >= PDF_DETECT_COMB_MIN),
    alone: rows.filter((row) => row.length < PDF_DETECT_COMB_MIN).flat(),
  };
}

/** The nearest run to the left of `box` on its line, at most the label gap away. */
const leftOf = (runs: readonly TextRun[], box: Box): TextRun | undefined =>
  runs
    .filter(
      ({ box: run }) =>
        run[2] <= box[0] + TOUCH_PT &&
        box[0] - run[2] <= PDF_DETECT_LABEL_GAP_PT &&
        middleOf(run) >= box[1] - TOUCH_PT &&
        middleOf(run) <= box[3] + TOUCH_PT,
    )
    .toSorted((a, b) => b.box[2] - a.box[2])[0];

/** The nearest run to the right of `box` on its line, at most the label gap away. */
const rightOf = (runs: readonly TextRun[], box: Box): TextRun | undefined =>
  runs
    .filter(
      ({ box: run }) =>
        run[0] >= box[2] - TOUCH_PT &&
        run[0] - box[2] <= PDF_DETECT_LABEL_GAP_PT &&
        middleOf(run) >= box[1] - TOUCH_PT &&
        middleOf(run) <= box[3] + TOUCH_PT,
    )
    .toSorted((a, b) => a.box[0] - b.box[0])[0];

/** The nearest run just above `box` and over it. */
const aboveOf = (runs: readonly TextRun[], box: Box): TextRun | undefined =>
  runs
    .filter(
      ({ box: run }) =>
        run[1] >= box[3] - TOUCH_PT &&
        run[1] - box[3] <= PDF_DETECT_LABEL_ABOVE_PT &&
        run[0] < box[2] &&
        run[2] > box[0],
    )
    .toSorted((a, b) => a.box[1] - b.box[1])[0];

/** A blank standing on a line from `left` to `right` at `y`, its label read; null where words underline it. */
function onLine(
  runs: readonly TextRun[],
  left: number,
  right: number,
  y: number,
): DetectedBlank | null {
  const standing = runs.filter(
    ({ box }) =>
      box[1] >= y - TOUCH_PT * 2 &&
      box[1] <= y + PDF_DETECT_TEXT_HEIGHT_PT &&
      box[0] < right &&
      box[2] > left,
  );
  const spanned = standing.reduce(
    (sum, { box }) => sum + Math.min(box[2], right) - Math.max(box[0], left),
    0,
  );
  if (spanned > (right - left) * UNDERLINED_SHARE) return null;
  // Words standing on the line at its left end label it, the field starting after them.
  const first = standing.find(({ box }) => box[0] <= left + TOUCH_PT * 4);
  const start = first ? first.box[2] + TOUCH_PT : left;
  if (right - start < PDF_DETECT_LINE_MIN_PT / 2) return null;
  const rect: Box = [start, y, right, y + PDF_DETECT_TEXT_HEIGHT_PT];
  const label = first ?? leftOf(runs, rect) ?? aboveOf(runs, rect);
  return { type: 'text', rect, label: nameOf(label?.text ?? ''), comb: null };
}

const holdsWords = (runs: readonly TextRun[], box: Box): boolean =>
  runs.some(({ box: run }) => {
    const x = (run[0] + run[2]) / 2;
    const y = middleOf(run);
    return x > box[0] && x < box[2] && y > box[1] && y < box[3];
  });

export const FieldDetection = {
  /**
   * The blanks of one page, in reading order (top to bottom, then left to right); a blank mostly covered by a field
   * already there (`taken`), or by a blank found before it, is passed over.
   */
  blanks: (
    rules: PageRules,
    text: PageText | null,
    taken: readonly Box[] = [],
  ): DetectedBlank[] => {
    const words = text ? wordsOf(text) : [];
    const runs = runsOf(words.filter((word) => !isUnderscores(word)));
    const found: DetectedBlank[] = [];
    // Underscores typed in a row.
    for (const word of words) {
      if (!isUnderscores(word) || word.text.length < PDF_DETECT_UNDERSCORES_MIN) continue;
      const rect: Box = [
        word.box[0],
        word.box[1],
        word.box[2],
        word.box[1] + PDF_DETECT_TEXT_HEIGHT_PT,
      ];
      const label = leftOf(runs, rect) ?? aboveOf(runs, rect);
      found.push({ type: 'text', rect, label: nameOf(label?.text ?? ''), comb: null });
    }
    // Level lines long enough to write on.
    for (const [x1, y1, x2, y2] of rules.lines) {
      if (Math.abs(y1 - y2) > TOUCH_PT || Math.abs(x2 - x1) < PDF_DETECT_LINE_MIN_PT) continue;
      const blank = onLine(runs, Math.min(x1, x2), Math.max(x1, x2), Math.min(y1, y2));
      if (blank) found.push(blank);
    }
    // Boxes: tick boxes, combs and text boxes, none holding words.
    const empty = rules.boxes.filter((box) => !holdsWords(runs, box));
    const { combs, alone } = combsOf(empty.filter(isTickSized));
    for (const row of combs) {
      const rect = around(row);
      const label = leftOf(runs, rect) ?? aboveOf(runs, rect);
      found.push({ type: 'text', rect, label: nameOf(label?.text ?? ''), comb: row.length });
    }
    for (const rect of alone) {
      const label = rightOf(runs, rect) ?? leftOf(runs, rect) ?? aboveOf(runs, rect);
      found.push({ type: 'tick-box', rect, label: nameOf(label?.text ?? ''), comb: null });
    }
    for (const rect of empty.filter(isTextBox)) {
      const label = leftOf(runs, rect) ?? aboveOf(runs, rect);
      found.push({ type: 'text', rect, label: nameOf(label?.text ?? ''), comb: null });
    }
    const kept: DetectedBlank[] = [];
    for (const blank of found.toSorted((a, b) => b.rect[3] - a.rect[3] || a.rect[0] - b.rect[0])) {
      const covered = [...taken, ...kept.map(({ rect }) => rect)].some(
        (other) => overlapOf(other, blank.rect) > areaOf(blank.rect) * COVERED_SHARE,
      );
      if (!covered) kept.push(blank);
    }
    return kept;
  },
  nameOf,
} as const;
