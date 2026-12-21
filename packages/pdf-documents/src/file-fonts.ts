// Properties > Fonts (docs/specs/035-pdf-documents/document-tools.md "Fonts"): every font the pages use, each once,
// by name with the subset's tag taken off, its type, whether it is embedded, and its encoding. Pure: the engine walks
// the file, this names what it finds.

/** A font's type, as the Fonts tab names it. */
export type FontKind = 'type1' | 'truetype' | 'opentype' | 'type3' | 'cid-type0' | 'cid-truetype';

/** Whether a font is embedded, and whole or as a subset. */
export type FontEmbedding = 'embedded' | 'subset' | 'not-embedded';

export type FileFont = {
  readonly name: string;
  readonly kind: FontKind;
  readonly embedding: FontEmbedding;
  /** Its encoding's name; "Custom" where the file gives its own; "Built-in" where it gives none. */
  readonly encoding: string;
};

export type PdfFontsRead = {
  readonly fonts: readonly FileFont[];
  /** Whether the pages use more fonts than are listed (`PDF_FONTS_MAX`). */
  readonly cut: boolean;
};

/** What the walk reads of a font's dictionary, its descendant's where it has one. */
export type FontDescribed = {
  readonly base: string;
  /** Its `/Subtype`. */
  readonly subtype: string;
  /** A composite font's descendant's `/Subtype`; null for a simple font. */
  readonly descendant: string | null;
  /** Which font file its descriptor holds: `FontFile`, `FontFile2`, `FontFile3`; null for none. */
  readonly file: 'FontFile' | 'FontFile2' | 'FontFile3' | null;
  /** A `FontFile3`'s own subtype: `OpenType` marks an OpenType font. */
  readonly fileSubtype: string | null;
  /** Its `/Encoding`: by name, `custom` for a dictionary or stream, null for none. */
  readonly encoding: { readonly name: string } | 'custom' | null;
};

/** A subset's tag: six capital letters and a plus, before the font's own name. */
const SUBSET = /^[A-Z]{6}\+/;

export const FileFonts = {
  /** The font's name, its subset's tag taken off; "Unnamed" where it has none. */
  nameOf: (base: string): string => base.replace(SUBSET, '') || 'Unnamed',

  /** A font as listed. */
  of: (font: FontDescribed): FileFont => {
    const kind: FontKind =
      font.subtype === 'Type3'
        ? 'type3'
        : font.subtype === 'Type0'
          ? font.descendant === 'CIDFontType2'
            ? 'cid-truetype'
            : 'cid-type0'
          : font.fileSubtype === 'OpenType'
            ? 'opentype'
            : font.subtype === 'TrueType'
              ? 'truetype'
              : 'type1';
    const embedded = kind === 'type3' || font.file !== null;
    return {
      name: FileFonts.nameOf(font.base),
      kind,
      embedding: !embedded ? 'not-embedded' : SUBSET.test(font.base) ? 'subset' : 'embedded',
      encoding:
        font.encoding === 'custom'
          ? 'Custom'
          : font.encoding === null
            ? 'Built-in'
            : font.encoding.name,
    };
  },

  /** Each font once, by name, type, embedding and encoding together; sorted by name. */
  listed: (fonts: readonly FileFont[]): FileFont[] => {
    const seen = new Map<string, FileFont>();
    for (const font of fonts)
      seen.set(`${font.name}|${font.kind}|${font.embedding}|${font.encoding}`, font);
    return [...seen.values()].sort(
      (a, b) => a.name.localeCompare(b.name, 'en') || a.kind.localeCompare(b.kind),
    );
  },
} as const;
