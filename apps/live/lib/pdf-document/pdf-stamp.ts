// Placing a stamp (docs/specs/035-pdf-documents/marks.md "Stamps"): its colour by its tone, its words fixed as it is
// placed (a dynamic stamp's who and when), its box at its natural size, at most a third of the page's width, centred
// on the press and held to the page, and the mark written in one change. The state names its stored file the first
// time anything is changed (live-editing-and-storage.md "The layout").
import type * as Y from 'yjs';
import { standardColours, type BlobKey } from '@livedoc/document';
import {
  Mark,
  PageReading,
  StampIdentity,
  StampLayout,
  type Box,
  type CustomStampRecord,
  type PageName,
  type PagePoint,
  type PdfLimitRefusal,
  type Stamp,
  type StampTone,
} from '@livedoc/pdf-documents';
import { addMadeMark } from './pdf-mark-add';

const strong = (name: StampTone): string =>
  standardColours('strong', 'light').find((colour) => colour.name === name)!.hex;

/** (default) Each tone's colour: the colour picker's strong tone for light paper. */
export const STAMP_COLOURS: Readonly<Record<StampTone, string>> = {
  green: strong('green'),
  red: strong('red'),
  blue: strong('blue'),
};

/** (default) The widest a stamp is placed, as a share of its page's width. */
const STAMP_MAX_PAGE_SHARE = 1 / 3;

/** (default) The months as a dynamic stamp writes them: English, cut to three letters, whatever the browser's language. */
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

const twoDigits = (n: number): string => String(n).padStart(2, '0');

/** The browser's date and 24-hour time as a dynamic stamp writes it: "21 Nov 2026, 14:02". */
export function stampWhen(now: number): string {
  const when = new Date(now);
  const day = `${when.getDate()} ${MONTHS[when.getMonth()]} ${when.getFullYear()}`;
  return `${day}, ${twoDigits(when.getHours())}:${twoDigits(when.getMinutes())}`;
}

/** Who places a stamp, and when: the display name, the time, and their stamp identity where they have one. */
type StampedBy = { author: string; now: number; identity?: StampIdentity };

/** A stamp's words as placed: its name in capitals, and a dynamic stamp's who and when below it, then the stamper's
 *  title and organisation where either is set, cut to the stamp's width (marks.md "Stamps"). */
export function stampLines(stamp: Stamp, by: StampedBy): readonly string[] {
  const name = stamp.name.toUpperCase();
  return stamp.dynamic ? StampLayout.clip([name, ...whoAndWhen(by)]) : [name];
}

/** A dynamic stamp's second line, who and when, and its third, the stamper's identity where they set one. */
function whoAndWhen(by: StampedBy): readonly string[] {
  const who = by.author.trim();
  const when = stampWhen(by.now);
  const identity = by.identity ? StampIdentity.line(by.identity) : null;
  const detail = who === '' ? when : `by ${who}, ${when}`;
  return identity === null ? [detail] : [detail, identity];
}

/**
 * A custom stamp's lines as placed (custom-stamps.md "Placing one"): its name, then who and when where it shows them,
 * the third line held to the second's width, as the name is not drawn.
 */
export function customStampLines(stamp: CustomStampRecord, by: StampedBy): readonly string[] {
  if (!stamp.dynamic) return [stamp.name];
  return [stamp.name, ...StampLayout.clip(['', ...whoAndWhen(by)]).slice(1)];
}

/** A stamp's category in telemetry (marks.md "Telemetry and observability": `Stamp.<Standard|Dynamic|Custom>`). */
export const stampKindName = (stamp: Stamp): 'Standard' | 'Dynamic' =>
  stamp.dynamic ? 'Dynamic' : 'Standard';

const within = (n: number, low: number, high: number): number => Math.max(low, Math.min(n, high));

/** Where a stamp of these words lies, placed by a press on a page: its natural size, centred, held to the page. */
export const placeStamp = (lines: readonly string[], at: PagePoint, page: Box): Box =>
  placeNatural(StampLayout.natural(lines), at, page);

/** Where a stamp of this natural size lies: at most a third of the page's width, its shape kept, centred on the press
 *  and held to the page. */
export function placeNatural(
  natural: { readonly width: number; readonly height: number },
  at: PagePoint,
  page: Box,
): Box {
  const [pageLeft, pageBottom, pageRight, pageTop] = page;
  const scale = Math.min(1, ((pageRight - pageLeft) * STAMP_MAX_PAGE_SHARE) / natural.width);
  const width = natural.width * scale;
  const height = natural.height * scale;
  const left = within(at.x - width / 2, pageLeft, pageRight - width);
  const bottom = within(at.y - height / 2, pageBottom, pageTop - height);
  return [left, bottom, left + width, bottom + height];
}

export type StampMade =
  { ok: true; mark: Mark } | { ok: false; reason: PdfLimitRefusal | 'no_stamp' };

/** Where a placed stamp goes: its page, the stored file the live changes are on, and the page as it reads. */
type StampWhere = {
  page: PageName;
  stored: { blob: BlobKey; pages: number };
  reading: PageReading;
  // A signature field's box it is fitted into (signing.md "Drawn signatures": Placing); absent, placed by the press.
  fit?: Box;
};

/**
 * A stamp's place on the page as it reads (marks.md "On a page the file turns"): placed by the press, or fitted into
 * a signature field's box as that box reads, then standing at the page's turn.
 */
function placedAsRead(
  reading: PageReading,
  natural: { readonly width: number; readonly height: number },
  at: PagePoint,
  fit: Box | undefined,
): { readonly rect: Box; readonly turn?: number } {
  const box = fit
    ? fitInto(natural, PageReading.boxAsRead(reading, fit))
    : placeNatural(natural, PageReading.fromPage(reading, at), PageReading.box(reading));
  return PageReading.placed(reading, box);
}

/** Where a picture of this natural size lies fitted into a box: as large as fits, its shape kept, centred. */
export function fitInto(
  natural: { readonly width: number; readonly height: number },
  [left, bottom, right, top]: Box,
): Box {
  const scale = Math.min((right - left) / natural.width, (top - bottom) / natural.height);
  const width = natural.width * scale;
  const height = natural.height * scale;
  const x = left + (right - left - width) / 2;
  const y = bottom + (top - bottom - height) / 2;
  return [x, y, x + width, y + height];
}
type StampBy = StampedBy & { authorKey?: string | null; id: string };

/** A stamp placed by a press on a page, its words fixed now, as one change. */
export function addStamp(
  doc: Y.Doc,
  where: StampWhere,
  stamp: Stamp,
  at: PagePoint,
  by: StampBy,
): StampMade {
  const lines = stampLines(stamp, by);
  return written(
    doc,
    where,
    Mark.stamp({
      ...markedBy(where, by),
      colour: STAMP_COLOURS[stamp.tone],
      ...placedAsRead(where.reading, StampLayout.natural(lines), at, undefined),
      stamp: stamp.id,
      lines,
    }),
  );
}

/** (default) A custom stamp's colour, which only its outline shows while its picture is on its way: the Blue tone's. */
export const CUSTOM_STAMP_COLOUR = STAMP_COLOURS.blue;

/** A custom stamp placed by a press on a page (custom-stamps.md "Placing one"), its picture already held; a drawn
 *  signature alike (signing.md "Drawn signatures"). */
export function addCustomStamp(
  doc: Y.Doc,
  where: StampWhere,
  stamp: CustomStampRecord,
  at: PagePoint,
  by: StampBy,
): StampMade {
  const lines = customStampLines(stamp, by);
  return written(
    doc,
    where,
    Mark.stamp({
      ...markedBy(where, by),
      colour: CUSTOM_STAMP_COLOUR,
      ...placedAsRead(
        where.reading,
        StampLayout.picturedNatural(lines, stamp.natural),
        at,
        where.fit,
      ),
      stamp: stamp.id,
      lines,
      picture: stamp.picture,
      // A drawn signature's kind (signing.md "Drawn signatures": In the file).
      ...(stamp.signing ? { signing: stamp.signing } : {}),
    }),
  );
}

const markedBy = (where: StampWhere, by: StampBy) => ({
  id: by.id,
  page: where.page,
  opacity: 1,
  author: by.author,
  ...Mark.keyed(by.authorKey),
  createdAt: by.now,
});

function written(doc: Y.Doc, where: StampWhere, mark: Mark | null): StampMade {
  if (!mark) return { ok: false, reason: 'no_stamp' };
  const refusal = addMadeMark(doc, where.stored, mark);
  return refusal ? { ok: false, reason: refusal } : { ok: true, mark };
}
