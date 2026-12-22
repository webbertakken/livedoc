// Find and replace in a PDF's text boxes (docs/specs/035-pdf-documents/editing-text.md "Find and replace"): the boxes'
// words as they stand, every person's edits, added boxes and words still being typed among them, searched page by page
// in each page's reading order; the matches Replace can reach found, each tinted where its box lays it out; and the
// plan of a Replace all, read from every page, with what it skips counted and the faces its replacements need.
import {
  BoxLayout,
  BoxReplace,
  BoxText,
  outOfFrame,
  PDF_FIND_MAX_RESULTS,
  PDF_REPLACE_ALL_MAX,
  PDF_TEXT_BOX_MAX_CHARS,
  TextFind,
  type BoxFormat,
  type PdfEngine,
  type Quad,
  type TextBox,
  type TextBoxEdit,
  type TextBoxLaidOut,
  type TextFindOptions,
  type TextSpan,
} from '@livedoc/pdf-documents';
import { snippetOf, type PdfFindProgress, type PdfFindResult } from './pdf-find';
import { textEditKey } from './pdf-text-edit-changes';
import { asksType3 } from './pdf-type3-replace';
import type { BoxWords, PdfTextEdits } from './usePdfTextEdits';

/** Where the boxes and their words are read: the open file's engine, and the words as they stand. */
export type PdfReplaceSource = Pick<PdfEngine, 'pageTextBoxes' | 'pageText' | 'layTextBox'> & {
  readonly pages: number;
  readonly words: Pick<PdfTextEdits, 'texts' | 'formats' | 'added'>;
};

/** A box holding matches: its words as they stand, and where in them the matches lie. */
export type PdfBoxFound = {
  readonly page: number;
  readonly box: TextBox;
  readonly words: BoxText;
  readonly format: BoxFormat | undefined;
  readonly spans: readonly TextSpan[];
  /** Whether the box was changed already: a box of Type 3 text changed asks nothing more. */
  readonly changed: boolean;
};

/** A page's boxes holding matches, and what of its words no box holds. */
type PageFound = {
  readonly boxes: readonly PdfBoxFound[];
  /** A scanned page whose words hold a match: words read, no text boxes. */
  readonly scan: boolean;
  /** Boxes that can't be edited as text yet hold a match. */
  readonly unreadable: number;
};

/** What a Replace all skips, by why. */
export type PdfReplaceSkipped = {
  readonly scans: number;
  readonly pictures: number;
  readonly unreadable: number;
  readonly full: number;
};

/** The faces replacements need that their boxes did not before (editing-text.md "Missing glyphs"). */
export type PdfReplaceFaces = {
  /** How many replacements need one. */
  readonly replacements: number;
  /** The faces, each once, in the order first needed. */
  readonly families: readonly string[];
  /** Whether a character wants a face no font LiveDoc has. */
  readonly none: boolean;
};

/** A box's words as a replacement leaves them, and as they stood when it was planned. */
export type PdfReplacedWords = BoxWords & { readonly was: BoxText };

export type PdfReplacePlan = {
  readonly words: readonly PdfReplacedWords[];
  readonly count: number;
  readonly skipped: PdfReplaceSkipped;
  readonly faces: PdfReplaceFaces;
  /** More matches than one Replace all makes: nothing is planned, and the search is to be narrowed. */
  readonly tooMany: boolean;
};

/** The edit that lays a box out with `words`. */
export const boxEditOf = (
  { page, box, format }: Pick<PdfBoxFound, 'page' | 'box' | 'format'>,
  words: BoxText,
): TextBoxEdit => ({
  page,
  lines: box.lines,
  text: words,
  ...(format ? { format } : {}),
  ...(box.added ? { added: box.added.look } : {}),
});

/** Every box of a page whose words, as they stand, hold a match. */
export async function findOnPage(
  source: PdfReplaceSource,
  page: number,
  query: string,
  options: TextFindOptions,
): Promise<PageFound> {
  const own = (await source.pageTextBoxes(page))?.boxes ?? [];
  const added = source.words.added.get(page) ?? [];
  if (own.length === 0 && added.length === 0) {
    const text = await source.pageText(page);
    return {
      boxes: [],
      scan: !!text && TextFind.spans(text.text, query, options).length > 0,
      unreadable: 0,
    };
  }
  const boxes: PdfBoxFound[] = [];
  let unreadable = 0;
  for (const box of [...own, ...added]) {
    const key = textEditKey(page, box);
    const typed = source.words.texts.get(key);
    const words = typed ?? box.runs;
    const spans = BoxReplace.spans(words, query, options);
    if (spans.length === 0) continue;
    if (!box.readable) unreadable += 1;
    else
      boxes.push({
        page,
        box,
        words,
        format: source.words.formats.get(key),
        spans,
        changed: typed !== undefined,
      });
  }
  return { boxes, scan: false, unreadable };
}

/** Whether Replace may change the box as laid out: a box of Type 3 text not yet changed asks first. */
const reachable = (found: PdfBoxFound, laid: TextBoxLaidOut | null): boolean =>
  !laid || !asksType3(laid, found.changed);

/** The places a match lies, laid out in its box, as Find's quads; the box's corners where it can't be laid out. */
function quadsOf(found: PdfBoxFound, laid: TextBoxLaidOut | null, [from, to]: TextSpan): Quad[] {
  const corners = (points: readonly { x: number; y: number }[]): Quad => {
    const [bottomLeft, bottomRight, topRight, topLeft] = points;
    return [
      topLeft!.x,
      topLeft!.y,
      topRight!.x,
      topRight!.y,
      bottomLeft!.x,
      bottomLeft!.y,
      bottomRight!.x,
      bottomRight!.y,
    ];
  };
  if (!laid) return [corners(found.box.corners)];
  const { layout } = laid;
  return BoxLayout.selection(layout, BoxText.plain(found.words), from, to).map(
    ([left, right, bottom, top]) =>
      corners(
        [
          [left, bottom],
          [right, bottom],
          [right, top],
          [left, top],
        ].map(([x, y]) => outOfFrame({ x: x!, y: y! }, layout.angle)),
      ),
  );
}

/**
 * Searches the boxes for `query` as Find searches pages, telling `onProgress` after every page; only the matches
 * Replace can reach are found. Stops before the next page once `stopped` says a newer search began.
 */
export async function searchPdfBoxes(
  source: PdfReplaceSource,
  query: string,
  options: TextFindOptions,
  {
    onProgress,
    stopped,
    most = PDF_FIND_MAX_RESULTS,
  }: { onProgress: (now: PdfFindProgress) => void; stopped: () => boolean; most?: number },
): Promise<void> {
  const results: PdfFindResult[] = [];
  let total = 0;
  for (let page = 0; page < source.pages; page += 1) {
    if (stopped()) return;
    for (const found of (await findOnPage(source, page, query, options)).boxes) {
      const laid = await source.layTextBox(boxEditOf(found, found.words));
      if (!reachable(found, laid)) continue;
      const plain = BoxText.plain(found.words);
      for (const span of found.spans) {
        total += 1;
        if (results.length < most)
          results.push({
            kind: 'box',
            page,
            box: found.box,
            span,
            quads: quadsOf(found, laid, span),
            snippet: snippetOf(plain, span),
          });
      }
    }
    if (stopped()) return;
    onProgress({ results: [...results], total, searched: page + 1 });
  }
}

const substituted = (laid: TextBoxLaidOut | null) =>
  new Set((laid?.substitutes ?? []).flatMap(({ family }) => (family ? [family] : [])));

/** The faces a box's replacements need that it did not need before. */
export function facesNeeded(
  before: TextBoxLaidOut | null,
  after: TextBoxLaidOut | null,
  replacements: number,
): PdfReplaceFaces {
  const had = substituted(before);
  const families = [...substituted(after)].filter((family) => !had.has(family));
  const wanting = (laid: TextBoxLaidOut | null) =>
    (laid?.substitutes ?? []).some(({ family }) => !family);
  const none =
    (after?.missing ?? 0) > (before?.missing ?? 0) || (wanting(after) && !wanting(before));
  return { replacements: families.length > 0 || none ? replacements : 0, families, none };
}

const NO_FACES: PdfReplaceFaces = { replacements: 0, families: [], none: false };

/** Whether every box's words still stand as they did when the replacing was planned. */
export const stillStanding = (
  words: Pick<PdfTextEdits, 'texts'>,
  planned: readonly PdfReplacedWords[],
): boolean =>
  planned.every(
    ({ page, box, was }) =>
      JSON.stringify(words.texts.get(textEditKey(page, box)) ?? box.runs) === JSON.stringify(was),
  );

/** Two tallies of faces as one. */
export const facesTogether = (one: PdfReplaceFaces, other: PdfReplaceFaces): PdfReplaceFaces => ({
  replacements: one.replacements + other.replacements,
  families: [...new Set([...one.families, ...other.families])],
  none: one.none || other.none,
});

/** A box's words with `spans` replaced, and the faces that needs; null where the box would be too full. */
export async function replaceIn(
  source: Pick<PdfReplaceSource, 'layTextBox'>,
  found: PdfBoxFound,
  spans: readonly TextSpan[],
  put: string,
  before: TextBoxLaidOut | null,
): Promise<{ words: BoxText; faces: PdfReplaceFaces } | null> {
  const words = BoxReplace.put(found.words, spans, put);
  if (BoxReplace.length(words) > PDF_TEXT_BOX_MAX_CHARS) return null;
  const after = await source.layTextBox(boxEditOf(found, words));
  return { words, faces: facesNeeded(before, after, spans.length) };
}

/**
 * Every match of every page replaced by `put`, as one plan: the boxes' new words, and what was skipped and why; none
 * where there are more than `most` matches to replace (editing-text.md "Limits").
 */
export async function planReplaceAll(
  source: PdfReplaceSource,
  query: string,
  put: string,
  options: TextFindOptions,
  most = PDF_REPLACE_ALL_MAX,
): Promise<PdfReplacePlan> {
  const words: PdfReplacedWords[] = [];
  let count = 0;
  let faces = NO_FACES;
  const skipped = { scans: 0, pictures: 0, unreadable: 0, full: 0 };
  for (let page = 0; page < source.pages; page += 1) {
    const found = await findOnPage(source, page, query, options);
    if (found.scan) skipped.scans += 1;
    skipped.unreadable += found.unreadable;
    for (const each of found.boxes) {
      if (count + each.spans.length > most)
        return {
          words: [],
          count: count + each.spans.length,
          skipped,
          faces: NO_FACES,
          tooMany: true,
        };
      const before = await source.layTextBox(boxEditOf(each, each.words));
      if (!reachable(each, before)) {
        skipped.pictures += 1;
        continue;
      }
      const replaced = await replaceIn(source, each, each.spans, put, before);
      if (!replaced) {
        skipped.full += 1;
        continue;
      }
      words.push({ page, box: each.box, text: replaced.words, was: each.words });
      count += each.spans.length;
      faces = facesTogether(faces, replaced.faces);
    }
  }
  return { words, count, skipped, faces, tooMany: false };
}
