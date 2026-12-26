// A page the reader writes anew keeps all it draws (docs/specs/035-pdf-documents/saving.md "A page written anew"). The
// reader writes a changed page's content and resources again and loses what it cannot write: a pattern or a shading
// that is no object of its own, what a form, a soft mask or a Type 3 font draws with of the page's, a graphics state
// set piece by piece, a spot, calibrated, Lab or indexed colour, and a page's default colour spaces. So before the
// reader opens the file each of those is made something it does write (kept-resources.ts, stand-in-colours.ts), and
// after it wrote the file the colours are put back. What a colour names is held meanwhile on its page, under a key of
// LiveDoc's own: the reader writes only what is reached. Every step that writes a page anew goes through here.
import { PdfDict, PdfRef, PdfStream, type PDF, type PDFPage, type PdfObject } from '@libpdf/core';
import type { PdfEngineLog } from '../engine-contract';
import type { Box } from '../mark';
import { DEFAULT_SPACES, ResourceLender } from './borrowed-resources';
import { inherited } from './inherited';
import { entriesOf, KeptResources } from './kept-resources';
import { contentStreamsOf, joinedContent, resolved } from './page-content';
import { StandInColours, type StandIns, type StoodInFor } from './stand-in-colours';
import { wholeStates } from './whole-states';
import { clipsByWords } from './clips-by-words';
import { outlinedWords } from './outlined-words';
import { saidColours } from './said-colours';
import { openWriter } from './writer';

/** The page's entry that holds what its colours name while the reader has the file. */
const HELD_KEY = 'LiveDocHeld';

/** A file the reader may write pages of anew, and what it wrote with their colours put back. */
export type KeptDrawing = {
  readonly bytes: Uint8Array<ArrayBuffer>;
  /** Throws where the file written cannot be read or written again: it is no file to keep. */
  readonly restored: (written: Uint8Array<ArrayBuffer>) => Promise<Uint8Array<ArrayBuffer>>;
};

/** Which pages are to be written anew, by index and object number. */
export type PagesWrittenAnew = (index: number, objectNumber: number) => boolean;

const isSame = (a: PdfObject, b: PdfObject): boolean =>
  a instanceof PdfRef && b instanceof PdfRef ? a.objectNumber === b.objectNumber : a === b;

/** What a page's stand-ins name and the default spaces it draws in, held on the page; null where there is neither. */
function heldOf(resources: KeptResources, standIns: StandIns | null): PdfDict | null {
  const spaces = resources.entries('ColorSpace');
  const patterns = resources.entries('Pattern');
  const held = { ColorSpace: new PdfDict(), Pattern: new PdfDict() };
  const hold = (into: PdfDict, from: PdfDict | null, name: string) => {
    const value = from?.get(name);
    if (value !== undefined) into.set(name, value);
  };
  for (const name of DEFAULT_SPACES) hold(held.ColorSpace, spaces, name);
  for (const { spaceName, pattern } of standIns?.values() ?? []) {
    hold(held.ColorSpace, spaces, spaceName);
    if (pattern !== null) hold(held.Pattern, patterns, pattern);
  }
  return held.ColorSpace.size + held.Pattern.size > 0 ? PdfDict.of(held) : null;
}

/** One page's colours put back in the file the reader wrote, its default spaces with them. */
function restorePage(pdf: PDF, page: PdfDict, standIns: StandIns | null): void {
  const held = resolved(pdf, page.get(HELD_KEY));
  page.delete(HELD_KEY);
  if (!(held instanceof PdfDict)) throw new Error('what the page holds was not written');
  const read = resolved(pdf, inherited(pdf, page, 'Resources'));
  const resources = read instanceof PdfDict ? read.clone() : new PdfDict();
  /** Names an entry held in the page's resources, by its own name where no other entry has taken it. */
  const name = (category: string, own: string): string => {
    const value = entriesOf(pdf, held, category)?.get(own);
    if (value === undefined) return own;
    const entries = entriesOf(pdf, resources, category)?.clone() ?? new PdfDict();
    let free = own;
    for (let at = 0; entries.has(free) && !isSame(entries.get(free)!, value); at += 1)
      free = `LdHeld${at}`;
    entries.set(free, value);
    resources.set(category, entries);
    return free;
  };
  const defaults = entriesOf(pdf, held, 'ColorSpace');
  for (const space of DEFAULT_SPACES) if (defaults?.has(space)) name('ColorSpace', space);
  const named = new Map<StoodInFor, string>();
  const spaceOf = (stood: StoodInFor): string => {
    const known = named.get(stood);
    if (known !== undefined) return known;
    const taken = name('ColorSpace', stood.spaceName);
    const space = taken === stood.spaceName ? stood.space : `/${taken}`;
    named.set(stood, space);
    return space;
  };
  if (standIns)
    for (const stream of contentStreamsOf(pdf, page)) {
      const { content, stood } = StandInColours.putBack(stream.getDecodedData(), standIns, spaceOf);
      for (const { pattern } of stood)
        if (pattern !== null && name('Pattern', pattern) !== pattern)
          throw new Error('a pattern’s name is taken');
      if (stood.size > 0) stream.setData(content);
    }
  page.set('Resources', resources);
}

/** A page's sheet, the whole of what it can draw on. */
function sheetOf(page: PDFPage): Box {
  const { x, y, width, height } = page.getMediaBox();
  return [x, y, x + width, y + height];
}

/** A page's content with what the reader would not write said as it does; null where it writes all of it. */
function madeWhole(
  content: Uint8Array,
  sheet: Box,
  resources: KeptResources,
  isClipKept: boolean,
): Uint8Array | null {
  const steps: readonly ((said: Uint8Array) => Uint8Array | null)[] = [
    saidColours,
    (said) => (isClipKept ? clipsByWords(said, sheet, resources.masks) : null),
    outlinedWords,
    (said) => wholeStates(said, resources.states),
  ];
  const whole = steps.reduce((said, step) => step(said) ?? said, content);
  return whole === content ? null : whole;
}

/**
 * Each clip words make on the pages `indexes` made a soft mask that draws them, in the writer's copy of the file: a
 * redaction then takes what it covers of them out of the mask, as out of any other (cut-under-redactions.ts).
 */
export function maskWordClips(pdf: PDF, indexes: Iterable<number>): void {
  const lender = new ResourceLender(pdf);
  const pages = pdf.getPages();
  for (const index of indexes) {
    const page = pages[index]!;
    const content = joinedContent(contentStreamsOf(pdf, page.dict));
    const named = inherited(pdf, page.dict, 'Resources') ?? new PdfDict();
    const own = resolved(pdf, named);
    if (!content || !(own instanceof PdfDict)) continue;
    const resources = new KeptResources(pdf, named, own, lender);
    const masked = clipsByWords(content, sheetOf(page), resources.masks, 'words');
    if (!masked) continue;
    page.dict.set('Contents', pdf.register(new PdfStream(undefined, masked)));
    if (resources.ref) page.dict.set('Resources', resources.ref);
  }
}

/** What is written anew, and what is drawn on it meanwhile. */
export type KeepOptions = {
  readonly password: string | null;
  /** The pages written anew. */
  readonly anew: PagesWrittenAnew;
  /** What is drawn on the pages meanwhile, as plain data: no colour it names is taken for one of the file's. */
  readonly drawn?: unknown;
  /** The pages, by index, words are taken from that others are clipped to: no mask keeps what is taken. */
  readonly clipsTaken?: (index: number) => boolean;
  readonly log?: PdfEngineLog;
};

/**
 * `stored` made ready for the reader to write pages of it anew, and how what it wrote is made whole; the stored bytes
 * themselves where those pages hold nothing the reader would lose, or the writer cannot read the file.
 */
export async function keepDrawing(
  stored: Uint8Array<ArrayBuffer>,
  { password, anew, drawn, clipsTaken = () => false, log = () => {} }: KeepOptions,
): Promise<KeptDrawing> {
  const avoided = StandInColours.named(drawn);
  const asIs: KeptDrawing = { bytes: stored, restored: async (written) => written };
  const pdf = await openWriter(stored, password);
  if (!pdf) return asIs;
  const lender = new ResourceLender(pdf);
  const all = new Map<PdfDict, KeptResources>();
  const restoring = new Map<number, StandIns | null>();
  let changed = 0;
  for (const [index, held] of pdf.getPages().entries()) {
    const { ref, dict: page } = held;
    if (!anew(index, ref.objectNumber)) continue;
    const named = inherited(pdf, page, 'Resources') ?? new PdfDict();
    const read = resolved(pdf, named);
    const own = read instanceof PdfDict ? read : new PdfDict();
    const resources = all.get(own) ?? new KeptResources(pdf, named, own, lender);
    all.set(own, resources);
    const content = joinedContent(contentStreamsOf(pdf, page));
    const said = content && madeWhole(content, sheetOf(held), resources, !clipsTaken(index));
    const stood =
      content &&
      resources.unwritten.size > 0 &&
      StandInColours.set(said ?? content, resources.unwritten, avoided);
    const drawn = stood ? stood.content : said;
    const standIns = stood ? stood.standIns : null;
    const kept = heldOf(resources, standIns);
    if (resources.ref) page.set('Resources', resources.ref);
    if (drawn) page.set('Contents', pdf.register(new PdfStream(undefined, drawn)));
    if (kept) {
      page.set(HELD_KEY, kept);
      restoring.set(ref.objectNumber, standIns);
    }
    if (resources.ref || drawn || kept) changed += 1;
  }
  if (changed === 0) return asIs;
  log(`[pdf] drawing-kept pages=${changed} colours=${restoring.size}`);
  const incremental = pdf.canSaveIncrementally() === null;
  return {
    bytes: (await pdf.save({ incremental })) as Uint8Array<ArrayBuffer>,
    restored: async (rewritten) => {
      if (restoring.size === 0) return rewritten;
      const again = await openWriter(rewritten, password);
      if (!again) throw new Error('the file written cannot be read');
      const pages = new Map(again.getPages().map((page) => [page.ref.objectNumber, page.dict]));
      for (const [number, standIns] of restoring) {
        const page = pages.get(number);
        if (!page) throw new Error('a page written anew is not in the file');
        restorePage(again, page, standIns);
      }
      return (await again.save()) as Uint8Array<ArrayBuffer>;
    },
  };
}
