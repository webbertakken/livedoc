// The pictures the pages' content draws, as the file holds them (docs/specs/035-pdf-documents/redaction-and-
// protection.md "Cutting a picture to what shows"): each found by its stored bytes, but those a mark, a pattern or a
// glyph draws too; its samples where its filters leave them plain; and new bytes put in their place.
import {
  PdfArray,
  PdfDict,
  PdfName,
  PdfRef,
  PdfStream,
  type PDF,
  type PdfObject,
} from '@libpdf/core';
import { PDF_MAX_TREE_DEPTH } from '../limits';
import { PictureSamples, type Samples, type ShownPart } from '../picture-samples';
import { pictureKey } from './reduce-pictures';

// The filters that leave plain samples (ISO 32000-1, 7.4), under their long names and an inline picture's short ones.
const PLAIN_FILTERS = new Set([
  'FlateDecode',
  'LZWDecode',
  'ASCII85Decode',
  'ASCIIHexDecode',
  'RunLengthDecode',
]);
/** What of a stream's dictionary says how its samples are packed, given up as they are written anew. */
const PACKING = ['Filter', 'DecodeParms', 'Length'] as const;

/** An entry followed where it is a reference. */
export type Follow = (value: PdfObject | undefined) => PdfObject | null | undefined;

/** One stream to cut, a picture or a mask of one: its reference in the file read, and what of it shows. */
export type Part = { readonly ref: PdfRef; readonly stream: PdfStream; readonly shown: ShownPart };

const keyOf = (ref: PdfRef): string => `${ref.objectNumber} ${ref.generation}`;

/** A number of a dictionary; nought where it names none. */
export const numberOf = (dict: PdfDict, key: string): number => dict.getNumber(key)?.value ?? 0;

/** The filters a stream is packed by, in order. */
export function filtersOf(stream: PdfStream, follow: Follow): readonly string[] {
  const filter = follow(stream.get('Filter'));
  if (filter instanceof PdfName) return [filter.value];
  if (!(filter instanceof PdfArray)) return [];
  return filter.toArray().map((each) => {
    const name = follow(each);
    return name instanceof PdfName ? name.value : '';
  });
}

/** How many channels a colour space has; null where it names none this knows. */
function channelsOf(space: PdfObject | null | undefined, follow: Follow): number | null {
  if (space instanceof PdfName)
    return ({ DeviceGray: 1, DeviceRGB: 3, DeviceCMYK: 4 } as const)[space.value] ?? null;
  if (!(space instanceof PdfArray)) return null;
  const family = follow(space.at(0));
  switch (family instanceof PdfName ? family.value : '') {
    case 'ICCBased': {
      const profile = follow(space.at(1));
      return profile instanceof PdfDict ? numberOf(profile, 'N') || null : null;
    }
    case 'DeviceN': {
      const names = follow(space.at(1));
      return names instanceof PdfArray ? names.length : null;
    }
    case 'CalRGB':
    case 'Lab':
      return 3;
    case 'Indexed':
    case 'Separation':
    case 'CalGray':
      return 1;
    default:
      return null;
  }
}

/** A stream's samples as it holds them; null where its filters do not leave them plain, or fewer than it says. */
export function samplesOf(stream: PdfStream, follow: Follow): Samples | null {
  if (!filtersOf(stream, follow).every((name) => PLAIN_FILTERS.has(name))) return null;
  const stencil = stream.getBool('ImageMask')?.value === true;
  const channels = stencil ? 1 : channelsOf(follow(stream.get('ColorSpace')), follow);
  const bits = stencil ? 1 : numberOf(stream, 'BitsPerComponent');
  if (!channels || !bits) return null;
  try {
    const samples: Samples = {
      data: stream.getDecodedData(),
      width: numberOf(stream, 'Width'),
      height: numberOf(stream, 'Height'),
      bits: bits * channels,
    };
    return PictureSamples.areWhole(samples) ? samples : null;
  } catch {
    return null;
  }
}

/** Puts `data`, packed by `filter`, into the stream in place of what it held. */
export function put(
  stream: PdfStream,
  data: Uint8Array,
  filter: 'FlateDecode' | 'DCTDecode',
): void {
  for (const key of PACKING) stream.delete(key);
  // Setting the bytes takes the filter away, as for bytes not yet packed: these are, so it is named after.
  stream.setData(data);
  stream.set('Filter', PdfName.of(filter));
}

/**
 * Every picture the file draws from a mark, a pattern or a glyph: one shown there too is shown whole, as far as what
 * the pages leave of it tells.
 */
function drawnElsewhere(pdf: PDF): ReadonlySet<string> {
  // The keys that lead to what is drawn so, and those that lead from it back to the pages.
  const elsewhere = new Set(['Annots', 'Pattern', 'CharProcs']);
  const back = new Set(['P', 'Parent', 'Dest', 'A', 'StructParent']);
  const pictures = new Set<string>();
  const seen = new Set<string>();
  const stack: { value: PdfObject; under: boolean; depth: number }[] = pdf
    .getPages()
    .map((page) => ({ value: page.dict, under: false, depth: 0 }));
  while (stack.length > 0) {
    const { value, under, depth } = stack.pop()!;
    if (depth >= PDF_MAX_TREE_DEPTH) continue;
    if (value instanceof PdfRef) {
      const key = `${keyOf(value)} ${under}`;
      const body = seen.has(key) ? null : pdf.getObject(value);
      seen.add(key);
      if (!body) continue;
      if (under && body instanceof PdfStream && body.getName('Subtype')?.value === 'Image')
        pictures.add(keyOf(value));
      stack.push({ value: body, under, depth: 0 });
    } else if (value instanceof PdfDict) {
      for (const [{ value: key }, each] of value)
        if (!back.has(key))
          stack.push({ value: each, under: under || elsewhere.has(key), depth: depth + 1 });
    } else if (value instanceof PdfArray)
      for (const each of value.toArray()) stack.push({ value: each, under, depth: depth + 1 });
  }
  return pictures;
}

/** Each picture of the pages' content by `pictureKey`: every stream of its bytes, but those drawn elsewhere too. */
export function picturesOf(pdf: PDF, wanted: ReadonlySet<string>): Map<string, Part[]> {
  const found = new Map<string, Part[]>();
  const elsewhere = drawnElsewhere(pdf);
  const seen = new Set<string>();
  const stack: { value: PdfObject; depth: number }[] = pdf
    .getPages()
    .map((page) => ({ value: page.getResources(), depth: 0 }));
  while (stack.length > 0) {
    const { value, depth } = stack.pop()!;
    if (depth >= PDF_MAX_TREE_DEPTH) continue;
    if (value instanceof PdfRef) {
      if (seen.has(keyOf(value))) continue;
      seen.add(keyOf(value));
      const body = pdf.getObject(value);
      if (!body) continue;
      if (!(body instanceof PdfStream) || body.getName('Subtype')?.value !== 'Image') {
        stack.push({ value: body, depth: 0 });
        continue;
      }
      const key = pictureKey(body.data);
      if (!wanted.has(key)) continue;
      const parts = found.get(key) ?? [];
      if (!elsewhere.has(keyOf(value))) parts.push({ ref: value, stream: body, shown: null });
      found.set(key, parts);
    } else if (value instanceof PdfDict)
      for (const [, each] of value) stack.push({ value: each, depth: depth + 1 });
    else if (value instanceof PdfArray)
      for (const each of value.toArray()) stack.push({ value: each, depth: depth + 1 });
  }
  return found;
}

/** A picture's width and height, in pixels. */
export const sizeOf = (stream: PdfStream): readonly [number, number] => [
  numberOf(stream, 'Width'),
  numberOf(stream, 'Height'),
];

/** Whether some of the stream's pixels lie outside what is kept of it. */
export const isPartly = ({ stream, shown }: Part): boolean => {
  const [width, height] = sizeOf(stream);
  return !PictureSamples.isWhole(PictureSamples.kept(shown, width, height), width, height);
};
