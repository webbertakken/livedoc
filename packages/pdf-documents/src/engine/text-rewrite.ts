// Edited text boxes written into a file (docs/specs/035-pdf-documents/editing-text.md "In the file"; saving.md
// "Addition or rewrite"): a rewrite. The reader lays each box out against its fragments' own fonts and changes its
// page as it does to draw it (text-edits.ts), then regenerates each edited page's content and writes the file whole.
// The browser, the room and the command line run this with the same pinned binary, so one box bakes to the same
// bytes in each. A character a box's own fonts lack is set in a face of its chain ("Missing glyphs"), every face read
// before any box is laid out, and each face used written once, cut to the glyphs every box uses of it. What Reviewing
// added is appended to the result afterwards, by the bake.
import { BoxLayout } from '../box-layout';
import {
  PDF_EDIT_GUARD_SCALE,
  PdfEditGuard,
  type GuardedBox,
  type GuardFailure,
} from '../edit-guard';
import { PageTextEntry } from '../text-box-entry';
import type { PageBitmap, PdfEngineLog, TextBoxEdit, TextBoxLaidOut } from '../engine-contract';
import { BoxFaceRack } from './box-face-rack';
import { ReaderFile, type Pdfium } from './reader-file';
import type { HeldTextEdit } from './drawn-text-edits';
import { applyPageEdits, heldObjectEdits } from './drawn-object-edits';
import type { AddedPictureEdited, AddedShapeEdited, ObjectEdited } from '../live-changes';
import { ObjectName } from '../text-box-entry';
import type { AddedObjectEdit, ObjectEdit } from '../page-objects';
import { boxFaceNeeds, layTextEdit } from './text-edits';
import { drawPage } from './draw-page';
import { readPageText } from './read-text';
import { keepDrawing } from './kept-drawing';
import { objectColours, sameColours, type ObjectColours } from './object-colours';
import type { MarkFaceSource } from './typesetter';
import {
  HeaderFooter,
  type HeaderFooterId,
  type HeaderFooterPage,
  type ShownHeaderFooter,
} from '../header-footer';
import { PageName } from '../page-name';
import { PageOrder, type PagePlace } from '../page-order';
import type { PageBoxSet } from '../page-boxes';
import type { ShownWatermark } from '../watermark';
import type { ShownBackground } from '../background';
import type { Box } from '../mark';
import type { ArtifactKind } from './artifact-sections';
import type { PageArtifacts } from './artifacts-file';
import { layHeaderFootersOn, probesOf, type HeaderFootersShown } from './drawn-header-footers';

/** A text box's edit as the live changes hold it, on its page. */
export type TextBoxEdited = { readonly page: PageName; readonly edit: PageTextEntry };

/**
 * The file with the boxes written in; `count` the boxes written, `lost` those whose page or fragments it lacks, and
 * `faces` the face files set in it in place of the file's fonts. Or the face a box needs that did not load.
 */
export type TextRewritten =
  | {
      readonly bytes: Uint8Array<ArrayBuffer>;
      readonly count: number;
      readonly lost: number;
      readonly faces: readonly string[];
      /** The pictures and shapes placed or deleted (objects.md "In the file"), and those whose page is gone. */
      readonly objects?: { readonly count: number; readonly lost: number };
      /** The pages the header and footer sets were written on (document-tools.md "In the file"). */
      readonly headerFooters?: { readonly pages: number };
    }
  | { readonly faceFailed: string }
  /** A page that failed a guard (editing-text.md "Guards"): its number from 1, and which guard. */
  | { readonly guardFailed: GuardFailure & { readonly page: number } };

/** What a rewrite reads besides the file: its password, the faces' files, and where it logs. */
export type TextRewriteOptions = {
  readonly password: string | null;
  readonly faces: MarkFaceSource | null;
  readonly log?: PdfEngineLog;
  /** The pictures and shapes placed or deleted (objects.md "In the file"), written with the boxes. */
  readonly objects?: readonly ObjectEdited[];
  /** The pictures added (objects.md "Pictures"), drawn above each page's own content. */
  readonly added?: readonly (AddedPictureEdited | AddedShapeEdited)[];
  /** The bytes of the pictures the objects and the pictures added name, by key. */
  readonly pictures?: ReadonlyMap<string, Uint8Array>;
  /** The inserted pages' names by their object numbers (organising-pages.md "In the file"); none where none is. */
  readonly names?: ReadonlyMap<number, PageName>;
  /** The header and footer sets standing, written on every page they stand on (document-tools.md "In the file"). */
  readonly headerFooters?: HeaderFootersWrite;
  /** The most bytes one face's subset may take; `PDF_FONT_SUBSET_MAX_BYTES` where not given. */
  readonly subsetMaxBytes?: number;
};

/**
 * The header and footer sets as a bake writes them: those standing, the file's own drawn without, and what numbers and
 * frames the pages as they will stand: where each stands, and each page's turn and boxes set here.
 */
export type HeaderFootersWrite = {
  readonly sets: readonly ShownHeaderFooter[];
  /** The watermarks standing (document-tools.md "A watermark in the file"). */
  readonly watermarks?: readonly ShownWatermark[];
  /** The backgrounds standing (document-tools.md "A background in the file"). */
  readonly backgrounds?: readonly ShownBackground[];
  /** The file's own sets, watermarks and backgrounds updated or taken out, by id. */
  readonly hidden: ReadonlySet<HeaderFooterId>;
  /** Which of another program's artifacts are taken out of every page. */
  readonly othersHidden?: ReadonlySet<ArtifactKind>;
  /** Another program's artifact sections on the stored file's pages, by name, where `othersHidden` names any. */
  readonly others?: PageArtifacts;
  readonly places: ReadonlyMap<PageName, PagePlace>;
  readonly turns: ReadonlyMap<PageName, 0 | 90 | 180 | 270>;
  readonly boxes: ReadonlyMap<PageName, PageBoxSet>;
};

/**
 * Sets each page's turn and boxes as the bake will write them, so a set is framed as the page will be shown, and
 * answers each page's number among the pages that will stand, by its index in the file.
 */
function framePages(file: ReaderFile, write: HeaderFootersWrite): Map<number, HeaderFooterPage> {
  const { p } = file;
  const names = Array.from({ length: file.count }, (_, index) => file.pageName(index));
  const held = new Set(names);
  const stored = names.filter((name) => PageName.objectNumber(name) !== null);
  const order = PageOrder.names(stored, write.places).filter((name) => held.has(name));
  const numbers = new Map<number, HeaderFooterPage>();
  names.forEach((name, index) => {
    const at = order.indexOf(name);
    if (at < 0) return;
    numbers.set(index, { page: at + 1, pages: order.length });
    const turn = write.turns.get(name);
    const boxes = write.boxes.get(name);
    if (turn === undefined && !boxes?.crop && !boxes?.media) return;
    file.withPage(index, (page) => {
      if (turn !== undefined) p.FPDFPage_SetRotation(page, turn / 90);
      if (boxes?.media) p.FPDFPage_SetMediaBox(page, ...boxes.media);
      if (boxes?.crop) p.FPDFPage_SetCropBox(page, ...boxes.crop);
    });
  });
  return numbers;
}

/** How a runtime writes edited boxes into a file: null where the reader does not open the file. */
export type TextRewrite = (
  stored: Uint8Array<ArrayBuffer>,
  edits: readonly TextBoxEdited[],
  options: TextRewriteOptions,
) => Promise<TextRewritten | null>;

/** A sheet's bounds as the guards judge them. */
const boundsOf = ([left, bottom, right, top]: Box) => ({ left, bottom, right, top });

/** A box as the guards judge it: its new lines' bounds, at its angle, and the characters it draws. */
function guardedOf({ layout, shape }: TextBoxLaidOut, drawn: HeldTextEdit): GuardedBox {
  return {
    ...BoxLayout.bounds(layout, shape),
    angle: layout.angle,
    text: drawn.runs.map((run) => run.text).join(''),
  };
}

/** A page as it is to be written: its picture, and the colours its objects are drawn in. */
export type PageBefore = {
  readonly drawn: PageBitmap | null;
  readonly colours: readonly ObjectColours[];
};

/**
 * The guards over the written file (editing-text.md "Guards"): each page regenerated, drawn again from what was
 * written, differs from its picture before only within its boxes' new lines, draws every object in the colours it
 * had, and reads back every character the boxes draw. The first page failing one is answered; none, null. Each
 * failure is logged.
 */
export function guardWritten(
  pdfium: Pdfium,
  bytes: Uint8Array<ArrayBuffer>,
  password: string | null,
  before: ReadonlyMap<number, PageBefore>,
  guarded: ReadonlyMap<number, readonly GuardedBox[]>,
  log: PdfEngineLog | undefined,
): (GuardFailure & { page: number }) | null {
  const check = new ReaderFile(pdfium);
  try {
    if (!check.load(bytes, password ?? '')) return failure(0, 'pixels', 1, log);
    check.count = pdfium.FPDF_GetPageCount(check.doc);
    for (const [index, { drawn, colours }] of before) {
      const boxes = guarded.get(index) ?? [];
      const after = drawPage(check, index, PDF_EDIT_GUARD_SCALE);
      const share = drawn && after ? PdfEditGuard.differing(drawn, after, boxes) : 1;
      if (PdfEditGuard.fails(share)) return failure(index, 'pixels', share, log);
      const written = check.withPage(index, (page) => objectColours(check, page));
      if (!written || !sameColours(colours, written)) return failure(index, 'colours', 0, log);
      const text = readPageText(check, index);
      if (!text || !PdfEditGuard.readsBack(text, boxes)) return failure(index, 'readback', 0, log);
    }
    return null;
  } finally {
    check.close();
  }
}

function failure(
  index: number,
  reason: GuardFailure['reason'],
  share: number,
  log: PdfEngineLog | undefined,
): GuardFailure & { page: number } {
  log?.(`[pdf] edit-guard failed reason=${reason} share=${Number(share.toFixed(6))}`);
  return { page: index + 1, reason, share };
}

/**
 * The edited boxes written into `stored` by the reader `pdfium`; null where it does not open the file. A page that
 * looks different is written once more: a reader just started draws a font the file lacks one way in the first file it
 * opens and another in every file after.
 */
export async function rewriteTextBoxes(
  pdfium: Pdfium,
  stored: Uint8Array<ArrayBuffer>,
  edits: readonly TextBoxEdited[],
  options: TextRewriteOptions,
): Promise<TextRewritten | null> {
  const first = await writtenOnce(pdfium, stored, edits, options);
  if (!first || !('guardFailed' in first) || first.guardFailed.reason !== 'pixels') return first;
  options.log?.(`[pdf] edit-guard again page=${first.guardFailed.page}`);
  return writtenOnce(pdfium, stored, edits, options);
}

async function writtenOnce(
  pdfium: Pdfium,
  stored: Uint8Array<ArrayBuffer>,
  edits: readonly TextBoxEdited[],
  {
    password,
    faces,
    log,
    objects = [],
    added = [],
    pictures = new Map(),
    names = new Map(),
    headerFooters,
    subsetMaxBytes,
  }: TextRewriteOptions,
): Promise<TextRewritten | null> {
  // saving.md "A page written anew": the pages changed; every page a set of headers may stand on, where one does.
  const changed = new Set([...edits, ...objects, ...added].map(({ page }) => page));
  const kept = await keepDrawing(stored, {
    password,
    anew: (_, number) =>
      headerFooters !== undefined || changed.has(names.get(number) ?? PageName.ofObject(number)),
    drawn: [edits, objects, added, headerFooters],
    ...(log ? { log } : {}),
  });
  const file = new ReaderFile(pdfium);
  // A file holds every watermark, each in its optional content: none is left out for the screen or a print.
  file.drawIntent = null;
  try {
    if (!file.load(kept.bytes, password ?? '')) return null;
    file.count = pdfium.FPDF_GetPageCount(file.doc);
    file.names = names;
    const indexOf = new Map<PageName, number>();
    for (let index = 0; index < file.count; index += 1) indexOf.set(file.pageName(index), index);
    const placed = edits.map(({ page, edit }) => {
      const index = indexOf.get(page);
      return index === undefined ? null : PageTextEntry.edit(index, edit);
    });
    const onPages = placed.filter((edit): edit is TextBoxEdit => edit !== null);
    // document-tools.md "In the file": the sets framed and numbered as the pages will stand.
    const numbers = headerFooters
      ? framePages(file, headerFooters)
      : new Map<number, HeaderFooterPage>();
    const shown: HeaderFootersShown | null = headerFooters
      ? {
          sets: headerFooters.sets,
          watermarks: headerFooters.watermarks ?? [],
          backgrounds: headerFooters.backgrounds ?? [],
          hidden: headerFooters.hidden,
          othersHidden: headerFooters.othersHidden ?? new Set(),
          others: headerFooters.others ?? new Map(),
          sources: pictures,
          numberOf: (index) => numbers.get(index) ?? null,
          supply: null,
        }
      : null;
    const asked = shown ? [...onPages, ...probesOf(file, shown)] : onPages;
    // Every face the boxes ask for is read before any is laid out, so each face is cut once, to every box's glyphs.
    const rack = new BoxFaceRack(faces, log);
    let needs = boxFaceNeeds(file, asked, rack);
    while (needs.wanted.size > 0) {
      await rack.load(needs.wanted);
      needs = boxFaceNeeds(file, asked, rack);
    }
    rack.refuseOversized(needs.used, subsetMaxBytes);
    const [failed] = rack.failed;
    if (failed) return { faceFailed: failed };
    const supply = { rack, used: needs.used };
    // Every box is laid out on its page as the file has it, before any page changes.
    const held = new Map<number, HeldTextEdit[]>();
    const guarded = new Map<number, GuardedBox[]>();
    let lost = 0;
    for (const edit of placed) {
      const laid = edit ? layTextEdit(file, edit, supply) : null;
      if (!edit || !laid) {
        lost += 1;
        continue;
      }
      const list = held.get(edit.page);
      if (list) list.push(laid.held);
      else held.set(edit.page, [laid.held]);
      const box = guardedOf(laid.laidOut, laid.held);
      const boxes = guarded.get(edit.page);
      if (boxes) boxes.push(box);
      else guarded.set(edit.page, [box]);
    }
    const count = edits.length - lost;
    const objectsPlaced = objects.flatMap(({ page, object, ...edit }): ObjectEdit[] => {
      const index = indexOf.get(page);
      return index === undefined
        ? []
        : [{ ...edit, page: index, object: ObjectName.index(object) }];
    });
    const addedPlaced = added.flatMap((each): AddedObjectEdit[] => {
      const index = indexOf.get(each.page);
      return index === undefined ? [] : [{ ...each, page: index }];
    });
    const objectsLost = objects.length + added.length - objectsPlaced.length - addedPlaced.length;
    const objectCount = objectsPlaced.length + addedPlaced.length;
    if (objects.length + added.length > 0)
      log?.(`[pdf] object-edit count=${objectCount} lost=${objectsLost}`);
    const objectsWritten =
      objects.length + added.length > 0
        ? { objects: { count: objectCount, lost: objectsLost } }
        : {};
    // document-tools.md "In the file": each page a set stands on, every page where a set of the file is taken out.
    const framed = shown ? { ...shown, supply } : null;
    const headerPages = framed
      ? [...numbers.keys()].filter(
          (index) =>
            framed.hidden.size > 0 ||
            framed.othersHidden.size > 0 ||
            [...framed.sets, ...framed.watermarks, ...framed.backgrounds].some(({ set }) =>
              HeaderFooter.standsOn(set, numbers.get(index)!),
            ),
        )
      : [];
    if (count === 0 && objectCount === 0 && headerPages.length === 0)
      return { bytes: stored, count, lost, faces: [], ...objectsWritten };
    file.headerFooters = framed;
    for (const index of headerPages) {
      const laid = layHeaderFootersOn(file, framed!, index);
      file.headerFooterHeld.set(
        index,
        laid.map(({ held: drawn }) => drawn),
      );
      if (laid.length === 0) continue;
      const boxes = guarded.get(index) ?? [];
      for (const each of laid)
        boxes.push(
          'laidOut' in each
            ? guardedOf(each.laidOut, each.held)
            : { ...boundsOf(each.bounds), angle: 0, text: '' },
        );
      guarded.set(index, boxes);
    }
    file.textEdits = held;
    file.objectEdits = heldObjectEdits(objectsPlaced);
    file.addedObjects = heldObjectEdits(addedPlaced);
    file.objectPictures = pictures;
    const pages = [
      ...new Set([
        ...held.keys(),
        ...file.objectEdits.keys(),
        ...file.addedObjects.keys(),
        ...headerPages,
      ]),
    ].sort((a, b) => a - b);
    // editing-text.md "Guards": each page as the engine draws it with its edits, before its regeneration.
    const before = new Map(
      pages.map((index): [number, { drawn: PageBitmap | null; colours: ObjectColours[] }] => [
        index,
        { drawn: drawPage(file, index, PDF_EDIT_GUARD_SCALE), colours: [] },
      ]),
    );
    for (const index of pages)
      file.withPage(index, (page) => {
        const placed = applyPageEdits(file, index, page);
        const boxes = guarded.get(index) ?? [];
        for (const bounds of placed) boxes.push({ ...bounds, text: '' });
        if (placed.length > 0) guarded.set(index, boxes);
        before.get(index)!.colours = objectColours(file, page);
        if (!pdfium.FPDFPage_GenerateContent(page))
          throw new Error('the reader did not regenerate the page');
      });
    for (const line of file.artifactsUnmatched.values()) if (line) log?.(line);
    const used = [...file.boxFonts].flatMap(([face, font]) => (font ? [face] : [])).sort();
    const bytes = file.writtenWhole();
    const guard = guardWritten(pdfium, bytes, password, before, guarded, log);
    if (guard) return { guardFailed: guard };
    return {
      bytes: await kept.restored(bytes),
      count,
      lost,
      faces: used,
      ...objectsWritten,
      ...(headerFooters ? { headerFooters: { pages: headerPages.length } } : {}),
    };
  } finally {
    file.close();
  }
}

/** How a runtime starts the reader: once, and only for a bake that holds an edited box. */
export type ReaderLoad = () => Promise<Pdfium>;

/** How a runtime that holds a started reader, or can start one, writes edited boxes. */
export const textRewriteBy =
  (pdfium: Pdfium | ReaderLoad): TextRewrite =>
  async (stored, edits, options) =>
    rewriteTextBoxes(
      typeof pdfium === 'function' ? await pdfium() : pdfium,
      stored,
      edits,
      options,
    );
