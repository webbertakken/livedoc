// What is read of a stream drawn under redactions, as the reading of one (stream-reading.ts) and of a file's
// (under-redactions.ts) hand it to each other.
import { PdfNumber, type PdfDict, type PdfStream } from '@libpdf/core';
import type { PageMatrix } from '../engine-contract';
import type { Box } from '../mark';

/** What was found drawing under a redaction. */
export type UnderKind =
  'shape' | 'clip' | 'shading' | 'pattern' | 'mask' | 'picture' | 'glyph' | 'unread';

/** A stream whose content is laid on a page of its own, for the reader to redact as it does any page. */
export type Aside = {
  /** What waits for it: the copy drawn in its place; null where it is only read. */
  readonly stream: PdfStream | null;
  readonly content: Uint8Array;
  readonly resources: PdfDict;
  /** Where its content lies on the page. */
  readonly matrix: PageMatrix;
  readonly boxes: readonly Box[];
  /** Its number in the structure tree; null where it has none. */
  readonly tags: number | null;
};

/** Whether a picture shows nothing under the boxes any more. */
export type PictureBlank = (
  picture: PdfStream,
  matrix: PageMatrix,
  boxes: readonly Box[],
) => boolean;

/** What reading one stream found. */
export type Read = {
  /** The content and resources, cut; as they were where nothing lay under a box. */
  readonly content: Uint8Array;
  readonly resources: PdfDict;
  readonly changed: boolean;
  /** Whether it holds text, or a picture under a box: the reader's to remove. */
  readonly forReader: boolean;
  /** Whether any of its text may reach under a box. */
  readonly textUnder: boolean;
};

/** Where a stream is drawn from: the boxes over it, the resources a form without its own takes, and what it is in. */
export type Within = {
  readonly boxes: readonly Box[];
  readonly lent: PdfDict;
  readonly streams: ReadonlySet<PdfStream>;
  /** Its number in the structure tree; null where it has none. */
  readonly tags: number | null;
  /** What the page shows of itself. */
  readonly page: Box;
  /** In a pattern or a mask, whose text the reader does not find on the page. */
  readonly unseen: boolean;
};

/** More was to be drawn again than one apply takes on. */
export class TooMuchUnder extends Error {}

/** What is painted: its bounds within its clip, and the upright boxes known to be painted whole and seen on the page. */
export type Region = { readonly box: Box | null; readonly whole: readonly Box[] };

/** The number a page or a form has in the structure tree; null where it has none. */
export const tagsOf = (drawn: PdfDict): number | null => {
  const number = drawn.get('StructParents');
  return number instanceof PdfNumber ? number.value : null;
};

const TILING = 1;
export const isTiling = (pattern: PdfDict): boolean => {
  const type = pattern.get('PatternType');
  return type instanceof PdfNumber && type.value === TILING;
};
