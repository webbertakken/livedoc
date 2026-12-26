// A text document's files (files-and-print.md "Opening" and "Downloading"): any `.odt`, `.ott`, `.fodt`, `.docx`,
// `.dotx` or `.docm` read into the model under the package's guards and the document's limits, with its import report;
// and the model written as the file its format leaves as.
import {
  packageKind,
  refuse,
  RELATIONSHIP_TYPES,
  resolvePartName,
  type PackageBudgets,
  type PackageRefusal,
} from '@livedoc/office-packages';
import type { Block, Inline } from './model/blocks';
import { TextDocument } from './model/text-document';
import { DocumentTabs } from './model/document-tabs';
import { SourceParts } from './model/source-parts';
import { KEPT_CONTENT_MAX_BYTES, KEPT_PARTS_MAX_BYTES, TEXT_DOCUMENT_MAX_CHARS } from './limits';
import { readOdfFile } from './odf/odf-file';
import { writeOdf } from './odf/odf-write';
import { readOoxmlFile } from './ooxml/ooxml-read';
import { writeOoxml } from './ooxml/ooxml-write';
import { Styles } from './model/styles';
import type { HeaderFooter } from './model/headers';
import type { PageSetup } from './model/sections';
import { Watermarks, type Size } from './model/watermark';
import {
  odfWatermarkElement,
  odfWatermarkPicture,
  readOdfImageWatermark,
  readOdfWatermark,
} from './odf/odf-watermark';
import {
  ooxmlWatermarkElement,
  ooxmlWatermarkImageId,
  readOoxmlImageWatermark,
  readOoxmlWatermark,
} from './ooxml/ooxml-watermark';
import { adoptOoxmlMedia } from './ooxml/ooxml-pictures';
import { keptEntries } from './odf/odf-read';
import { findMedia, MediaTaken, type FoundMedia } from './picture-media';
import { ReportBuilder, type ImportReport } from './report';
import type { TextDocumentFileType } from './file-types';
import { convertTextDocument, type ConversionLoss } from './convert';

export type TextDocumentRead =
  | { ok: true; document: TextDocument; report: ImportReport; fileType: TextDocumentFileType }
  | PackageRefusal;

/** Kept XML past the limit is dropped, block by block and inline by inline, in reading order, and reported. */
function withinKeptLimit(
  document: TextDocument,
  report: ReportBuilder,
  limit: number,
): TextDocument {
  let used = 0;
  const fits = (xml: string) => {
    used += xml.length;
    return used <= limit;
  };
  let dropped = 0;
  const within = (blocks: readonly Block[]): Block[] =>
    blocks.flatMap((block): Block[] => {
      if (block.type === 'kept') {
        if (fits(block.xml.xml)) return [block];
        dropped += 1;
        return [];
      }
      if (block.type === 'table') {
        const rows = block.rows.map((row) => ({
          ...row,
          cells: row.cells.map((cell) => ({ ...cell, blocks: within(cell.blocks) })),
        }));
        return [{ ...block, rows }];
      }
      if (block.type !== 'paragraph') return [block];
      const inlines = block.inlines.filter((i: Inline) => {
        if (i.type !== 'kept' || fits(i.xml.xml)) return true;
        dropped += 1;
        return false;
      });
      return [inlines.length === block.inlines.length ? block : { ...block, inlines }];
    });
  const held = DocumentTabs.mapBodies(document, within);
  if (dropped === 0) return document;
  report.drop('kept-limit', 'kept content', dropped);
  return held;
}

/**
 * The file's undrawn parts within their limit, and the rest reported: the smallest are kept first, so a theme and the
 * settings never give way to a font. A part past it is emptied where it stands, for what is drawn from it stands
 * without it; an XML one goes with what names it.
 */
function withinPartsLimit(
  document: TextDocument,
  report: ReportBuilder,
  limit: number,
): TextDocument {
  const { source } = document;
  if (!source || SourceParts.bytes(source) <= limit) return document;
  const past = new Set<string>();
  let held = 0;
  const bySize = [...SourceParts.of(source)].sort((a, b) => a.data.byteLength - b.data.byteLength);
  for (const part of bySize) {
    held += part.data.byteLength;
    if (held <= limit) continue;
    past.add(part.name);
    report.drop('kept-part-limit', part.name);
  }
  const within = SourceParts.map(source, (part) => {
    if (!past.has(part.name)) return part;
    return /[/+]xml$/i.test(part.mediaType) ? null : { ...part, data: new Uint8Array() };
  });
  return { ...document, source: within };
}

/** `maxObjects`: the most pictures a text document holds (objects.md "In the formats"); past it, the rest stay kept. */
export type ReadLimits = {
  budgets?: PackageBudgets;
  maxChars?: number;
  keptBytes?: number;
  partBytes?: number;
  maxObjects?: number;
};

/** A text document file read into the model, in the format it arrived in. */
export async function readTextDocumentFile(
  file: Uint8Array,
  limits: ReadLimits = {},
): Promise<TextDocumentRead> {
  // The readers view the bytes through their own ArrayBuffer.
  const bytes = new Uint8Array(file);
  const report = new ReportBuilder();
  let document: TextDocument;
  let fileType: TextDocumentFileType;
  if (packageKind(bytes) === 'ooxml') {
    const read = await readOoxmlFile(bytes, report, limits.budgets, limits.maxObjects);
    if (!read.ok) return read;
    document = read.document;
    fileType = 'docx';
  } else {
    const read = await readOdfFile(bytes, report, limits.budgets, limits.maxObjects);
    if (!read.ok) return read;
    document = read.document;
    fileType = read.flat ? 'fodt' : 'odt';
  }
  if (TextDocument.characters(document) > (limits.maxChars ?? TEXT_DOCUMENT_MAX_CHARS))
    return refuse('document_too_large');
  document = await liftWatermark(document, report);
  document = withinKeptLimit(document, report, limits.keptBytes ?? KEPT_CONTENT_MAX_BYTES);
  document = withinPartsLimit(document, report, limits.partBytes ?? KEPT_PARTS_MAX_BYTES);
  return { ok: true, document, report: report.build(), fileType };
}

/** A written file, and what the other format could not hold when it is a converted copy (none in its own format). */
export type TextDocumentWrite = { readonly bytes: Uint8Array; readonly losses: ConversionLoss[] };

/**
 * The text document as a file: `.odt` or `.fodt` for ODF, `.docx` for OOXML. A file of the other format is a
 * converted copy (standard-mapping.md "Conversion"), the document itself unchanged.
 */
export function writeTextDocumentFile(
  document: TextDocument,
  type: TextDocumentFileType,
  generator = 'LiveDoc',
): TextDocumentWrite {
  const odf = type === 'odt' || type === 'fodt';
  const { document: written, losses } = convertTextDocument(document, odf ? 'odf' : 'ooxml');
  const placed = placeWatermark(written, type === 'fodt');
  const bytes = odf
    ? writeOdf(placed, { flat: type === 'fodt', generator })
    : writeOoxml(placed, generator);
  return { bytes, losses };
}

/** A page's text area: its size within its margins. */
const textAreaOf = (setup: PageSetup): Size => ({
  width: setup.width - setup.margins.left - setup.margins.right,
  height: setup.height - setup.margins.top - setup.margins.bottom,
});

/** The picture an image watermark's kept element names in its header, read as media; none when it names none. */
async function watermarkPicture(
  document: TextDocument,
  kept: Block | Inline,
  story: HeaderFooter,
): Promise<FoundMedia | undefined> {
  const source = document.source;
  let bytes: Uint8Array | undefined;
  let part: string | undefined;
  if (source?.format === 'odf') {
    const picture = odfWatermarkPicture(kept);
    if (picture && 'entry' in picture) {
      part = picture.entry;
      bytes = source.entries.find((e) => e.name === part)?.data;
    } else bytes = picture?.bytes;
  } else if (source?.format === 'ooxml' && story.part) {
    const id = ooxmlWatermarkImageId(kept);
    const rel = (source.relationships.get(story.part) ?? []).find(
      (r) => r.id === id && r.type === RELATIONSHIP_TYPES.image && !r.external,
    );
    part = rel && resolvePartName(story.part, rel.target);
    bytes = part === undefined ? undefined : source.parts.find((p) => p.name === part)?.data;
  }
  const found = bytes && (await findMedia(bytes, part));
  return found && found !== 'too-large' ? found : undefined;
}

/**
 * The watermark a file's headers hold, lifted into the document (page-layout.md "Watermark", "In the file"); an image
 * watermark's picture held as a picture's media is, its entry no longer kept unless kept content still names it.
 */
async function liftWatermark(document: TextDocument, report: ReportBuilder): Promise<TextDocument> {
  const source = document.source;
  const styles = source?.format === 'odf' ? [...source.pageStyles, ...source.automaticStyles] : [];
  const styleOf = (name: string) => styles.find((s) => s.name === name)?.xml;
  const area = textAreaOf(document.section.setup);
  const pictures = new Map<Block | Inline, FoundMedia>();
  for (const { kept, story } of Watermarks.candidates(document)) {
    const found = await watermarkPicture(document, kept, story);
    if (found) pictures.set(kept, found);
  }
  const read = (kept: Block | Inline) =>
    source?.format === 'odf'
      ? (readOdfImageWatermark(kept, pictures.get(kept), styleOf, area) ??
        readOdfWatermark(kept, styleOf))
      : (readOoxmlImageWatermark(kept, () => pictures.get(kept), area) ?? readOoxmlWatermark(kept));
  const lifted = Watermarks.lift(document, (kept) => {
    const watermark = read(kept);
    // Held by the model now, no longer kept content.
    if (watermark && kept.type === 'kept') report.mapped(kept.name);
    return watermark;
  });
  const media = Watermarks.mediaOf(lifted.watermark);
  const found = [...pictures.values()].find((p) => p.key === media);
  if (!found) return lifted;
  const taken = new MediaTaken(1);
  taken.take(found);
  const held: TextDocument = {
    ...lifted,
    media: { [found.key]: found.media, ...lifted.media },
  };
  if (held.source?.format === 'ooxml') return adoptOoxmlMedia(held, taken);
  if (held.source?.format === 'odf')
    return {
      ...held,
      source: { ...held.source, entries: keptEntries(held.source.entries, taken, held) },
    };
  return held;
}

/** The document's watermark placed in its headers, as its format writes one. */
function placeWatermark(document: TextDocument, flat: boolean): TextDocument {
  const normal = Styles.idOfRole(document.styles, 'normal') ?? '';
  return Watermarks.place(
    document,
    document.format === 'odf'
      ? odfWatermarkElement(document, flat)
      : ooxmlWatermarkElement(document),
    normal,
  );
}
