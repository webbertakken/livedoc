// Generates mark-face-data.ts and mark-font-data.ts (docs/specs/035-pdf-documents/marks.md "Laying out"): each mark
// face's and each chosen font's face's advance for each
// character it has within its subset's range, read from the very WOFF2 files LiveDoc serves, so the surface and the
// bake measure a mark's words alike with no font loaded. `read` answers a file within the Fontsource packages. And
// mark-face-urls.ts ("Loading"): each face's file as an asset of the app that bundles the engine.
import {
  MARK_FACE_FAMILIES,
  markFaceFile,
  markFaceId,
  type MarkFaceFamily,
} from '../mark-face-families';
import { fontsourceFaces } from '../fontsource-css';
import { MARK_FONT_FAMILIES } from '../mark-fonts';
import {
  BOX_FACE_SUBSETS,
  boxFaceFiles,
  type BoxFaceRanges,
  type BoxFaceSubset,
} from '../box-faces';
import { BOX_FACE_RANGES } from '../box-face-ranges';
import { DocumentFonts } from '@livedoc/document';
import { Sfnt } from './sfnt';
import { woff2Tables } from './woff2';

type Read = (file: string) => Promise<Uint8Array<ArrayBuffer>>;

/** The faces a package's stylesheet of one style declares (`400`, `700-italic`), each with its range. */
export const facesDeclared = async (read: Read, pkg: string, style: string | number) =>
  fontsourceFaces(new TextDecoder().decode(await read(`${pkg}/${style}.css`)));

/** A CSS unicode-range's code points, as inclusive pairs. */
export const rangesOf = (range: string): (readonly [number, number])[] =>
  range.split(',').map((part) => {
    const [first, last] = part.trim().replace(/^U\+/i, '').split('-');
    return [parseInt(first!, 16), parseInt(last ?? first!, 16)] as const;
  });

/** The last code point of Latin's own block, Basic Latin and Latin-1. */
const LATIN_BLOCK_END = 0xff;
/** The spaces of that block: the carriage return, the space and the no-break space. */
const BLOCK_SPACES: readonly number[] = [0x0d, 0x20, 0xa0];

const hex = (code: number) => code.toString(16).toUpperCase();

/**
 * A face's range as LiveDoc takes it (marks.md "Words in every script"). A package repeats Latin's block in its other
 * subsets' faces, and only `latin` answers for it, so a space or a digit after another script's letter stays Latin's.
 * Emoji keep the block but its spaces: a keycap is a digit and the marks round it, in one face.
 */
export function faceRange(subset: string, declared: string): string {
  if (subset === 'latin') return declared;
  const kept = rangesOf(declared).flatMap(([first, last]) => {
    if (first > LATIN_BLOCK_END) return [[first, last] as const];
    if (subset !== 'emoji')
      return last > LATIN_BLOCK_END ? [[LATIN_BLOCK_END + 1, last] as const] : [];
    const codes = Array.from({ length: last - first + 1 }, (_, n) => first + n);
    return codes
      .filter((code) => !BLOCK_SPACES.includes(code))
      .map((code) => [code, code] as const);
  });
  return kept
    .map(([first, last]) => (first === last ? `U+${hex(first)}` : `U+${hex(first)}-${hex(last)}`))
    .join(', ');
}

/** Code points and their advances as runs: each a first code point, then the advance of it and each that follows. */
function runsOf(advances: ReadonlyMap<number, number>): number[][] {
  const runs: number[][] = [];
  let last = -2;
  for (const code of [...advances.keys()].sort((a, b) => a - b)) {
    if (code !== last + 1) runs.push([code]);
    runs.at(-1)!.push(advances.get(code)!);
    last = code;
  }
  return runs;
}

async function faceOf(read: Read, pkg: string, subset: string, weight: number, range: string) {
  const tables = await woff2Tables(await read(markFaceFile(pkg, subset, weight)));
  const { unitsPerEm } = Sfnt.metrics(tables);
  const glyphAdvances = Sfnt.advances(tables);
  const per = (units: number) => Math.round((units * 1000) / unitsPerEm);
  const within = rangesOf(range);
  const advances = new Map<number, number>();
  for (const [code, glyph] of Sfnt.characters(tables))
    if (within.some(([first, last]) => code >= first && code <= last))
      advances.set(code, per(glyphAdvances[glyph]!));
  return {
    id: markFaceId(pkg, subset, weight),
    file: markFaceFile(pkg, subset, weight),
    weight,
    missing: per(glyphAdvances[0]!),
    runs: runsOf(advances),
  };
}

/** Each face of the families, read from their files: each family's weights, each weight's subsets. */
async function facesOf(read: Read, families: readonly MarkFaceFamily[]) {
  const faces = [];
  for (const { package: pkg, subsets, weights, family } of families) {
    for (const weight of weights) {
      const declared = await facesDeclared(read, pkg, weight);
      for (const subset of subsets) {
        const whole = declared.get(`${pkg}-${subset}-${weight}-normal`);
        if (!whole) throw new Error(`no face of ${pkg} for the subset ${subset} at ${weight}`);
        const range = faceRange(subset, whole);
        faces.push({ family, subset, ...(await faceOf(read, pkg, subset, weight, range)), range });
      }
    }
  }
  return faces.map(
    (face) =>
      `  {\n    id: '${face.id}',\n    file: '${face.file}',\n    family: '${face.family}',\n    subset: '${face.subset}',\n` +
      `    weight: ${face.weight},\n    range: '${face.range}',\n    missing: ${face.missing},\n` +
      `    runs: ${JSON.stringify(face.runs)},\n  },`,
  );
}

/** The source of mark-face-data.ts. */
export async function markFaceDataSource(read: Read): Promise<string> {
  return [
    '// Generated by `pnpm --filter @livedoc/pdf-documents faces:generate` (engine/mark-face-table.ts); do not edit.',
    '// Each mark face (docs/specs/035-pdf-documents/marks.md "Laying out"): its range, its missing glyph\'s advance,',
    '// and the advance of each character it has, in thousandths of the size, as runs: a first code point, then the',
    '// advance of it and of each that follows. Pure data, read from the Fontsource files LiveDoc serves (SIL OFL 1.1).',
    '',
    'export type MarkFaceData = {',
    '  readonly id: string;',
    '  /** Its file within the Fontsource packages. */',
    '  readonly file: string;',
    '  readonly family: string;',
    '  readonly subset: string;',
    '  readonly weight: 400 | 700;',
    '  readonly range: string;',
    '  readonly missing: number;',
    '  readonly runs: readonly (readonly number[])[];',
    '};',
    '',
    'export const MARK_FACE_DATA: readonly MarkFaceData[] = [',
    ...(await facesOf(read, MARK_FACE_FAMILIES)),
    '];',
    '',
  ].join('\n');
}

/** The source of mark-font-data.ts: the chosen fonts' faces, as mark-face-data.ts holds the mark faces. */
export async function markFontDataSource(read: Read): Promise<string> {
  return [
    '// Generated by `pnpm --filter @livedoc/pdf-documents faces:generate` (engine/mark-face-table.ts); do not edit.',
    '// Each face of a font a Text or a Callout may be set in (docs/specs/035-pdf-documents/marks.md "Laying out"), as',
    '// mark-face-data.ts holds the mark faces. Pure data, read from the Fontsource files LiveDoc serves (SIL OFL 1.1).',
    '',
    "import type { MarkFaceData } from './mark-face-data';",
    '',
    'export const MARK_FONT_DATA: readonly MarkFaceData[] = [',
    ...(await facesOf(read, MARK_FONT_FAMILIES)),
    '];',
    '',
  ].join('\n');
}

/**
 * Every mark face's file, then every chosen font's, in the tables' order (each family's weights, each weight's
 * subsets), then every text box face's (editing-text.md "Missing glyphs") not already among them.
 */
export const markFaceFilesOf = (boxRanges: BoxFaceRanges = BOX_FACE_RANGES): string[] => [
  ...new Set([
    ...[...MARK_FACE_FAMILIES, ...MARK_FONT_FAMILIES].flatMap(
      ({ package: pkg, subsets, weights }) =>
        weights.flatMap((weight) => subsets.map((subset) => markFaceFile(pkg, subset, weight))),
    ),
    ...boxFaceFiles(boxRanges),
  ]),
];

/**
 * Each served document font's Latin and Latin Extended ranges, those its package has (editing-text.md "Missing
 * glyphs"), from its package's own stylesheet, so the engine fetches a face only for a character its subset covers.
 */
export async function boxFaceRangesOf(read: Read): Promise<BoxFaceRanges> {
  const out: Record<string, Partial<Record<BoxFaceSubset, string>>> = {};
  for (const { served } of DocumentFonts.served()) {
    const declared = await facesDeclared(read, served.id, 400);
    out[served.id] = Object.fromEntries(
      BOX_FACE_SUBSETS.flatMap((subset) => {
        const range = declared.get(`${served.id}-${subset}-400-normal`);
        return range ? [[subset, range]] : [];
      }),
    );
  }
  return out;
}

/** The source of box-face-ranges.ts. */
export function boxFaceRangesSource(ranges: BoxFaceRanges): string {
  return [
    '// Generated by `pnpm --filter @livedoc/pdf-documents faces:generate` (engine/mark-face-table.ts); do not edit.',
    "// Each served document font's Latin and Latin Extended ranges, those its package has",
    '// (docs/specs/035-pdf-documents/editing-text.md "Missing glyphs"): which characters each face of a text box may',
    '// hold, from the Fontsource packages.',
    '',
    "import type { BoxFaceRanges } from './box-faces';",
    '',
    'export const BOX_FACE_RANGES: BoxFaceRanges = {',
    ...Object.entries(ranges).map(
      ([id, subsets]) => `  ${JSON.stringify(id)}: ${JSON.stringify(subsets)},`,
    ),
    '};',
    '',
  ].join('\n');
}

/**
 * The source of mark-face-hashes.ts (signing.md "The signed file is checked by the room"): each face file's SHA-256,
 * the key it is stored under as a document's blob, so the room takes a face only where LiveDoc ships it.
 */
export async function markFaceHashesSource(files: readonly string[], read: Read): Promise<string> {
  const lines: string[] = [];
  for (const file of [...files].sort()) {
    const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', await read(file)));
    lines.push(
      `  '${file}': '${Array.from(digest, (b) => b.toString(16).padStart(2, '0')).join('')}',`,
    );
  }
  return [
    '// Generated by `pnpm --filter @livedoc/pdf-documents faces:generate` (engine/mark-face-table.ts); do not edit.',
    "// Each mark face's file, a region's slices too, by the SHA-256 of its bytes: the blob key a signer's browser stores",
    '// it under, and the only faces the room bakes with (docs/specs/035-pdf-documents/signing.md "The signed file is',
    '// checked by the room").',
    '',
    'export const MARK_FACE_HASHES: Readonly<Record<string, string>> = {',
    ...lines,
    '};',
    '',
  ].join('\n');
}

/** The source of mark-face-urls.ts, from the table's files. */
export function markFaceUrlsSource(files: readonly string[]): string {
  return [
    '// Generated by `pnpm --filter @livedoc/pdf-documents faces:generate` (engine/mark-face-table.ts); do not edit.',
    '// Each mark face\'s file (docs/specs/035-pdf-documents/marks.md "Loading") as a hashed asset of the app that',
    "// bundles the engine, fetched from LiveDoc's own origin only when a bake's marks need it.",
    '',
    'export const MARK_FACE_URLS: Readonly<Record<string, () => URL>> = {',
    ...files.map((file) => `  '${file}': () => new URL('@fontsource/${file}', import.meta.url),`),
    '};',
    '',
  ].join('\n');
}
