// What applying redactions answers (docs/specs/035-pdf-documents/redaction-and-protection.md "Applying"): the file
// rewritten with every redaction applied and how many, on how many pages, and how many removed more than was marked;
// or why it was not, nothing stored. `text-left` is the test of a redaction failing: text still under a mark;
// `drawing-lost` is a page that would no longer draw what stands beside its marks.

/** Why applying wrote no file. */
export const REDACTION_REFUSALS = [
  'none',
  'unreadable',
  'unwritten',
  'text-left',
  'content-left',
  'too-much',
  'drawing-lost',
] as const;
export type RedactionRefusal = (typeof REDACTION_REFUSALS)[number];

export type RedactionsApplied =
  | {
      readonly ok: true;
      readonly bytes: Uint8Array<ArrayBuffer>;
      /** Redactions applied. */
      readonly applied: number;
      /** Pages they were on. */
      readonly pages: number;
      /** Redactions on a page that lost text outside every mark: they removed more than was marked. */
      readonly widened: number;
      /** Names that repeated what was taken, a bookmark's or a layer's, that say it no longer. */
      readonly names: number;
      /** The marks that left the file, each redaction and what lay under it, as the reader names them. */
      readonly markIds: readonly string[];
    }
  | {
      readonly ok: false;
      readonly why: RedactionRefusal;
      /** Characters still under a mark, for `text-left`. */
      readonly textLeft?: number;
    };
