// Properties > Size (docs/specs/035-pdf-documents/document-tools.md "Size"): what takes the stored file's bytes, a part
// at a time, Other what is left of the file. Pure: the engine counts, this orders and shares what it counted.

/** A part of the file, in the order its walk claims objects (Other is what is left). */
export type SizePart =
  'pictures' | 'fonts' | 'embedded' | 'content' | 'marks' | 'fields' | 'structure' | 'other';

/** The order the walk claims objects in: each object counted in the first part to reach it. */
export const SIZE_PARTS_CLAIMED: readonly Exclude<SizePart, 'other'>[] = [
  'pictures',
  'fonts',
  'embedded',
  'content',
  'marks',
  'fields',
  'structure',
];

export type PdfSizeRead = {
  /** The stored file's bytes. */
  readonly bytes: number;
  /** Each part's bytes, as counted; Other is the file's bytes not counted in another part. */
  readonly parts: ReadonlyMap<SizePart, number>;
};

export const FileSize = {
  /** The parts counted, with Other as what is left of the file (never below none). */
  of: (bytes: number, counted: ReadonlyMap<Exclude<SizePart, 'other'>, number>): PdfSizeRead => {
    const parts = new Map<SizePart, number>(counted);
    const sum = [...counted.values()].reduce((total, each) => total + each, 0);
    parts.set('other', Math.max(0, bytes - sum));
    return { bytes, parts };
  },

  /** The parts shown: those of any bytes, largest first, each with its whole-number share of the file. */
  shown: (
    read: PdfSizeRead,
  ): { readonly part: SizePart; readonly bytes: number; readonly share: number }[] => {
    const whole = Math.max(
      read.bytes,
      [...read.parts.values()].reduce((total, each) => total + each, 0),
      1,
    );
    return [...read.parts]
      .filter(([, bytes]) => bytes > 0)
      .sort(([, a], [, b]) => b - a)
      .map(([part, bytes]) => ({ part, bytes, share: Math.round((bytes / whole) * 100) }));
  },
} as const;
