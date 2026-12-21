// The words a mark sets on its page (docs/specs/035-pdf-documents/marks.md "Making a mark": The words wrap; "Stamps":
// LiveDoc's style; "Words in every script"): a Text's and a Callout's as TypedLayout places them, a stamp's as
// StampLayout does, each line with its size and face, the box they are set in, and the faces the mark is set in. One
// answer, so the surface's overlay, the canvas pictures and the appearance a bake writes set every mark's words alike.
import { Mark, type Box, type RedactionMark, type StampMark } from './mark';
import type { MarkFaceRegion } from './mark-face-families';
import type { MarkFaceSet } from './mark-faces';
import { RedactionOverlayLayout } from './redaction-overlay';
import { StampLayout, type StampLine } from './stamp-layout';
import { TypedLayout } from './typed-layout';

/** A line of a mark's words on the page: where its baseline starts, its size and whether it is bold. */
export type WordLine = StampLine;

export type MarkWords = {
  readonly lines: readonly WordLine[];
  readonly box: Box;
  /** Helvetica, or the mark faces, for every line of the mark alike. */
  readonly faces: MarkFaceSet;
  /** The region its Chinese, Japanese or Korean is set in, for every line alike. */
  readonly region: MarkFaceRegion;
  /** A Text's or a Callout's chosen font, set before the mark faces. */
  readonly font?: string;
};

export const MarkWords = {
  /** A mark's words placed on its page; null for a kind that sets none. */
  of: (mark: Mark): MarkWords | null => {
    if (mark.kind === 'stamp')
      return {
        lines: StampLayout.place(mark),
        box: mark.rect,
        faces: StampLayout.faces(mark),
        region: StampLayout.region(mark),
      };
    if (!Mark.isTyped(mark)) return null;
    return {
      lines: TypedLayout.place(mark).map((line) => ({ ...line, size: mark.size, bold: false })),
      box: mark.rect,
      faces: TypedLayout.faces(mark.words, mark.font),
      region: TypedLayout.region(mark.words),
      ...(mark.font ? { font: mark.font } : {}),
    };
  },

  /**
   * A redaction's overlay words as they are set once it is applied (redaction-and-protection.md "A redaction mark":
   * Look when applied): in each box it covers, as RedactionOverlayLayout places them; null where it has none.
   */
  applied: (mark: Pick<RedactionMark, 'quads' | 'overlay'>): MarkWords | null => {
    const { overlay } = mark;
    if (!overlay) return null;
    const rtl = TypedLayout.direction(overlay.words) === 'rtl';
    const lines = mark.quads.flatMap((quad) =>
      RedactionOverlayLayout.place(Mark.quadBounds(quad), overlay).map((line) => ({
        ...line,
        rtl,
        size: overlay.size,
        bold: false,
      })),
    );
    const bounds = mark.quads.map(Mark.quadBounds);
    return {
      lines,
      box: [
        Math.min(...bounds.map((box) => box[0])),
        Math.min(...bounds.map((box) => box[1])),
        Math.max(...bounds.map((box) => box[2])),
        Math.max(...bounds.map((box) => box[3])),
      ],
      faces: TypedLayout.faces(overlay.words, overlay.font),
      region: TypedLayout.region(overlay.words),
      ...(overlay.font ? { font: overlay.font } : {}),
    };
  },

  /**
   * A custom stamp's lines under its picture, where it shows who and when (custom-stamps.md "Placing one"); null for
   * any other stamp, or one with only its name.
   */
  pictured: (mark: StampMark): MarkWords | null => {
    if (!mark.picture || mark.lines.length < 2) return null;
    return {
      lines: StampLayout.pictured({ ...mark, picture: mark.picture }).lines,
      box: mark.rect,
      faces: StampLayout.picturedFaces(mark),
      region: StampLayout.picturedRegion(mark),
    };
  },
} as const;
