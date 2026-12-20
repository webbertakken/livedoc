// Smallest's fonts (docs/specs/035-pdf-documents/document-tools.md "Smallest, in the file"): a TrueType face embedded
// whole under a Type 0 font of identity encoding cut to the glyphs the file's text shows in it, each glyph at its id,
// so no code changes. Only where every content that may set the font was read: the pages, the forms, patterns and
// mark drawings their resources reach, and Type 3 glyphs; a font a field may type in is never cut.
import {
  PdfArray,
  PdfDict,
  PdfName,
  PdfNumber,
  PdfRef,
  PdfStream,
  type PDF,
  type PdfObject,
} from '@libpdf/core';
import { PDF_MAX_TREE_DEPTH } from '../limits';
import { Sfnt } from './sfnt';
import { shownStrings } from './shown-strings';
import { subsetFace } from './subset-face';

const IDENTITY = new Set(['Identity-H', 'Identity-V']);

const resolved = (pdf: PDF, value: PdfObject | undefined): PdfObject | undefined =>
  value instanceof PdfRef ? (pdf.getObject(value) ?? undefined) : value;

const dictOf = (pdf: PDF, value: PdfObject | undefined): PdfDict | null => {
  const read = resolved(pdf, value);
  return read instanceof PdfDict ? read : null;
};

/** A font that may be cut: its Type 0 dictionary, its descendant, its descriptor and its face. */
type Candidate = {
  readonly font: PdfDict;
  readonly descendant: PdfDict;
  readonly descriptor: PdfDict;
  readonly face: PdfStream;
};

/** A Type 0 font of identity encoding over a TrueType face embedded whole (its name carries no subset tag). */
function candidateOf(pdf: PDF, font: PdfDict): Candidate | null {
  if (font.getName('Subtype')?.value !== 'Type0') return null;
  const encoding = resolved(pdf, font.get('Encoding'));
  if (!(encoding instanceof PdfName) || !IDENTITY.has(encoding.value)) return null;
  const kids = resolved(pdf, font.get('DescendantFonts'));
  const descendant = kids instanceof PdfArray ? dictOf(pdf, kids.at(0)) : null;
  if (descendant?.getName('Subtype')?.value !== 'CIDFontType2') return null;
  if (/^[A-Z]{6}\+/.test(descendant.getName('BaseFont')?.value ?? '')) return null;
  const descriptor = dictOf(pdf, descendant.get('FontDescriptor'));
  const face = resolved(pdf, descriptor?.get('FontFile2'));
  return descriptor && face instanceof PdfStream ? { font, descendant, descriptor, face } : null;
}

/** The TrueType face a font of any kind draws from, its own or its descendant's; null where it has none. */
function faceOf(pdf: PDF, font: PdfDict): PdfStream | null {
  const kids = resolved(pdf, font.get('DescendantFonts'));
  const holder = kids instanceof PdfArray ? (dictOf(pdf, kids.at(0)) ?? font) : font;
  const face = resolved(pdf, dictOf(pdf, holder.get('FontDescriptor'))?.get('FontFile2'));
  return face instanceof PdfStream ? face : null;
}

/** A content stream to read, with the resources it names its fonts in. */
type Scope = { readonly content: Uint8Array; readonly resources: PdfDict | null };

/** The page's resources, its own or the nearest of its parents'. */
function pageResources(pdf: PDF, page: PdfDict): PdfDict | null {
  for (let node: PdfDict | null = page, depth = 0; node && depth < PDF_MAX_TREE_DEPTH; depth += 1) {
    const own = dictOf(pdf, node.get('Resources'));
    if (own) return own;
    node = dictOf(pdf, node.get('Parent'));
  }
  return null;
}

/** Every content the file draws text from, each with its resources: what may set a font. */
function scopesOf(pdf: PDF): Scope[] {
  const scopes: Scope[] = [];
  const seen = new Set<PdfObject>();
  const decoded = (stream: PdfStream): Uint8Array | null => {
    try {
      return stream.getDecodedData();
    } catch {
      return null;
    }
  };
  const visitResources = (resources: PdfDict | null, depth: number): void => {
    if (!resources || depth >= PDF_MAX_TREE_DEPTH) return;
    for (const key of ['XObject', 'Pattern'])
      for (const [, each] of dictOf(pdf, resources.get(key)) ?? [])
        visitStream(resolved(pdf, each), depth + 1);
    for (const [, each] of dictOf(pdf, resources.get('Font')) ?? []) {
      const font = dictOf(pdf, each);
      if (font?.getName('Subtype')?.value !== 'Type3' || seen.has(font)) continue;
      seen.add(font);
      const own = dictOf(pdf, font.get('Resources')) ?? resources;
      for (const [, glyph] of dictOf(pdf, font.get('CharProcs')) ?? [])
        visitStream(resolved(pdf, glyph), depth + 1, own);
    }
  };
  function visitStream(value: PdfObject | undefined, depth: number, given?: PdfDict): void {
    if (!(value instanceof PdfStream) || seen.has(value) || depth >= PDF_MAX_TREE_DEPTH) return;
    seen.add(value);
    const resources = dictOf(pdf, value.get('Resources')) ?? given ?? null;
    const content = decoded(value);
    // A picture draws no text; any other stream with content is read.
    if (value.getName('Subtype')?.value === 'Image' || !content) return;
    scopes.push({ content, resources });
    visitResources(resources, depth);
  }
  const appearance = (value: PdfObject | undefined, depth: number): void => {
    const read = resolved(pdf, value);
    if (read instanceof PdfStream) visitStream(read, depth);
    else if (read instanceof PdfDict) for (const [, each] of read) appearance(each, depth + 1);
  };
  for (const page of pdf.getPages()) {
    const resources = pageResources(pdf, page.dict);
    const contents = resolved(pdf, page.dict.get('Contents'));
    const parts = contents instanceof PdfArray ? contents.toArray() : [contents];
    const bytes = parts.flatMap((part) => {
      const stream = resolved(pdf, part);
      const read = stream instanceof PdfStream ? decoded(stream) : null;
      return read ? [read, Uint8Array.of(0x0a)] : [];
    });
    const content = new Uint8Array(bytes.reduce((sum, each) => sum + each.length, 0));
    bytes.reduce((at, each) => (content.set(each, at), at + each.length), 0);
    scopes.push({ content, resources });
    visitResources(resources, 0);
    const marks = resolved(pdf, page.dict.get('Annots'));
    if (marks instanceof PdfArray)
      for (const mark of marks.toArray()) appearance(dictOf(pdf, mark)?.get('AP'), 0);
  }
  return scopes;
}

/** Every font dictionary any reachable resources name, by the `/Font` dictionary naming it. */
function fontListsOf(pdf: PDF): Map<PdfDict, PdfDict[]> {
  const lists = new Map<PdfDict, PdfDict[]>();
  const seen = new Set<string>();
  const stack: { value: PdfObject; depth: number }[] = [{ value: pdf.getCatalog(), depth: 0 }];
  while (stack.length > 0) {
    const { value, depth } = stack.pop()!;
    if (depth >= PDF_MAX_TREE_DEPTH) continue;
    if (value instanceof PdfRef) {
      const key = `${value.objectNumber} ${value.generation}`;
      const body = seen.has(key) ? null : pdf.getObject(value);
      seen.add(key);
      if (body) stack.push({ value: body, depth: 0 });
    } else if (value instanceof PdfArray)
      for (const each of value.toArray()) stack.push({ value: each, depth: depth + 1 });
    else if (value instanceof PdfDict)
      for (const [key, each] of value) {
        const fonts = key.value === 'Font' ? dictOf(pdf, each) : null;
        if (fonts && !lists.has(fonts))
          lists.set(
            fonts,
            [...fonts].flatMap(([, font]) => dictOf(pdf, font) ?? []),
          );
        stack.push({ value: each, depth: depth + 1 });
      }
  }
  return lists;
}

/** A six-letter subset tag from a face's bytes, as a subset font's name begins (ISO 32000-1, 9.6.4). */
function tagOf(bytes: Uint8Array): string {
  let hash = 0x811c9dc5;
  for (const byte of bytes) hash = Math.imul(hash ^ byte, 0x01000193) >>> 0;
  let tag = '';
  for (let n = 0; n < 6; n += 1, hash = Math.floor(hash / 26))
    tag += String.fromCharCode(65 + (hash % 26));
  return tag;
}

/** The glyphs a font's codes name: two bytes a code, through its CID to glyph map where it has one of its own. */
function glyphsOf(
  pdf: PDF,
  candidate: Candidate,
  shown: readonly Uint8Array[],
): Set<number> | null {
  const map = resolved(pdf, candidate.descendant.get('CIDToGIDMap'));
  const table = map instanceof PdfStream ? map.getDecodedData() : null;
  if (map !== undefined && !(map instanceof PdfName && map.value === 'Identity') && !table)
    return null;
  const glyphs = new Set<number>();
  for (const bytes of shown)
    for (let at = 0; at + 1 < bytes.length; at += 2) {
      const cid = bytes[at]! * 256 + bytes[at + 1]!;
      glyphs.add(table ? (table[cid * 2] ?? 0) * 256 + (table[cid * 2 + 1] ?? 0) : cid);
    }
  return glyphs;
}

/** Cuts each font embedded whole that may be cut to the glyphs the file shows in it; how many it cut. */
export function subsetFonts(pdf: PDF): number {
  const acroForm = dictOf(pdf, pdf.getCatalog().get('AcroForm'));
  const typed = new Set(
    [...(dictOf(pdf, dictOf(pdf, acroForm?.get('DR'))?.get('Font')) ?? [])].flatMap(
      ([, font]) => dictOf(pdf, font) ?? [],
    ),
  );
  const scopes = scopesOf(pdf);
  const read = new Set(
    scopes.flatMap(({ resources }) => dictOf(pdf, resources?.get('Font')) ?? []),
  );
  // A font named by a list no content read uses may set text this cannot see.
  const unread = new Set(
    [...fontListsOf(pdf)].filter(([list]) => !read.has(list)).flatMap(([, fonts]) => fonts),
  );
  const shownBy = new Map<PdfDict, Uint8Array[]>();
  for (const { content, resources } of scopes) {
    const fonts = dictOf(pdf, resources?.get('Font'));
    for (const [name, strings] of shownStrings(content)) {
      const font = dictOf(pdf, fonts?.get(name));
      if (!font) continue;
      const list = shownBy.get(font);
      if (list) list.push(...strings);
      else shownBy.set(font, [...strings]);
    }
  }
  // Each face with every font that draws from it: one that may not be cut keeps the face whole.
  const every = new Set([...fontListsOf(pdf).values()].flat());
  const byFace = new Map<PdfStream, { candidates: Candidate[]; whole: boolean }>();
  for (const font of every) {
    const candidate = candidateOf(pdf, font);
    const face = candidate?.face ?? faceOf(pdf, font);
    if (!face) continue;
    const entry = byFace.get(face) ?? { candidates: [], whole: false };
    if (!candidate || typed.has(font) || unread.has(font)) entry.whole = true;
    else entry.candidates.push(candidate);
    byFace.set(face, entry);
  }
  let cut = 0;
  for (const [face, { candidates, whole }] of byFace) {
    if (whole || candidates.length === 0) continue;
    const glyphs = new Set<number>();
    for (const candidate of candidates) {
      const own = glyphsOf(pdf, candidate, shownBy.get(candidate.font) ?? []);
      if (!own) glyphs.add(-1);
      else for (const glyph of own) glyphs.add(glyph);
    }
    if (glyphs.has(-1)) continue;
    try {
      const before = face.getDecodedData();
      const subset = subsetFace(Sfnt.tables(before), glyphs);
      if (subset.length >= before.length) continue;
      face.setData(subset);
      face.set('Length1', PdfNumber.of(subset.length));
      const tag = tagOf(subset);
      for (const { font, descendant, descriptor } of candidates) {
        const name = PdfName.of(`${tag}+${descendant.getName('BaseFont')?.value ?? 'Font'}`);
        font.set('BaseFont', name);
        descendant.set('BaseFont', name);
        descriptor.set('FontName', name);
      }
      cut += 1;
    } catch {
      // A face that cannot be read as TrueType is left whole.
    }
  }
  return cut;
}

/** The standard 14 fonts every reader has (ISO 32000-1, 9.6.2.2). */
const STANDARD_14 = new Set([
  'Times-Roman',
  'Times-Bold',
  'Times-Italic',
  'Times-BoldItalic',
  'Helvetica',
  'Helvetica-Bold',
  'Helvetica-Oblique',
  'Helvetica-BoldOblique',
  'Courier',
  'Courier-Bold',
  'Courier-Oblique',
  'Courier-BoldOblique',
  'Symbol',
  'ZapfDingbats',
]);
const FACE_KEYS = ['FontFile', 'FontFile2', 'FontFile3'];

/**
 * Stops embedding each simple font named as one of the standard 14, its subset tag aside: its name loses the tag, its
 * widths and encoding stay, its face goes; how many it stopped embedding.
 */
export function unembedStandardFonts(pdf: PDF): number {
  let done = 0;
  for (const font of new Set([...fontListsOf(pdf).values()].flat())) {
    const kind = font.getName('Subtype')?.value;
    if (kind !== 'Type1' && kind !== 'TrueType' && kind !== 'MMType1') continue;
    const name = (font.getName('BaseFont')?.value ?? '').replace(/^[A-Z]{6}\+/, '');
    const descriptor = dictOf(pdf, font.get('FontDescriptor'));
    if (!STANDARD_14.has(name) || !descriptor || !FACE_KEYS.some((key) => descriptor.has(key)))
      continue;
    for (const key of FACE_KEYS) descriptor.delete(key);
    font.set('BaseFont', PdfName.of(name));
    descriptor.set('FontName', PdfName.of(name));
    done += 1;
  }
  return done;
}
