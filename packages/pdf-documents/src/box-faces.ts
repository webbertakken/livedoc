// The faces a text box's character is set in when the file's own font has no glyph for it (docs/specs/035-pdf-documents/
// editing-text.md "Missing glyphs"): the file's font known by its name, then the same family from the document fonts,
// its stand-in, the default family, and the mark faces, each at the face nearest the fragment's weight and slant. Pure:
// what a face holds is read by the engine from its file; this says only which files to look in, in order.
import {
  DOCUMENT_DEFAULT_FONT,
  DOCUMENT_FONTS,
  DocumentFonts,
  type DocumentFont,
  type DocumentFontStyle,
} from '@livedoc/document';
import { BOX_FACE_RANGES } from './box-face-ranges';
import type { TextFace } from './text-look';
import { MARK_FACE_DATA } from './mark-face-data';

/** Which step of the chain answered a character, or `none` where no face holds it. */
export type GlyphAnswer = 'chosen' | 'family' | 'substitute' | 'default' | 'script' | 'none';

/** What a run and its box choose of the chain: a family every character is set in, and the box's default family. */
export type BoxFaceChoice = { readonly font?: string; readonly fallback?: string };

/** The subsets of the document fonts a box is set in, in the order a character is looked for. */
export const BOX_FACE_SUBSETS = ['latin', 'latin-ext'] as const;
export type BoxFaceSubset = (typeof BOX_FACE_SUBSETS)[number];

/** Each served family's subsets, those its package has, by its package id: their unicode ranges. */
export type BoxFaceRanges = Readonly<
  Record<string, Readonly<Partial<Record<BoxFaceSubset, string>>>>
>;

/** A face file to look in, and the code points its subset covers as inclusive pairs. */
export type BoxFaceFile = {
  readonly file: string;
  readonly within: readonly (readonly [number, number])[];
};

/** One step of the chain: the family LiveDoc names in the notice, and its files in order. */
export type BoxFaceStep = {
  readonly answer: Exclude<GlyphAnswer, 'none'>;
  readonly family: string;
  readonly files: readonly BoxFaceFile[];
};

/** A file's font as its name says it: the family, and whether it is bold or italic. */
export type FileFontName = {
  readonly family: string;
  readonly bold: boolean;
  readonly italic: boolean;
};

/** A face's weight and slant: bold or regular, italic or upright. */
export type FaceStyle = Pick<FileFontName, 'bold' | 'italic'>;

/** A family of a page's own fonts as the faces it holds; none known where it is not read. */
export type HeldFamily = { readonly family: string; readonly faces?: readonly FaceStyle[] };

/** Where a family's face of a weight and slant is: the page's own fonts, the document fonts, or nowhere. */
export type FaceHeld = 'page' | 'served' | null;

/** A CSS unicode-range's code points, as inclusive pairs. */
export const rangePairs = (range: string): (readonly [number, number])[] =>
  range.split(',').map((part) => {
    const [first, last] = part.trim().replace(/^U\+/i, '').split('-');
    return [parseInt(first!, 16), parseInt(last ?? first!, 16)] as const;
  });

/** A face's file within the Fontsource packages. */
export const boxFaceFile = (pkg: string, subset: string, style: DocumentFontStyle): string =>
  `${pkg}/files/${pkg}-${subset}-${style}.woff2`;

/** Every document font face a box may be set in: each served family's styles, each style's subsets it has. */
export const boxFaceFiles = (ranges: BoxFaceRanges = BOX_FACE_RANGES): string[] =>
  DocumentFonts.served().flatMap(({ served }) =>
    served.styles.flatMap((style) =>
      BOX_FACE_SUBSETS.filter((subset) => ranges[served.id]?.[subset]).map((subset) =>
        boxFaceFile(served.id, subset, style),
      ),
    ),
  );

// A subset tag (`ABCDEF+`), and the endings PostScript names add to a family (`ArialMT`, `TimesNewRomanPSMT`).
const SUBSET_TAG = /^[A-Z]{6}\+/;
const POSTSCRIPT_ENDING = /(psmt|mt|ps)$/;
const BOLD_WORDS = /bold|black|heavy|semibold|demi/i;
const ITALIC_WORDS = /italic|oblique|slanted/i;
/** The standard fonts of PDF, by the family the catalogue knows each as. */
const STANDARD: Readonly<Record<string, string>> = {
  times: 'Times New Roman',
  courier: 'Courier New',
};

/** A name as the catalogue is matched: no spaces, hyphens, underscores or case. */
const squashed = (name: string): string => name.replace(/[\s_-]/g, '').toLowerCase();

const bySquashed = new Map(DOCUMENT_FONTS.map((font) => [squashed(font.name), font]));

/** The catalogue's row for a family as a file writes it, or undefined where it does not know it. */
function catalogued(family: string): DocumentFont | undefined {
  const name = squashed(family);
  const bare = name.replace(POSTSCRIPT_ENDING, '');
  const standard = STANDARD[name] ?? STANDARD[bare];
  return (
    bySquashed.get(name) ??
    bySquashed.get(bare) ??
    (standard ? DocumentFonts.find(standard) : undefined)
  );
}

export const FileFontNames = {
  /**
   * A base font's name read as a family, a weight and a slant: its subset tag dropped, its style after a comma or the
   * last hyphen (`Arial,Bold`, `Helvetica-BoldOblique`), its PostScript ending kept on the family for the match.
   */
  read: (base: string): FileFontName => {
    const name = base.trim().replace(SUBSET_TAG, '');
    const comma = name.indexOf(',');
    const hyphen = name.lastIndexOf('-');
    const cut = comma > 0 ? comma : hyphen > 0 ? hyphen : -1;
    const family = cut > 0 ? name.slice(0, cut) : name;
    const style = cut > 0 ? name.slice(cut + 1) : '';
    return { family, bold: BOLD_WORDS.test(style), italic: ITALIC_WORDS.test(style) };
  },
} as const;

/** The style of a served family nearest the weight and slant asked: bold italic, bold, italic, then regular. */
export function nearestStyle(
  styles: readonly DocumentFontStyle[],
  bold: boolean,
  italic: boolean,
): DocumentFontStyle {
  const weight = bold ? 700 : 400;
  const wanted: DocumentFontStyle[] = [
    `${weight}-${italic ? 'italic' : 'normal'}`,
    `${weight}-normal`,
    `400-${italic ? 'italic' : 'normal'}`,
    '400-normal',
  ];
  return wanted.find((style) => styles.includes(style)) ?? styles[0]!;
}

/** A served family's files at the style nearest the one asked, Latin first. */
function familyFiles(font: DocumentFont, bold: boolean, italic: boolean): BoxFaceFile[] {
  const served = font.served!;
  const style = nearestStyle(served.styles, bold, italic);
  return BOX_FACE_SUBSETS.flatMap((subset) => {
    const range = BOX_FACE_RANGES[served.id]?.[subset];
    return range
      ? [{ file: boxFaceFile(served.id, subset, style), within: rangePairs(range) }]
      : [];
  });
}

/** The mark faces' files in their order, their bold where the fragment is bold and the face has one. */
function scriptFiles(bold: boolean): BoxFaceFile[] {
  const files: BoxFaceFile[] = [];
  const seen = new Set<string>();
  for (const face of MARK_FACE_DATA) {
    const key = `${face.family}:${face.subset}`;
    if (seen.has(key)) continue;
    const bolder = bold
      ? MARK_FACE_DATA.find(
          (each) =>
            each.family === face.family && each.subset === face.subset && each.weight === 700,
        )
      : undefined;
    const chosen = bolder ?? (face.weight === 400 ? face : undefined);
    if (!chosen) continue;
    seen.add(key);
    files.push({ file: chosen.file, within: rangePairs(chosen.range) });
  }
  return files;
}

const scriptChains = new Map<boolean, BoxFaceStep>();

/** A served family by name as a file or the menu writes it, or its stand-in where it is not served. */
const servedAs = (name: string): DocumentFont | undefined => {
  const font = catalogued(name);
  return font?.served ? font : DocumentFonts.find(font?.standIn ?? '');
};

/** The served family a copy takes for a font the catalogue does not know, by the kind of face it is. */
const BY_FACE: Readonly<Record<TextFace, string>> = {
  serif: 'Tinos',
  mono: 'Cousine',
  sans: 'Arimo',
};

/** A document font style of a weight and slant. */
const styleOf = ({ bold, italic }: FaceStyle): DocumentFontStyle =>
  `${bold ? 700 : 400}-${italic ? 'italic' : 'normal'}`;

export const BoxFaces = {
  /**
   * Where `family`'s face of a weight and slant is held: the page where one of its fonts of that family (matched
   * without regard to case) is that face, else the document fonts where they serve the family or its stand-in in it.
   */
  held: (family: string, style: FaceStyle, pageFonts: readonly HeldFamily[]): FaceHeld => {
    const name = family.toLowerCase();
    const page = pageFonts.find((each) => each.family.toLowerCase() === name);
    if (page?.faces?.some((face) => face.bold === style.bold && face.italic === style.italic))
      return 'page';
    return servedAs(family)?.served?.styles.includes(styleOf(style)) ? 'served' : null;
  },
  /**
   * The served family nearest a file's font (editing-text.md "Boxes as objects": A box of the file's own): the family
   * itself where LiveDoc serves it, its stand-in, else the one for the kind of face it is.
   */
  nearest: (family: string, face: TextFace): string => servedAs(family)?.name ?? BY_FACE[face],
  /** Whether LiveDoc serves the family a file's font is of, itself and no stand-in. */
  serves: (family: string): boolean => catalogued(family)?.served !== undefined,
  /**
   * The steps a character the file's font lacks is looked for in: the same family where LiveDoc serves it, its
   * stand-in, the default family (the box's fallback where it has one), then the mark faces; a step that names the
   * family of one before it is left out. A run in a chosen family looks there first, for every character.
   */
  chain: (name: FileFontName, choice: BoxFaceChoice = {}): readonly BoxFaceStep[] => {
    const { bold, italic } = name;
    const font = catalogued(name.family);
    const steps: BoxFaceStep[] = [];
    const add = (answer: BoxFaceStep['answer'], served: DocumentFont | undefined) => {
      if (!served?.served || steps.some((step) => step.family === served.name)) return;
      steps.push({ answer, family: served.name, files: familyFiles(served, bold, italic) });
    };
    if (choice.font) add('chosen', servedAs(choice.font));
    else if (font?.served) add('family', font);
    else if (font?.standIn) add('substitute', DocumentFonts.find(font.standIn));
    add('default', servedAs(choice.fallback ?? DOCUMENT_DEFAULT_FONT));
    let script = scriptChains.get(bold);
    if (!script) {
      script = { answer: 'script', family: 'Noto Sans', files: scriptFiles(bold) };
      scriptChains.set(bold, script);
    }
    steps.push(script);
    return steps;
  },
} as const;
