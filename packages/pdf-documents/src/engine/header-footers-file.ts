// Header and footer sets in the file (docs/specs/035-pdf-documents/document-tools.md "In the file"): each set kept
// under the catalog's page-piece dictionary, `/PieceInfo /LiveDoc /Private /HeaderFooters`, its id and its settings as
// JSON text, so Update finds it again; and each box's words in marked content `/Artifact` naming the set by its id.
// The reader writes a mark's properties as text only, so the bake writes `/Type` and `/Subtype` again as the names
// the format asks for. Read and written with the writer.
import { PdfArray, PdfDict, PdfRef, PdfStream, PdfString, type PDF } from '@libpdf/core';
import {
  HeaderFooter,
  type HeaderFooterId,
  type HeaderFooterSet,
  type HeaderFootersRead,
  type ShownHeaderFooter,
} from '../header-footer';
import { PdfDate } from '../pdf-date';
import { HEADER_SET_KEY } from './header-artifacts';

/** The page-piece dictionary's entry LiveDoc keeps its data under, and its sets' key there. */
const PIECE = 'LiveDoc';
const SETS = 'HeaderFooters';

/** What a bake wrote of the sets: how many stand, and how many content streams had their artifacts named. */
export type HeaderFootersWritten = { readonly sets: number; readonly streams: number };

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

/** The sets the file keeps under its catalog's page-piece dictionary; none where it keeps none. */
export function readHeaderFooters(pdf: PDF): HeaderFootersRead {
  const piece = dictAt(pdf, dictAt(pdf, pdf.getCatalog(), 'PieceInfo'), PIECE);
  const list = resolved(pdf, dictAt(pdf, piece, 'Private')?.get(SETS));
  const sets = new Map<HeaderFooterId, HeaderFooterSet>();
  let unreadable = 0;
  if (!(list instanceof PdfArray)) return { sets, unreadable };
  for (let at = 0; at < list.length; at += 1) {
    const value = resolved(pdf, list.at(at));
    const parsed = value instanceof PdfString ? parsedJson(value.asString()) : null;
    const record =
      typeof parsed === 'object' && parsed !== null ? (parsed as Record<string, unknown>) : {};
    const set = HeaderFooter.parse(record.set);
    if (HeaderFooter.isId(record.id) && set) sets.set(record.id, set);
    else unreadable += 1;
  }
  return { sets, unreadable };
}

// A mark's properties as the reader writes them: `/Type (Pagination)`, `/Subtype (Header)`.
const TEXT_NAMES = /\/(Type|Subtype)\s*\((Pagination|Header|Footer)\)/g;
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
 * The sets standing written into the catalog's page-piece dictionary, in place of those it kept (none where none
 * stands), and every artifact the pages draw a set in named as the format asks.
 */
export function writeHeaderFooters(
  pdf: PDF,
  shown: readonly ShownHeaderFooter[],
): HeaderFootersWritten {
  let streams = 0;
  for (const page of pdf.getPages())
    for (const stream of streamsOf(pdf, page.dict)) {
      const fixed = named(stream.getDecodedData());
      if (!fixed) continue;
      stream.setData(fixed);
      streams += 1;
    }
  const catalog = pdf.getCatalog();
  const pieces = dictAt(pdf, catalog, 'PieceInfo');
  if (shown.length === 0) {
    if (pieces?.has(PIECE)) {
      pieces.delete(PIECE);
      if (pieces.size === 0) catalog.delete('PieceInfo');
      else pieces.dirty = true;
      catalog.dirty = true;
    }
    return { sets: 0, streams };
  }
  const latest = shown
    .map(({ set }) => set.date)
    .sort()
    .at(-1)!;
  const [year, month, day] = latest.split('-').map(Number);
  const piece = PdfDict.of({
    LastModified: PdfString.fromString(
      PdfDate.write(Date.UTC(year ?? 0, (month ?? 1) - 1, day ?? 1)),
    ),
    Private: PdfDict.of({
      [SETS]: PdfArray.of(
        ...shown.map(({ id, set }) => PdfString.fromString(JSON.stringify({ id, set }))),
      ),
    }),
  });
  const own = pieces ?? new PdfDict();
  own.set(PIECE, piece);
  own.dirty = true;
  if (!pieces) catalog.set('PieceInfo', own);
  catalog.dirty = true;
  return { sets: shown.length, streams };
}
