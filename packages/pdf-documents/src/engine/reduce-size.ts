// Reduce file size (docs/specs/035-pdf-documents/document-tools.md "Reducing file size", "Light, in the file"): duplicate
// pictures and font files made one, then a full rewrite, which leaves out what nothing reaches and every earlier
// revision, compresses what is not compressed, and writes the cross-reference as a stream where the version allows.
// A copy of the bytes handed in is rewritten; they are never touched.
import {
  PdfArray,
  PdfBool,
  PdfDict,
  PdfName,
  PdfNumber,
  PdfRef,
  PdfStream,
  PdfString,
  type PDF,
  type PdfObject,
} from '@libpdf/core';
import type { Reduced } from '../engine-contract';
import type { ReduceSettings } from '../reduce-settings';
import { PDF_MAX_TREE_DEPTH } from '../limits';
import { subsetFonts, unembedStandardFonts } from './reduce-fonts';
import {
  dropBookmarks,
  dropEmbeddedFiles,
  dropPrivateData,
  dropScripts,
  dropTags,
  dropThumbnails,
  dropUnusedDestinations,
} from './reduce-discards';
import { pictureKey, type PictureRewrite } from './reduce-pictures';
import { openWriter } from './writer';

/** The keys under which a font descriptor holds its embedded font program (ISO 32000-1, 9.8.1). */
const FONT_FILE_KEYS = new Set(['FontFile', 'FontFile2', 'FontFile3']);

/** (default) Rounds of making duplicates one: a picture is compared again once its soft mask was made one. */
export const REDUCE_DUPLICATE_ROUNDS = 4;

/** The first version whose readers read a cross-reference stream (ISO 32000-1, 7.5.8). */
const XREF_STREAM_VERSION = 1.5;

const keyOf = (ref: PdfRef): string => `${ref.objectNumber} ${ref.generation}`;

/** A direct object written out the same way whenever it is the same: a dictionary's keys sorted. */
function canonical(value: PdfObject, depth = 0): string {
  if (depth >= PDF_MAX_TREE_DEPTH) return '…';
  if (value instanceof PdfRef) return `${keyOf(value)} R`;
  if (value instanceof PdfDict) {
    const entries = [...value]
      .filter(([key]) => key.value !== 'Length')
      .map(([key, each]) => `/${key.value} ${canonical(each, depth + 1)}`)
      .sort();
    return `<<${entries.join(' ')}>>`;
  }
  if (value instanceof PdfArray)
    return `[${value
      .toArray()
      .map((each) => canonical(each, depth + 1))
      .join(' ')}]`;
  if (value instanceof PdfName) return `/${value.value}`;
  if (value instanceof PdfNumber) return String(value.value);
  if (value instanceof PdfString)
    return `<${[...value.bytes].map((b) => b.toString(16)).join('.')}>`;
  if (value instanceof PdfBool) return String(value.value);
  return 'null';
}

/** FNV-1a over a stream's stored bytes: which streams may be the same, before their bytes are compared. */
function fnv(bytes: Uint8Array): number {
  let hash = 0x811c9dc5;
  for (const byte of bytes) hash = Math.imul(hash ^ byte, 0x01000193) >>> 0;
  return hash;
}

const sameBytes = (a: Uint8Array, b: Uint8Array): boolean =>
  a.length === b.length && a.every((byte, at) => byte === b[at]);

/** Every container the catalogue reaches, each indirect object once, with the streams that may be duplicates. */
type Reached = {
  readonly containers: (PdfDict | PdfArray)[];
  /** The streams that may be duplicates: pictures and embedded font programs, by their reference. */
  readonly candidates: Map<string, { readonly ref: PdfRef; readonly stream: PdfStream }>;
};

function reach(pdf: PDF): Reached {
  const containers: (PdfDict | PdfArray)[] = [];
  const candidates: Reached['candidates'] = new Map();
  const seen = new Set<string>();
  const stack: { value: PdfObject; depth: number; fontFile: boolean }[] = [
    { value: pdf.getCatalog(), depth: 0, fontFile: false },
  ];
  while (stack.length > 0) {
    const { value, depth, fontFile } = stack.pop()!;
    if (depth >= PDF_MAX_TREE_DEPTH) continue;
    if (value instanceof PdfRef) {
      const key = keyOf(value);
      const body = pdf.getObject(value);
      if (
        body instanceof PdfStream &&
        (fontFile || body.getName('Subtype')?.value === 'Image') &&
        !candidates.has(key)
      )
        candidates.set(key, { ref: value, stream: body });
      if (seen.has(key) || !body) continue;
      seen.add(key);
      // Depth counts nesting within one object: an object first met far down is still walked whole.
      stack.push({ value: body, depth: 0, fontFile: false });
    } else if (value instanceof PdfDict) {
      containers.push(value);
      for (const [key, each] of value)
        stack.push({ value: each, depth: depth + 1, fontFile: FONT_FILE_KEYS.has(key.value) });
    } else if (value instanceof PdfArray) {
      containers.push(value);
      for (const each of value.toArray())
        stack.push({ value: each, depth: depth + 1, fontFile: false });
    }
  }
  return { containers, candidates };
}

/** Which candidate each duplicate is the same as: the first of each set of the same dictionary and bytes. */
function duplicatesOf(candidates: Reached['candidates']): Map<string, PdfRef> {
  const firsts = new Map<string, { ref: PdfRef; stream: PdfStream }[]>();
  const into = new Map<string, PdfRef>();
  const ordered = [...candidates.values()].sort(
    (a, b) => a.ref.objectNumber - b.ref.objectNumber || a.ref.generation - b.ref.generation,
  );
  for (const each of ordered) {
    const sorted = `${canonical(each.stream)}|${each.stream.data.length}|${fnv(each.stream.data)}`;
    const alike = firsts.get(sorted) ?? [];
    const same = alike.find((first) => sameBytes(first.stream.data, each.stream.data));
    if (same) into.set(keyOf(each.ref), same.ref);
    else firsts.set(sorted, [...alike, each]);
  }
  return into;
}

/** Points every reference to a duplicate at the one it is the same as; how many references changed. */
function pointAtFirsts(containers: readonly (PdfDict | PdfArray)[], into: Map<string, PdfRef>) {
  let changed = 0;
  for (const container of containers) {
    if (container instanceof PdfArray) {
      container.toArray().forEach((each, at) => {
        const first = each instanceof PdfRef ? into.get(keyOf(each)) : undefined;
        if (first) {
          container.set(at, first);
          changed += 1;
        }
      });
      continue;
    }
    for (const [key, each] of [...container]) {
      const first = each instanceof PdfRef ? into.get(keyOf(each)) : undefined;
      if (first) {
        container.set(key.value, first);
        changed += 1;
      }
    }
  }
  return changed;
}

/** Makes duplicate pictures and font files one, a round at a time until none is left; how many were made one. */
export function joinDuplicates(pdf: PDF, rounds = REDUCE_DUPLICATE_ROUNDS): number {
  let joined = 0;
  for (let round = 0; round < rounds; round += 1) {
    const { containers, candidates } = reach(pdf);
    const into = duplicatesOf(candidates);
    if (into.size === 0 || pointAtFirsts(containers, into) === 0) break;
    joined += into.size;
  }
  return joined;
}

/** Entries a picture's dictionary holds that its rewrite gives up: its own colours' decoding and filter settings. */
const GIVEN_UP = ['Decode', 'DecodeParms', 'SMaskInData', 'Length'];

/**
 * Writes each picture of `rewrites` anew where its rewrite is smaller than what it stores; how many were written. A
 * picture whose soft mask was blended with a colour of its own colours (`Matte`) is left as it is.
 */
export function rewritePictures(pdf: PDF, rewrites: ReadonlyMap<string, PictureRewrite>): number {
  if (rewrites.size === 0) return 0;
  let written = 0;
  for (const { stream } of reach(pdf).candidates.values()) {
    if (stream.getName('Subtype')?.value !== 'Image') continue;
    const rewrite = rewrites.get(pictureKey(stream.data));
    if (!rewrite || rewrite.data.length >= stream.data.length) continue;
    const mask = stream.get('SMask');
    const soft = mask instanceof PdfRef ? pdf.getObject(mask) : mask;
    if (soft instanceof PdfDict && soft.has('Matte')) continue;
    // A stencil mask paints with the colour set where it draws: it has no colours of its own to rewrite.
    if (stream.getBool('ImageMask')?.value === true) continue;
    for (const key of GIVEN_UP) stream.delete(key);
    // A colour-key mask names colours of the picture's own colour space, which it no longer has.
    if (stream.get('Mask') instanceof PdfArray) stream.delete('Mask');
    stream.set('Width', PdfNumber.of(rewrite.width));
    stream.set('Height', PdfNumber.of(rewrite.height));
    stream.set('BitsPerComponent', PdfNumber.of(rewrite.bits));
    stream.set('ColorSpace', PdfName.of(rewrite.grey ? 'DeviceGray' : 'DeviceRGB'));
    // Setting the bytes takes the filter away, as for bytes not yet packed: these are, so it is named after.
    stream.setData(rewrite.data);
    stream.set('Filter', PdfName.of(rewrite.jpeg ? 'DCTDecode' : 'FlateDecode'));
    written += 1;
  }
  return written;
}

/**
 * `bytes` rewritten as `settings` ask, its pictures as `rewrites` hold them, as a new file; null where the writer
 * cannot read or write it. Always a full rewrite, even where nothing changed: that is what leaves out what nothing
 * reaches.
 */
export async function reduceSize(
  bytes: Uint8Array,
  settings: ReduceSettings,
  password: string | null,
  rewrites: ReadonlyMap<string, PictureRewrite> = new Map(),
): Promise<Reduced | null> {
  const pdf = await openWriter(bytes, password);
  if (!pdf) return null;
  try {
    const { discard } = settings;
    const duplicates = joinDuplicates(pdf);
    const pictures = rewritePictures(pdf, rewrites);
    const thumbnails = discard.thumbnails ? dropThumbnails(pdf) : 0;
    const privateData = discard.privateData ? dropPrivateData(pdf) : 0;
    const destinations = discard.destinations ? dropUnusedDestinations(pdf) : 0;
    const removed = [
      discard.bookmarks && dropBookmarks(pdf) ? ('bookmarks' as const) : null,
      discard.embeddedFiles && dropEmbeddedFiles(pdf) ? ('embeddedFiles' as const) : null,
      discard.scripts && dropScripts(pdf) ? ('scripts' as const) : null,
      discard.tags && dropTags(pdf) ? ('tags' as const) : null,
    ].filter((each) => each !== null);
    const fonts = settings.subsetFonts ? subsetFonts(pdf) : 0;
    const unembedded = settings.unembedStandardFonts ? unembedStandardFonts(pdf) : 0;
    // The writer hands back the bytes it read where nothing changed: the catalogue set again makes it write anew.
    pdf.getCatalog().set('Type', PdfName.of('Catalog'));
    const saved = await pdf.save({
      incremental: false,
      compressStreams: true,
      compressionThreshold: 0,
      useXRefStream: Number.parseFloat(pdf.version) >= XREF_STREAM_VERSION,
    });
    return {
      bytes: saved as Uint8Array<ArrayBuffer>,
      duplicates,
      pictures,
      thumbnails,
      private: privateData,
      destinations,
      fonts,
      unembedded,
      removed,
    };
  } catch {
    return null;
  }
}
