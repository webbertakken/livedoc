// The rows of Remove hidden information drawn on pages (docs/specs/035-pdf-documents/redaction-and-protection.md "What
// each row reads and removes"), read from the page objects of the page's own content: what is in a layer off, hidden
// text, recognised text, cropped-off content, and text a picture or shape overlaps. Each object is judged once, by the
// first of those it is; the ones ticked are taken out of the page, whose content is then written again. An object
// inside a form is judged with its form: the form is the page's object.
import type { HiddenKind } from '../hidden-information';
import { PDF_HIDDEN_WHITE_LEVEL } from '../limits';
import type { Box } from '../mark';
import { LAYER_OFF_KEY } from './hidden-layers-file';
import { clipBoxOf } from './object-crop';
import { shownBox } from './page-boxes-read';
import type { ReaderFile } from './reader-file';

/** The rows read from the pages' objects. */
export type PageHiddenKind = Extract<
  HiddenKind,
  'hiddenLayers' | 'hiddenText' | 'recognisedText' | 'croppedContent' | 'overlapping'
>;

export const PAGE_HIDDEN_KINDS: readonly PageHiddenKind[] = [
  'hiddenLayers',
  'hiddenText',
  'recognisedText',
  'croppedContent',
  'overlapping',
];

// FPDF_PAGEOBJ_TEXT, FPDF_PAGEOBJ_PATH and FPDF_PAGEOBJ_IMAGE.
const OBJECT_TEXT = 1;
const OBJECT_PATH = 2;
const OBJECT_IMAGE = 3;
// FPDF_TEXTRENDERMODE_INVISIBLE; and the modes that stroke the glyphs without filling them.
const TEXT_INVISIBLE = 3;
const TEXT_STROKED_ONLY: ReadonlySet<number> = new Set([1, 5]);
// FPDF_TEXTRENDERMODE_FILL_CLIP, the first of the four that clip what follows.
const TEXT_CLIPS_FROM = 4;
// FPDF_OBJECT_UNKNOWN: a mark's parameter that is not there.
const PARAM_NONE = 0;

/** One object of the page as judged: its kind, what it draws, and the box of what it shows, if anything. */
type Fact = {
  readonly type: number;
  /** In a layer, or a membership of layers, that is off. */
  readonly off: boolean;
  /** Whether it draws anything: invisible text and a path neither filled nor stroked do not. */
  readonly draws: boolean;
  /** A path filled, or a picture: what covers what is under it. */
  readonly covers: boolean;
  /** Text in white. */
  readonly white: boolean;
  /** Its bounds cut by its clip; empty where its clip leaves nothing; null where the reader gives no bounds. */
  readonly box: Box | 'clipped' | null;
};

/** Whether an object shows a box: one clipped away, or the reader gave no bounds of, does not. */
export const shows = (box: Fact['box']): box is Box => box !== null && box !== 'clipped';

export const overlaps = (a: Box, b: Box): boolean =>
  a[0] < b[2] && b[0] < a[2] && a[1] < b[3] && b[1] < a[3];

const contains = (outer: Box, inner: Box): boolean =>
  outer[0] <= inner[0] && outer[1] <= inner[1] && outer[2] >= inner[2] && outer[3] >= inner[3];

/** Whether an object is in content marked off: a mark whose layer or membership carries `LAYER_OFF_KEY`. */
function isOff(file: ReaderFile, object: number): boolean {
  const { p } = file;
  for (let at = p.FPDFPageObj_CountMarks(object) - 1; at >= 0; at -= 1) {
    const mark = p.FPDFPageObj_GetMark(object, at);
    if (mark && p.FPDFPageObjMark_GetParamValueType(mark, LAYER_OFF_KEY) !== PARAM_NONE)
      return true;
  }
  return false;
}

/** The box of what an object shows: its bounds cut by its clip. */
export function boxOf(file: ReaderFile, object: number, at: number): Fact['box'] {
  if (!file.p.FPDFPageObj_GetBounds(object, at, at + 4, at + 8, at + 12)) return null;
  const [left, bottom, right, top] = [0, 4, 8, 12].map((offset) =>
    file.held(file.runtime.getValue(at + offset, 'float')),
  ) as [number, number, number, number];
  const clip = clipBoxOf(file, object);
  if (!clip) return [left, bottom, right, top];
  const box: Box = [
    Math.max(left, clip[0]),
    Math.max(bottom, clip[1]),
    Math.min(right, clip[2]),
    Math.min(top, clip[3]),
  ];
  return box[2] > box[0] && box[3] > box[1] ? box : 'clipped';
}

/** Whether every channel of a colour the reader reads is white enough; false where it reads none (a pattern). */
function isWhite(
  file: ReaderFile,
  object: number,
  at: number,
  read: (object: number, r: number, g: number, b: number, a: number) => boolean,
): boolean {
  if (!read(object, at, at + 4, at + 8, at + 12)) return false;
  return [0, 4, 8].every(
    (offset) => file.runtime.getValue(at + offset, 'i32') >>> 0 >= PDF_HIDDEN_WHITE_LEVEL,
  );
}

function factOf(file: ReaderFile, object: number, at: number): Fact {
  const { p } = file;
  const type = p.FPDFPageObj_GetType(object);
  const off = isOff(file, object);
  const box = boxOf(file, object, at);
  if (type === OBJECT_TEXT) {
    const mode = p.FPDFTextObj_GetTextRenderMode(object);
    const colour = TEXT_STROKED_ONLY.has(mode)
      ? p.FPDFPageObj_GetStrokeColor
      : p.FPDFPageObj_GetFillColor;
    return {
      type,
      off,
      draws: mode !== TEXT_INVISIBLE,
      covers: false,
      white: isWhite(file, object, at, colour),
      box,
    };
  }
  if (type === OBJECT_PATH) {
    const read = p.FPDFPath_GetDrawMode(object, at, at + 4);
    const filled = read && file.runtime.getValue(at, 'i32') !== 0;
    const stroked = read && file.runtime.getValue(at + 4, 'i32') !== 0;
    return { type, off, draws: filled || stroked, covers: filled, white: false, box };
  }
  return { type, off, draws: true, covers: type === OBJECT_IMAGE, white: false, box };
}

/** Text that is hidden: wholly off the shown page, white over nothing drawn, or wholly under a later picture. */
function textHidden(facts: readonly Fact[], index: number, shown: Box): boolean {
  const fact = facts[index]!;
  if (fact.box === 'clipped') return true;
  if (!fact.box) return false;
  const box = fact.box;
  if (!overlaps(box, shown)) return true;
  const drawn = (other: Fact): other is Fact & { box: Box } =>
    !other.off && other.draws && shows(other.box) && overlaps(other.box, box);
  if (fact.white && !facts.slice(0, index).some(drawn)) return true;
  return facts
    .slice(index + 1)
    .some((other) => drawn(other) && other.type === OBJECT_IMAGE && contains(other.box, box));
}

/** Text partly under a picture or a filled shape drawn after it. */
function textOverlapped(facts: readonly Fact[], index: number): boolean {
  const box = facts[index]!.box;
  if (!shows(box)) return false;
  return facts
    .slice(index + 1)
    .some((other) => !other.off && other.covers && shows(other.box) && overlaps(other.box, box));
}

/** What each object of the page loaded as `page` is hidden as, by its index; an object not hidden is not named. */
export function judgePage(file: ReaderFile, page: number): Map<number, PageHiddenKind> {
  const { p } = file;
  const at = file.alloc(16);
  const facts: Fact[] = [];
  try {
    const count = p.FPDFPage_CountObjects(page);
    for (let index = 0; index < count; index += 1)
      facts.push(factOf(file, p.FPDFPage_GetObject(page, index), at));
  } finally {
    file.free(at);
  }
  const shown = shownBox(file, page);
  const shownDrawn = facts.filter((fact) => !fact.off && fact.draws);
  // A scan: the one thing the page draws is a picture, and its text is invisible.
  const onePicture = shownDrawn.length === 1 && shownDrawn[0]!.type === OBJECT_IMAGE;
  const judged = new Map<number, PageHiddenKind>();
  facts.forEach((fact, index) => {
    const kind = ((): PageHiddenKind | null => {
      if (fact.off) return 'hiddenLayers';
      if (fact.type === OBJECT_TEXT) {
        if (!fact.draws) return onePicture ? 'recognisedText' : 'hiddenText';
        if (shown && textHidden(facts, index, shown)) return 'hiddenText';
        return textOverlapped(facts, index) ? 'overlapping' : null;
      }
      if (!fact.draws) return null;
      if (fact.box === 'clipped') return 'croppedContent';
      return shown && fact.box && !overlaps(fact.box, shown) ? 'croppedContent' : null;
    })();
    if (kind) judged.set(index, kind);
  });
  return judged;
}

/** How many objects of each row every page holds, by the page's index. */
export function findPageHidden(file: ReaderFile): Record<PageHiddenKind, number[]> {
  const found = Object.fromEntries(
    PAGE_HIDDEN_KINDS.map((kind): [PageHiddenKind, number[]] => [kind, []]),
  ) as Record<PageHiddenKind, number[]>;
  for (let index = 0; index < file.count; index += 1) {
    const judged: ReadonlyMap<number, PageHiddenKind> =
      file.withPage(index, (page) => judgePage(file, page)) ?? new Map();
    for (const kind of PAGE_HIDDEN_KINDS) found[kind][index] = 0;
    for (const kind of judged.values()) found[kind][index]! += 1;
  }
  return found;
}

/** Each page's objects to take out, the last drawn first, by the page's place. */
export type ObjectsToTake = ReadonlyMap<number, readonly number[]>;

/**
 * The objects of the rows `kinds` on every page that has any; overlapping objects are listed only, never taken. Null
 * where a page does not load.
 */
export function objectsToTake(
  file: ReaderFile,
  kinds: ReadonlySet<PageHiddenKind>,
): ObjectsToTake | null {
  const all = new Map<number, readonly number[]>();
  for (let index = 0; index < file.count; index += 1) {
    const gone = file.withPage(index, (page) =>
      [...judgePage(file, page)]
        .filter(([, kind]) => kind !== 'overlapping' && kinds.has(kind))
        .map(([object]) => object)
        .toSorted((a, b) => b - a),
    );
    if (!gone) return null;
    if (gone.length > 0) all.set(index, gone);
  }
  return all;
}

/** The pages words are taken from that what follows them is clipped to. */
export function clipsTaken(file: ReaderFile, objects: ObjectsToTake): ReadonlySet<number> {
  const { p } = file;
  const isClip = (page: number, object: number): boolean => {
    const handle = p.FPDFPage_GetObject(page, object);
    return (
      p.FPDFPageObj_GetType(handle) === OBJECT_TEXT &&
      p.FPDFTextObj_GetTextRenderMode(handle) >= TEXT_CLIPS_FROM
    );
  };
  return new Set(
    [...objects].flatMap(([index, gone]) =>
      file.withPage(index, (page) => gone.some((object) => isClip(page, object))) ? [index] : [],
    ),
  );
}

/**
 * Takes objects out of their pages and writes each page again; false where one could not be. `taken` is told of each
 * page once its objects are out, before it is written.
 */
export function takeObjects(
  file: ReaderFile,
  objects: ObjectsToTake,
  taken: (index: number, page: number) => void = () => {},
): boolean {
  const { p } = file;
  return [...objects].every(
    ([index, gone]) =>
      file.withPage(index, (page) => {
        for (const object of gone) {
          const handle = p.FPDFPage_GetObject(page, object);
          if (!handle || !p.FPDFPage_RemoveObject(page, handle)) return false;
          p.FPDFPageObj_Destroy(handle);
        }
        taken(index, page);
        return p.FPDFPage_GenerateContent(page);
      }) === true,
  );
}
