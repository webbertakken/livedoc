// Header and footer sets drawn into a page (docs/specs/035-pdf-documents/document-tools.md "Where a set stands on a
// page", "In the file"): each box a set has on the page laid out as an added text box is, in its frame, and drawn in
// its artifact's marked content; and the file's own sets that were updated or taken out drawn without, their marked
// content taken out of the page; a picture or page watermark is drawn from its sheet (watermark-sheets.ts), in the
// order added among the rest. A page's sets are laid out once, before it is first drawn, and kept until the sets or
// the pages' places change. Another program's headers and footers taken out are matched to the objects drawn in them
// ("Another program's headers and footers"). The page's content is never regenerated here: closing the page drops
// every change.
import type { AddedTextBoxLook } from '../added-text-box';
import type { TextBoxEdit, TextBoxLaidOut } from '../engine-contract';
import {
  Watermark,
  type ShownWatermark,
  type WatermarkIntent,
  type WatermarkPlacing,
  type WatermarkTextSet,
} from '../watermark';
import { BoxLayout } from '../box-layout';
import { WatermarkSheet } from '../watermark-sheet';
import {
  HeaderFooter,
  type HeaderFooterId,
  type HeaderFooterPage,
  type ShownHeaderFooter,
} from '../header-footer';
import type { Box } from '../mark';
import type { PageFrame } from '../page-frame';
import { artifactKindOf, type ArtifactKind, type ArtifactSection } from './artifact-sections';
import type { PageArtifacts } from './artifacts-file';
import type { BoxFaceRack } from './box-face-rack';
import { HEADER_ARTIFACT, HEADER_SET_KEY } from './header-artifacts';
import { drawHeldEdits, type HeldArtifact, type HeldTextEdit } from './drawn-text-edits';
import { drawSheet, sheetOf, type HeldSheet } from './watermark-sheets';
import { backgroundsOn, drawFill, type HeldFill } from './drawn-backgrounds';
import { Background, type ShownBackground } from '../background';
import type { ReaderFile } from './reader-file';
import { boxFaceNeeds, layTextEdit, type BoxFaceSupply } from './text-edits';

/** The sets and watermarks asked to be drawn into the pages, and the file's own and another program's drawn without. */
export type PaginationAsked = {
  readonly sets: readonly ShownHeaderFooter[];
  /** The watermarks drawn (document-tools.md "A watermark"), in the order added. */
  readonly watermarks: readonly ShownWatermark[];
  /** The backgrounds drawn (document-tools.md "A background"), behind everything. */
  readonly backgrounds: readonly ShownBackground[];
  /** The file's own sets and watermarks updated or taken out: their marked content is taken out of every page. */
  readonly hidden: ReadonlySet<HeaderFooterId>;
  /** Which of another program's artifacts are taken out of every page: its headers and footers, its watermarks. */
  readonly othersHidden: ReadonlySet<ArtifactKind>;
  /** Another program's artifact sections on each page, by name: read where `othersHidden` names any. */
  readonly others: PageArtifacts;
  /** The bytes of the pictures and PDFs the watermarks and backgrounds draw, by blob key: one not here is not drawn. */
  readonly sources: ReadonlyMap<string, Uint8Array>;
};

/** What a page draws for its sets, watermarks and backgrounds: a box's words, a sheet, or a colour's fill. */
export type HeldPagination = HeldTextEdit | HeldSheet | HeldFill;

/** A box laid out with how it stands, or a sheet with the bounds it covers: what the bake's guards take. */
export type LaidPagination =
  | { readonly held: HeldTextEdit; readonly laidOut: TextBoxLaidOut }
  | { readonly held: HeldSheet | HeldFill; readonly bounds: Box };

/** What is asked, with each page's number among those standing and the faces the words are set in. */
export type HeaderFootersShown = PaginationAsked & {
  /** A page's number and how many pages stand, by its index in the open file; null for a page standing nowhere. */
  readonly numberOf: (index: number) => HeaderFooterPage | null;
  /** The faces the sets' characters their fonts lack are set in. */
  readonly supply: BoxFaceSupply | null;
};

/** A set's box or a watermark on a page, as a text box added there, the marked content it is drawn in, and how. */
type BoxEdit = {
  readonly edit: TextBoxEdit;
  readonly artifact: HeldArtifact;
  readonly opacity?: number;
  readonly behind?: true;
  readonly only?: WatermarkIntent;
};

/** A box's look set in LiveDoc's faces alone: never a font a set or watermark taken out may have brought. */
const ownFaces = (look: AddedTextBoxLook): AddedTextBoxLook => ({ ...look, facesOnly: true });

/** What a watermark is drawn only for, where it is not drawn for both. */
const onlyOf = (set: WatermarkPlacing): { only?: WatermarkIntent } =>
  set.print === false ? { only: 'screen' } : set.screen === false ? { only: 'print' } : {};

// The reader's FPDF_OBJECT_STRING, FPDF_OBJECT_NAME and FPDF_OBJECT_UNKNOWN.
const PARAM_STRING = 3;
const PARAM_NAME = 4;
const PARAM_NONE = 0;
// Every figure a page number may be written in, so a face is read for each before any page is drawn.
const FIGURES = '0123456789';
// And every letter a page number written in roman numerals or letters may take.
const LETTERS = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ';

/** A box of the page's own dictionary, read by `get`; null where it names none. */
function boxOf(
  file: ReaderFile,
  page: number,
  get: (page: number, l: number, b: number, r: number, t: number) => boolean,
): Box | null {
  const sides = file.alloc(16);
  try {
    if (!get(page, sides, sides + 4, sides + 8, sides + 12)) return null;
    const at = (n: number) => file.runtime.getValue(sides + n * 4, 'float');
    const [l, b, r, t] = [at(0), at(1), at(2), at(3)];
    return [Math.min(l, r), Math.min(b, t), Math.max(l, r), Math.max(b, t)];
  } finally {
    file.free(sides);
  }
}

/** The page as shown: its crop box (its sheet where it names none) and its turn. */
export function frameOf(file: ReaderFile, page: number): PageFrame | null {
  const { p } = file;
  const box = boxOf(file, page, p.FPDFPage_GetCropBox) ?? boxOf(file, page, p.FPDFPage_GetMediaBox);
  if (!box) return null;
  const turn = (((p.FPDFPage_GetRotation(page) % 4) + 4) % 4) * 90;
  return { box, turn: turn as PageFrame['turn'] };
}

/**
 * Each box the sets have on the page at `index`, as a text box added there, and each picture or page watermark as its
 * sheet placed there, watermarks first in the order added; none where nothing stands on it.
 */
function boxEditsOn(
  file: ReaderFile,
  shown: HeaderFootersShown,
  index: number,
): (BoxEdit | HeldSheet | HeldFill)[] {
  const at = shown.numberOf(index);
  if (!at) return [];
  const standing = shown.sets.filter(({ set }) => HeaderFooter.standsOn(set, at));
  const marks = shown.watermarks.filter(({ set }) => Watermark.standsOn(set, at));
  const behind = shown.backgrounds.filter(({ set }) => Background.standsOn(set, at));
  if (standing.length + marks.length + behind.length === 0) return [];
  const frame = file.withPage(index, (page) => frameOf(file, page));
  if (!frame) return [];
  return [
    // Backgrounds first: drawn behind everything, the watermarks behind the page after them.
    ...backgroundsOn(file, behind, at, frame),
    ...marks.flatMap(({ id, set }): (BoxEdit | HeldSheet)[] => {
      const artifact = { subtype: 'Watermark', set: id } as const;
      const sheeted = Watermark.sheetOf(set);
      if (sheeted) {
        const sheet = sheetOf(file, sheeted);
        if (!sheet) return [];
        const matrix = WatermarkSheet.placed(sheeted, frame, sheet.size);
        return [
          { sheet, matrix, artifact, ...(set.behind ? { behind: true } : {}), ...onlyOf(set) },
        ];
      }
      if (!Watermark.isText(set)) return [];
      const fit = fittedOn(file, shown, index, set, frame);
      const { look, text, format, opacity, behind } = Watermark.placed(fit.set, frame, fit.widest);
      return [
        {
          edit: { page: index, lines: [], text, format, added: ownFaces(look) },
          artifact,
          ...(opacity < 1 ? { opacity } : {}),
          ...(behind ? { behind } : {}),
          ...onlyOf(set),
        },
      ];
    }),
    ...standing.flatMap(({ id, set }) =>
      HeaderFooter.placed(set, frame, at).map(({ subtype, look, text, format }) => ({
        edit: { page: index, lines: [], text, format, added: ownFaces(look) },
        artifact: { subtype, set: id },
      })),
    ),
  ];
}

/**
 * A text watermark sized for the page at `index` framed `frame` (document-tools.md "A watermark": a text watermark's
 * scale): as it is, or, relative to the page, laid out at its own size, measured, and sized to fit its share, with its
 * widest line at that size.
 */
function fittedOn(
  file: ReaderFile,
  shown: HeaderFootersShown,
  index: number,
  set: WatermarkTextSet,
  frame: PageFrame,
): { readonly set: WatermarkTextSet; readonly widest: number } {
  if (!set.scale) return { set, widest: 0 };
  const { text, format, look } = Watermark.placed(set, frame);
  const laid = layTextEdit(
    file,
    { page: index, lines: [], text, format, added: ownFaces(look) },
    shown.supply,
  );
  if (!laid) return { set, widest: 0 };
  const { layout, shape } = laid.laidOut;
  const width = BoxLayout.widest(layout, set.text);
  const { top, bottom } = BoxLayout.bounds(layout, shape);
  const size = Watermark.fittedSize(set, frame, { width, height: top - bottom });
  return { set: { ...set, size }, widest: (width * size) / set.size };
}

/**
 * Each set's boxes on the first page standing, with every figure a page number may take: what is asked of the faces
 * before any page is drawn, so a page drawn later finds every face its sets need read.
 */
export function probesOf(file: ReaderFile, shown: HeaderFootersShown): TextBoxEdit[] {
  for (let index = 0; index < file.count; index += 1) {
    if (!shown.numberOf(index)) continue;
    const frame = file.withPage(index, (page) => frameOf(file, page));
    if (!frame) return [];
    const { pages } = shown.numberOf(index)!;
    const marks = shown.watermarks.flatMap(({ set }) => {
      if (!Watermark.isText(set)) return [];
      const { text, look, format } = Watermark.placed(set, frame);
      return [{ page: index, lines: [], text, format, added: ownFaces(look) }];
    });
    // An odd page and an even one: a set may differ on them.
    return [
      ...marks,
      ...shown.sets.flatMap(({ set }) => {
        const numerals = FIGURES + (set.numbers && set.numbers.style !== '1' ? LETTERS : '');
        return [1, 2].flatMap((page) =>
          HeaderFooter.placed({ ...set, pages: {} }, frame, { page, pages }).map(
            ({ text, look, format }) => ({
              page: index,
              lines: [],
              text: text.map((run) => ({ ...run, text: `${run.text}${numerals}` })),
              format,
              added: ownFaces(look),
            }),
          ),
        );
      }),
    ];
  }
  return [];
}

/** The face files the sets' characters ask for that are not read yet. */
export function headerFooterFacesWanted(
  file: ReaderFile,
  shown: HeaderFootersShown,
  rack: BoxFaceRack,
): ReadonlySet<string> {
  return boxFaceNeeds(file, probesOf(file, shown), rack).wanted;
}

/**
 * The sets' boxes and the watermarks on the page at `index` laid out: what drawing takes, each in its artifact, and
 * how it stands or what it covers.
 */
export function layHeaderFootersOn(
  file: ReaderFile,
  shown: HeaderFootersShown,
  index: number,
): LaidPagination[] {
  return boxEditsOn(file, shown, index).flatMap((each): LaidPagination[] => {
    if ('sheet' in each)
      return [{ held: each, bounds: WatermarkSheet.bounds(each.matrix, each.sheet.size) }];
    if ('fill' in each) return [{ held: each, bounds: each.fill }];
    const { edit, artifact, opacity, behind, only } = each;
    const laid = layTextEdit(file, edit, shown.supply);
    if (!laid) return [];
    const held: HeldTextEdit = {
      ...laid.held,
      artifact,
      ...(opacity === undefined ? {} : { opacity }),
      ...(behind ? { behind } : {}),
      ...(only ? { only } : {}),
    };
    return [{ held, laidOut: laid.laidOut }];
  });
}

/**
 * The sets' boxes on the page at `index` laid out, as drawing takes them, each in its artifact; laid out once and kept
 * on the file until the sets or the pages' places change. Laid out before the page is loaded to be drawn.
 */
export function layHeaderFooters(file: ReaderFile, index: number): readonly HeldPagination[] {
  const shown = file.headerFooters;
  if (!shown || shown.sets.length + shown.watermarks.length + shown.backgrounds.length === 0)
    return [];
  const kept = file.headerFooterHeld.get(index);
  if (kept) return kept;
  const held = layHeaderFootersOn(file, shown, index).map((laid) => laid.held);
  file.headerFooterHeld.set(index, held);
  return held;
}

/** The set a page object is drawn for, as its artifact names it; null for any other object. */
export function setOf(file: ReaderFile, object: number): string | null {
  const { p } = file;
  const length = file.alloc(4);
  try {
    for (let at = p.FPDFPageObj_CountMarks(object) - 1; at >= 0; at -= 1) {
      const mark = p.FPDFPageObj_GetMark(object, at);
      if (!mark || p.FPDFPageObjMark_GetParamValueType(mark, HEADER_SET_KEY) !== PARAM_STRING)
        continue;
      if (!isArtifact(file, mark)) continue;
      if (!p.FPDFPageObjMark_GetParamBlobValue(mark, HEADER_SET_KEY, 0, 0, length)) continue;
      const size = file.runtime.getValue(length, 'i32');
      if (size <= 0 || size > 256) continue;
      const buffer = file.alloc(size);
      try {
        if (!p.FPDFPageObjMark_GetParamBlobValue(mark, HEADER_SET_KEY, buffer, size, length))
          continue;
        return file.latin1(buffer, size);
      } finally {
        file.free(buffer);
      }
    }
    return null;
  } finally {
    file.free(length);
  }
}

/** Whether a mark is an artifact's. */
function isArtifact(file: ReaderFile, mark: number): boolean {
  const bytes = HEADER_ARTIFACT.length * 2 + 2;
  const size = file.alloc(4);
  const buffer = file.alloc(bytes);
  try {
    return (
      file.p.FPDFPageObjMark_GetName(mark, buffer, bytes, size) &&
      file.runtime.getValue(size, 'i32') === bytes &&
      file.runtime.UTF16ToString(buffer) === HEADER_ARTIFACT
    );
  } finally {
    file.free(buffer);
    file.free(size);
  }
}

/**
 * The section another program marked that a page object is drawn in, as the reader holds it: an artifact whose type
 * and subtype are names and that names no set of LiveDoc's; null for any other object.
 */
function otherSectionOf(file: ReaderFile, object: number): number | null {
  const { p } = file;
  const count = p.FPDFPageObj_CountMarks(object);
  for (let at = 0; at < count; at += 1) {
    const mark = p.FPDFPageObj_GetMark(object, at);
    if (!mark || !isArtifact(file, mark)) continue;
    if (p.FPDFPageObjMark_GetParamValueType(mark, 'Type') !== PARAM_NAME) continue;
    if (p.FPDFPageObjMark_GetParamValueType(mark, 'Subtype') !== PARAM_NAME) continue;
    if (p.FPDFPageObjMark_GetParamValueType(mark, HEADER_SET_KEY) !== PARAM_NONE) continue;
    return mark;
  }
  return null;
}

/**
 * The objects of the page loaded as `page` drawn in another program's artifacts of `kinds`: the reader's sections in
 * the order first drawn, matched to the scan's sections that draw, in order; where the counts differ, matched by kind
 * when every section the scan read is of one kind; else none, with how many each found.
 */
export function otherArtifactObjects(
  file: ReaderFile,
  page: number,
  sections: readonly ArtifactSection[],
  kinds: ReadonlySet<ArtifactKind>,
): { readonly objects: number[]; readonly unmatched?: { sections: number; drawn: number } } {
  const { p } = file;
  const objects: { object: number; section: number }[] = [];
  const order = new Map<number, number>();
  for (let at = 0; at < p.FPDFPage_CountObjects(page); at += 1) {
    const object = p.FPDFPage_GetObject(page, at);
    const mark = object ? otherSectionOf(file, object) : null;
    if (mark === null) continue;
    if (!order.has(mark)) order.set(mark, order.size);
    objects.push({ object, section: order.get(mark)! });
  }
  const drawing = sections.filter(({ paints }) => paints).map(artifactKindOf);
  const read = new Set(sections.map(artifactKindOf));
  let kindOf: (section: number) => ArtifactKind | undefined;
  if (drawing.length === order.size) kindOf = (section) => drawing[section];
  else if (read.size === 1) kindOf = () => [...read][0];
  else return { objects: [], unmatched: { sections: drawing.length, drawn: order.size } };
  return {
    objects: objects
      .filter(({ section }) => {
        const kind = kindOf(section);
        return kind !== undefined && kinds.has(kind);
      })
      .map(({ object }) => object),
  };
}

/**
 * The page loaded as `page` changed for drawing by the sets: the file's own sets updated or taken out drawn without,
 * then each set's boxes laid out for it drawn above the rest; answers how many objects were taken out. Laid out
 * already: a page whose sets were not laid out draws none.
 */
export function applyHeaderFooters(file: ReaderFile, index: number, page: number): number {
  const shown = file.headerFooters;
  if (!shown) return 0;
  const { p } = file;
  let taken = 0;
  if (shown.hidden.size > 0)
    for (let at = p.FPDFPage_CountObjects(page) - 1; at >= 0; at -= 1) {
      const object = p.FPDFPage_GetObject(page, at);
      const set = object ? setOf(file, object) : null;
      if (!set || !shown.hidden.has(set)) continue;
      if (p.FPDFPage_RemoveObject(page, object)) {
        p.FPDFPageObj_Destroy(object);
        taken += 1;
      }
    }
  const others = shown.othersHidden.size > 0 ? shown.others.get(file.pageName(index)) : undefined;
  if (others) {
    const { objects, unmatched } = otherArtifactObjects(file, page, others, shown.othersHidden);
    // Said once a page while the same sets are shown.
    if (unmatched && !file.artifactsUnmatched.has(index))
      file.artifactsUnmatched.set(
        index,
        `[pdf] artifacts-unmatched page=${index + 1} sections=${unmatched.sections} drawn=${unmatched.drawn}`,
      );
    for (const object of objects)
      if (p.FPDFPage_RemoveObject(page, object)) {
        p.FPDFPageObj_Destroy(object);
        taken += 1;
      }
  }
  drawPagination(file, page, file.headerFooterHeld.get(index) ?? []);
  return taken;
}

/** Draws what a page holds for its sets and watermarks in order, those behind before the page's own, in order. */
function drawPagination(file: ReaderFile, page: number, held: readonly HeldPagination[]): void {
  let behind = 0;
  let words: HeldTextEdit[] = [];
  for (const each of held) {
    // Shown only on screen or only in a print: drawn for that alone, and into a file always.
    if ('only' in each && each.only && file.drawIntent && each.only !== file.drawIntent) continue;
    if (!('sheet' in each) && !('fill' in each)) {
      words.push(each);
      continue;
    }
    const before = drawHeldEdits(file, page, words, behind);
    behind =
      'fill' in each ? drawFill(file, page, each, before) : drawSheet(file, page, each, before);
    words = [];
  }
  drawHeldEdits(file, page, words, behind);
}
