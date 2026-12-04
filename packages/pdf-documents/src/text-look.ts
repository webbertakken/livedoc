// The look of a page's own text near a place (docs/specs/035-pdf-documents/fields.md "Placing a fill mark": Text): the
// size the file sets its nearest character at and the kind of face it is in, which a Text filled in there takes.

/** The kind of face a file's font is: fixed-pitch, serif, or neither. */
export type TextFace = 'mono' | 'serif' | 'sans';

export type TextLook = {
  /** The size the file sets the character at, in points. */
  readonly size: number;
  readonly face: TextFace;
};

/** The Font menu's family a fill mark's Text takes for each kind of face; Helvetica (none) for a sans face. */
const FONTS: Readonly<Record<TextFace, string | undefined>> = {
  mono: 'Roboto Mono',
  serif: 'Roboto Serif',
  sans: undefined,
};

// The PDF font descriptor's flags: FixedPitch is bit 1, Serif bit 2.
const FIXED_PITCH = 1;
const SERIF = 2;
const MONO_NAME = /courier|mono|consol|typewriter|fixed/i;
const SERIF_NAME = /times|serif|garamond|georgia|roman|cambria|book|minion|palatino/i;
const SANS_NAME = /sans/i;

export const TextLook = {
  /** The kind of face a font is, by its descriptor's flags and then its name. */
  faceOf: (name: string, flags: number): TextFace => {
    if (flags & FIXED_PITCH || MONO_NAME.test(name)) return 'mono';
    if (SANS_NAME.test(name)) return 'sans';
    if (flags & SERIF || SERIF_NAME.test(name)) return 'serif';
    return 'sans';
  },
  /** The Font menu's family for a look: absent for Helvetica. */
  font: (look: TextLook): string | undefined => FONTS[look.face],
} as const;
