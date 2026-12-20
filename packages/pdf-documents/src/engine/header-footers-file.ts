// Header and footer sets in the file (docs/specs/035-pdf-documents/document-tools.md "In the file"): each set kept
// under the catalog's page-piece dictionary, `/PieceInfo /LiveDoc /Private /HeaderFooters`, its id and its settings as
// JSON text, so Update finds it again; and each box's words in marked content `/Artifact` naming the set by its id.
// Watermarks are kept beside them, under `/Watermarks`, and drawn the same way ("A watermark in the file").
// The reader writes a mark's properties as text only, so the bake writes `/Type` and `/Subtype` again as the names
// the format asks for. Read and written with the writer.
import { PdfArray, PdfDict, PdfRef, PdfStream, PdfString, type PDF } from '@libpdf/core';
import {
  HeaderFooter,
  type HeaderFooterSet,
  type HeaderFootersRead,
  type ShownHeaderFooter,
} from '../header-footer';
import { PdfDate } from '../pdf-date';
import {
  Background,
  type BackgroundSet,
  type BackgroundsRead,
  type ShownBackground,
} from '../background';
import {
  Watermark,
  type ShownWatermark,
  type WatermarkSet,
  type WatermarksRead,
} from '../watermark';
import { HEADER_SET_KEY } from './header-artifacts';
import { layerWatermarks } from './watermark-layers-file';

/** The page-piece dictionary's entry LiveDoc keeps its data under, and its sets' key there. */
const PIECE = 'LiveDoc';
const SETS = 'HeaderFooters';
const WATERMARKS = 'Watermarks';
const BACKGROUNDS = 'Backgrounds';

/** What a bake wrote: how many sets and watermarks stand, and how many content streams had their artifacts named. */
export type HeaderFootersWritten = {
  readonly sets: number;
  readonly watermarks: number;
  readonly backgrounds: number;
  readonly streams: number;
  /** The watermarks drawn in optional content of their own: shown only when printing, or only on screen. */
  readonly layered: number;
};

/** JSON text read as a value; null where it is no JSON. */
function parsedJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

const resolved = (pdf: PDF, value: unknown): unknown =>
  value instanceof PdfRef ? pdf.getObject(value) : value;

const dictAt = (pdf: PDF, dict: PdfDict | null | undefined, key: string): PdfDict | null => {
  const value = resolved(pdf, dict?.get(key));
  return value instanceof PdfDict ? value : null;
};

/** The entries the file keeps under `key` of its catalog's page-piece dictionary, each read by `parse`. */
function readKept<T>(
  pdf: PDF,
  key: string,
  parse: (value: unknown) => T | null,
  isId: (value: unknown) => value is string,
): { readonly sets: ReadonlyMap<string, T>; readonly unreadable: number } {
  const piece = dictAt(pdf, dictAt(pdf, pdf.getCatalog(), 'PieceInfo'), PIECE);
  const list = resolved(pdf, dictAt(pdf, piece, 'Private')?.get(key));
  const sets = new Map<string, T>();
  let unreadable = 0;
  if (!(list instanceof PdfArray)) return { sets, unreadable };
  for (let at = 0; at < list.length; at += 1) {
    const value = resolved(pdf, list.at(at));
    const parsed = value instanceof PdfString ? parsedJson(value.asString()) : null;
    const record =
      typeof parsed === 'object' && parsed !== null ? (parsed as Record<string, unknown>) : {};
    const set = parse(record.set);
    if (isId(record.id) && set) sets.set(record.id, set);
    else unreadable += 1;
  }
  return { sets, unreadable };
}

/** The sets the file keeps under its catalog's page-piece dictionary; none where it keeps none. */
export const readHeaderFooters = (pdf: PDF): HeaderFootersRead =>
  readKept<HeaderFooterSet>(pdf, SETS, HeaderFooter.parse, HeaderFooter.isId);

/** The watermarks the file keeps beside its sets; none where it keeps none. */
export const readWatermarks = (pdf: PDF): WatermarksRead =>
  readKept<WatermarkSet>(pdf, WATERMARKS, Watermark.parse, Watermark.isId);

/** The backgrounds the file keeps beside its sets (document-tools.md "A background in the file"). */
export const readBackgrounds = (pdf: PDF): BackgroundsRead =>
  readKept<BackgroundSet>(pdf, BACKGROUNDS, Background.parse, Background.isId);

// A mark's properties as the reader writes them: `/Type (Pagination)`, `/Subtype (Header)`.
const TEXT_NAMES = /\/(Type|Subtype)\s*\((Pagination|Header|Footer|Watermark|Background)\)/g;
const LATIN1 = new TextDecoder('latin1');

/** The content stream's bytes with each artifact's properties named as names; null where it holds no set. */
function named(bytes: Uint8Array): Uint8Array | null {
  const text = LATIN1.decode(bytes);
  if (!text.includes(`/${HEADER_SET_KEY}`)) return null;
  const fixed = text.replace(TEXT_NAMES, '/$1 /$2');
  return fixed === text ? null : Uint8Array.from(fixed, (character) => character.charCodeAt(0));
}

/** The content streams a page draws from. */
function streamsOf(pdf: PDF, page: PdfDict): PdfStream[] {
  const contents = resolved(pdf, page.get('Contents'));
  const list = contents instanceof PdfArray ? [...contents] : [contents];
  return list.flatMap((each) => {
    const stream = resolved(pdf, each);
    return stream instanceof PdfStream ? [stream] : [];
  });
}

/**
 * The sets, watermarks and backgrounds standing written into the catalog's page-piece dictionary, in place of those it kept (none
 * where none stands), and every artifact the pages draw one in named as the format asks.
 */
export function writeHeaderFooters(
  pdf: PDF,
  shown: readonly ShownHeaderFooter[],
  watermarks: readonly ShownWatermark[] = [],
  backgrounds: readonly ShownBackground[] = [],
): HeaderFootersWritten {
  let streams = 0;
  for (const page of pdf.getPages())
    for (const stream of streamsOf(pdf, page.dict)) {
      const fixed = named(stream.getDecodedData());
      if (!fixed) continue;
      stream.setData(fixed);
      streams += 1;
    }
  const layered = layerWatermarks(pdf, watermarks);
  const catalog = pdf.getCatalog();
  const pieces = dictAt(pdf, catalog, 'PieceInfo');
  if (shown.length + watermarks.length + backgrounds.length === 0) {
    if (pieces?.has(PIECE)) {
      pieces.delete(PIECE);
      if (pieces.size === 0) catalog.delete('PieceInfo');
      else pieces.dirty = true;
      catalog.dirty = true;
    }
    return { sets: 0, watermarks: 0, backgrounds: 0, streams, layered };
  }
  // The latest day a set or watermark was set down: a watermark's by when it was first added.
  const latest = Math.max(
    ...shown.map(({ set }) => {
      const [year, month, day] = set.date.split('-').map(Number);
      return Date.UTC(year ?? 0, (month ?? 1) - 1, day ?? 1);
    }),
    ...watermarks.map(({ set }) => set.added),
    ...backgrounds.map(({ set }) => set.added),
  );
  const kept = (list: readonly { id: string; set: unknown }[]) =>
    PdfArray.of(...list.map(({ id, set }) => PdfString.fromString(JSON.stringify({ id, set }))));
  const piece = PdfDict.of({
    LastModified: PdfString.fromString(PdfDate.write(latest)),
    Private: PdfDict.of({
      ...(shown.length > 0 ? { [SETS]: kept(shown) } : {}),
      ...(watermarks.length > 0 ? { [WATERMARKS]: kept(watermarks) } : {}),
      ...(backgrounds.length > 0 ? { [BACKGROUNDS]: kept(backgrounds) } : {}),
    }),
  });
  const own = pieces ?? new PdfDict();
  own.set(PIECE, piece);
  own.dirty = true;
  if (!pieces) catalog.set('PieceInfo', own);
  catalog.dirty = true;
  return {
    sets: shown.length,
    watermarks: watermarks.length,
    backgrounds: backgrounds.length,
    streams,
    layered,
  };
}
