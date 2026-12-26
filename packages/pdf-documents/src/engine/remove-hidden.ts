// Remove hidden information (docs/specs/035-pdf-documents/redaction-and-protection.md "What each row reads and
// removes"), the search and the removal over a bake of the open file: what the file leads to, by the walk over it
// (file-walk.ts, hidden-information-file.ts); what its content streams hold that draws nothing (content-tidy.ts,
// undrawn-resources.ts); and what its pages draw that is not seen (hidden-page-objects.ts), once each layer off is
// told so (hidden-layers-file.ts). Removing goes in steps, each written before the next reads it: what of a layer off
// is outside the pages' content, then marks flattened, then what the pages draw, then pictures cut, then all else, and
// last a whole save, which is searched again: a file that still holds what was ticked is not handed over.
import { PdfDict, PdfStream, type PDF } from '@libpdf/core';
import { COMMENTS_LEFT } from '../comments-taken';
import {
  HIDDEN_KINDS,
  HIDDEN_LEFT,
  HiddenInformation,
  PICTURE_UNCUT,
  type HiddenFinding,
  type HiddenFound,
  type HiddenKind,
  type HiddenRemoval,
  type HiddenRemovalRefusal,
  type HiddenRemoved,
} from '../hidden-information';
import { flatten } from './flatten';
import { holdingMore, openCut } from './cut-pictures';
import { partlyShown, type PartlyShownRead } from './shown-pictures';
import type { JpegEncode } from './reduce-pictures';
import type { PdfEngineLog } from '../engine-contract';
import { tidied, withoutComments } from './content-tidy';
import { walkFile, type FileWalk } from './file-walk';
import {
  dropLoose,
  findFileHidden,
  joined,
  onPages,
  pagesOf,
  removeFileHidden,
} from './hidden-information-file';
import {
  flattenLayers,
  markLayersOff,
  unmarkLayersOff,
  type LayersOff,
} from './hidden-layers-file';
import { judgePages, withoutHidden, type PagesJudged } from './hidden-page-objects';
import { PAGE_HIDDEN_KINDS, type PageHiddenKind } from './page-judge';
import { layContents, type Laid } from './laid-contents';
import { Contents } from './page-leaves';
import { PagesRead } from './pages-read';
import { reachedFrom } from './reached-objects';
import { withReaderFile, type Pdfium } from './reader-file';
import { repeatedAloud } from './repeated-words';
import { contentOf, undrawnIn } from './undrawn-resources';
import { areAlike } from './shown-by-drawing';
import { openWriter, savedWhole } from './writer';

/** The most times a file is gone over: what is taken away may show that something else was hidden under it. */
const ROUNDS = 3;
/** The rows a file written is searched for again: those that must find nothing once they are ticked. */
const CHECKED: readonly HiddenKind[] = [
  ...['hiddenLayers', 'hiddenText', 'recognisedText', 'croppedContent'],
  ...['embeddedFiles', 'scripts', 'privateData', 'otherData', 'earlierSaves'],
] as HiddenKind[];

/** `pdf` written whole; null where the writer cannot. */
async function saved(pdf: PDF | null): Promise<Uint8Array<ArrayBuffer> | null> {
  try {
    return pdf && (await savedWhole(pdf));
  } catch {
    return null;
  }
}

/** The file open in the writer, and what its pages draw judged by the reader. */
type Judged = {
  readonly pdf: PDF;
  readonly layers: LayersOff;
  readonly laid: Laid;
  readonly pages: PagesJudged;
  readonly partly: PartlyShownRead;
};

/** What the pages of `pdf`, read from `bytes`, draw that is not seen; null where the reader does not open it. */
async function judged(
  pdfium: Pdfium,
  { pdf, bytes, walk }: { pdf: PDF; bytes: Uint8Array; walk: FileWalk },
  password: string | null,
  log: PdfEngineLog,
): Promise<Judged | null> {
  const layers = markLayersOff(pdf);
  const contents = new Contents(pdf);
  const own = pdf.getPages().map(({ dict }, page) => ({ holder: dict, page, paper: true }));
  const laid = layContents(pdf, walk.contents, contents);
  // The reader is told of the layers off, and shown what no page draws, only where there is any.
  const isAsItWas = layers.count === 0 && laid.pages.length === 0;
  const shown = isAsItWas ? bytes : await saved(pdf);
  if (!shown) return null;
  const read = withReaderFile(pdfium, shown, password, (file) => {
    const asked = [...own, ...laid.pages];
    const { next } = new PagesRead(log, 'hidden');
    // A file whose pages the two do not count alike is not read by its pages at all.
    const pages =
      file.count === asked.length
        ? judgePages(file, pdf, contents, asked, next)
        : { contents: [], words: [], unread: Array.from({ length: file.count }, (_, at) => at) };
    return { pages, partly: partlyShown(file, next) };
  });
  return read && { pdf, layers, laid, ...read };
}

/** What each row drawn on pages found: how many objects, and on which pages. */
function pageFindings({ contents }: PagesJudged): Record<PageHiddenKind, HiddenFinding> {
  const all = contents.flatMap(({ objects }) => [...objects.values()]);
  return Object.fromEntries(
    PAGE_HIDDEN_KINDS.map((row): [PageHiddenKind, HiddenFinding] => {
      const own = all.filter(({ kind }) => kind === row);
      return [row, { count: own.length, pages: pagesOf(own.flatMap(({ pages }) => pages)) }];
    }),
  ) as Record<PageHiddenKind, HiddenFinding>;
}

/** What the content streams hold that draws nothing: comments, what no reader knows, and the pages not read. */
function contentFindings(pdf: PDF, { contents }: FileWalk) {
  const comments: (number | null)[] = [];
  const unknown: (number | null)[] = [];
  const unread: (number | null)[] = [];
  for (const { holder, page } of contents) {
    const content = contentOf(pdf, holder);
    const read = content && tidied(content, true);
    if (!read) {
      unread.push(page ?? 0);
      continue;
    }
    for (let left = read.comments; left > 0; left -= 1) comments.push(page);
    for (let left = read.unknown; left > 0; left -= 1) unknown.push(page);
  }
  const finding = (places: readonly (number | null)[]): HiddenFinding => ({
    count: places.length,
    pages: pagesOf(places),
  });
  return { comments: finding(comments), unknown: finding(unknown), unread: pagesOf(unread) };
}

/** What the search found in `bytes` (a bake of the open file), opened with `password`; null where it cannot be read. */
export async function findHidden(
  pdfium: Pdfium,
  bytes: Uint8Array,
  password: string | null,
  log: PdfEngineLog = () => {},
): Promise<HiddenFound | null> {
  const pdf = await openWriter(bytes, password);
  if (!pdf) return null;
  const walk = walkFile(pdf);
  const file = findFileHidden(pdf, bytes, walk);
  const content = contentFindings(pdf, walk);
  const undrawn = undrawnIn(pdf, walk.resources, walk.contents).filter((each) => each.isCounted);
  const read = await judged(pdfium, { pdf, bytes, walk }, password, log);
  if (!read) return null;
  const { pages, layers, partly } = read;
  const drawn = pageFindings(pages);
  // A picture that shows only in part is cropped-off content too, on each page that draws it.
  const cut = [...holdingMore(pdf, partly).values()].flatMap(({ places }) => places);
  const aloud = repeatedAloud(pdf, walk.seen, pages.words);
  const unread = pagesOf([...pages.unread, ...content.unread]);
  return {
    ...HiddenInformation.none(),
    ...file,
    ...drawn,
    croppedContent: joined(drawn.croppedContent, {
      count: cut.length,
      pages: cut.map(({ page }) => page),
    }),
    hiddenLayers: {
      count: layers.count,
      pages: pagesOf([...drawn.hiddenLayers.pages, ...onPages(layers.perPage).pages]),
    },
    privateData: joined(file.privateData, {
      count: undrawn.length,
      pages: pagesOf(undrawn.map(({ page }) => page)),
    }),
    otherData: joined(file.otherData, content.unknown),
    earlierSaves: joined(file.earlierSaves, content.comments),
    accessibility: { count: aloud, pages: [] },
    unread: { count: unread.length, pages: unread },
  };
}

/** Sets what a page or a stream draws. */
function setContent(pdf: PDF, holder: PdfDict, content: Uint8Array): void {
  if (holder instanceof PdfStream) holder.setData(content);
  else holder.set('Contents', pdf.register(PdfStream.fromDict({}, content)));
}

/** Whether the pages `asked` draw the same in two files. */
const drawAlike = (
  pdfium: Pdfium,
  [one, other]: readonly [Uint8Array, Uint8Array],
  password: string | null,
  { asked, onPage }: { asked: readonly number[]; onPage: () => void },
): boolean =>
  withReaderFile(pdfium, one, password, (before) =>
    withReaderFile(pdfium, other, password, (after) =>
      asked.every((index) => {
        onPage();
        return (
          before.withPage(index, (page) =>
            after.withPage(index, (same) => areAlike(before, page, after, same)),
          ) === true
        );
      }),
    ),
  ) === true;

/**
 * `bytes` without what the rows `kinds` found drawn on its pages; the same bytes where that is nothing. Null where it
 * could not be read or written, one could not be taken by itself, or a page would no longer look as it did.
 */
async function withoutPageHidden(
  pdfium: Pdfium,
  bytes: Uint8Array,
  kinds: ReadonlySet<PageHiddenKind>,
  password: string | null,
  log: PdfEngineLog,
  wholeOnly = false,
): Promise<Uint8Array | null> {
  const pdf = await openWriter(bytes, password);
  if (!pdf) return null;
  const walk = walkFile(pdf);
  const read = await judged(pdfium, { pdf, bytes, walk }, password, log);
  if (!read) return null;
  read.laid.takeOff();
  // What a page that was not read draws may show there; a mark's look is the mark's row's.
  const kept = new Set<PdfDict>(
    walk.contents.flatMap(({ as, holder }) => (as.has('look') ? [holder] : [])),
  );
  for (const at of read.pages.unread)
    for (const each of reachedFrom(pdf, pdf.getPage(at)?.dict, (_, key) => key !== 'Parent'))
      if (each instanceof PdfDict) kept.add(each);
  const touched = new Set<number>();
  let taken = 0;
  for (const hidden of read.pages.contents) {
    const { holder } = hidden.content;
    const owner = read.laid.copies.get(holder) ?? holder;
    if (kept.has(owner)) continue;
    const content = withoutHidden(pdf, hidden, kinds, wholeOnly);
    if (!content) return null;
    if (content === hidden.content.bytes) continue;
    setContent(pdf, owner, content);
    taken += 1;
    for (const { pages } of hidden.objects.values()) for (const page of pages) touched.add(page);
  }
  if (taken === 0) return bytes;
  unmarkLayersOff(pdf);
  const written = await saved(pdf);
  if (!written) return null;
  const { next } = new PagesRead(log, 'hidden-check');
  if (drawAlike(pdfium, [bytes, written], password, { asked: [...touched], onPage: next }))
    return written;
  log(`[pdf] hidden-unlike glyphs=${!wholeOnly}`);
  // A text taken in part is laid out again; without that, what is taken draws nothing by its own account.
  return wholeOnly ? null : withoutPageHidden(pdfium, bytes, kinds, password, log, true);
}

/** Takes out of every content stream what draws nothing: comments always, what no reader knows where asked. */
function tidyContents(pdf: PDF, unknownToo: boolean): void {
  const { contents, programs } = walkFile(pdf);
  for (const { holder } of contents) {
    const content = contentOf(pdf, holder);
    const read = content && tidied(content, unknownToo);
    if (read && read.bytes !== content) setContent(pdf, holder, read.bytes);
  }
  for (const program of programs) {
    const content = contentOf(pdf, program);
    const bare = content && withoutComments(content);
    if (bare && bare !== content) program.setData(bare);
  }
}

/** Takes away what resources name and nothing draws with, and what only that drew with. */
function dropUndrawn(pdf: PDF): void {
  for (;;) {
    const { resources, contents } = walkFile(pdf);
    const undrawn = undrawnIn(pdf, resources, contents);
    if (undrawn.length === 0) return;
    for (const { entries, name } of undrawn) entries.delete(name);
  }
}

/**
 * `bytes` (a bake of the open file) with the rows ticked taken away, written whole; null where it cannot be read or
 * written. Marks to flatten are drawn into the pages first, as Flattening draws them.
 */
export async function removeHidden(
  pdfium: Pdfium,
  bytes: Uint8Array,
  removal: HiddenRemoval,
  password: string | null,
  {
    jpeg = null,
    log = () => {},
  }: { readonly jpeg?: JpegEncode | null; readonly log?: PdfEngineLog } = {},
): Promise<HiddenRemoved | HiddenRemovalRefusal | null> {
  const { kinds } = removal;
  const layers = kinds.has('hiddenLayers');
  const onPage = new Set(PAGE_HIDDEN_KINDS.filter((kind) => kinds.has(kind)));
  let source: Uint8Array | null = bytes;
  // What of a layer off is outside the pages' content goes before marks are drawn into the pages.
  if (layers) {
    const pdf = await openWriter(source, password);
    if (pdf) {
      markLayersOff(pdf, true);
      unmarkLayersOff(pdf);
    }
    source = await saved(pdf);
  }
  const flattening = kinds.has('marks') && removal.marks === 'flatten';
  const flat = flattening && source ? await flatten(source, 'marks', password) : null;
  if (flat === COMMENTS_LEFT) {
    log('[pdf] comments-left of=hidden');
    return HIDDEN_LEFT;
  }
  if (flattening) source = flat?.bytes ?? null;
  let left: readonly HiddenKind[] = [];
  for (let round = 0; source && round < ROUNDS; round += 1) {
    if (onPage.size > 0) source = await withoutPageHidden(pdfium, source, onPage, password, log);
    let pdf = source ? await openWriter(source, password) : null;
    if (source && onPage.has('croppedContent')) {
      const cut = await openCut(pdfium, source, password, jpeg, log);
      if (!cut.ok) {
        log(`[pdf] picture-cut-failed why=${cut.why}`);
        return cut.why === 'unwritten' ? null : PICTURE_UNCUT;
      }
      if (cut.count > 0) log(`[pdf] pictures-cut count=${cut.count}`);
      pdf = cut.pdf;
    }
    if (!pdf) return null;
    if (layers) flattenLayers(pdf);
    removeFileHidden(pdf, kinds, removal);
    tidyContents(pdf, kinds.has('otherData'));
    if (kinds.has('privateData')) dropUndrawn(pdf);
    dropLoose(pdf);
    source = await saved(pdf);
    const found: HiddenFound | null = source && (await findHidden(pdfium, source, password, log));
    if (!found) return null;
    left = CHECKED.filter(
      (kind) => found[kind].count > 0 && (kinds.has(kind) || HiddenInformation.always(kind)),
    );
    if (left.length === 0) break;
  }
  if (!source) return null;
  if (left.length > 0) {
    log(`[pdf] hidden-left kinds=${left.join(',')}`);
    return HIDDEN_LEFT;
  }
  return {
    bytes: source as Uint8Array<ArrayBuffer>,
    kinds: HIDDEN_KINDS.filter((kind) => kinds.has(kind) || HiddenInformation.always(kind)),
    flattened: flat?.markIds ?? [],
  };
}
