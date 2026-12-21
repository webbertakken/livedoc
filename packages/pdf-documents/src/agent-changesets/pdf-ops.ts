// A PDF document changeset's operations (docs/specs/035-pdf-documents/agents.md "Changesets", "How a changeset is
// written"): what each line asks, the refusals by name, and the limits of one changeset.
import type { TextMarkKind } from '../mark';

/** (default) The most operations one changeset holds; a larger job is several. Safe range 50 to 2,000. */
export const PDF_CHANGESET_MAX_OPERATIONS = 500;
/** (default) The most characters of one changeset's text. Safe range 20,000 to 1,000,000. */
export const PDF_CHANGESET_MAX_CHARS = 200_000;

/** Text an operation finds, on one page where given. */
export type PdfTextTarget = { readonly text: string; readonly page: number | null };

export type PdfOp =
  | { readonly op: 'mark'; readonly kind: TextMarkKind; readonly target: PdfTextTarget }
  | {
      readonly op: 'note';
      readonly at:
        | { readonly kind: 'text'; readonly target: PdfTextTarget }
        | { readonly kind: 'place'; readonly page: number; readonly x: number; readonly y: number };
      readonly words: string;
    }
  | {
      readonly op: 'comment';
      readonly on:
        | { readonly kind: 'text'; readonly target: PdfTextTarget }
        | { readonly kind: 'ref'; readonly ref: string };
      readonly words: string;
    }
  | { readonly op: 'resolve' | 'reopen'; readonly ref: string }
  | { readonly op: 'remove'; readonly ref: string }
  | { readonly op: 'fill'; readonly field: string; readonly value: string };

export type PdfOpName =
  | 'highlight'
  | 'underline'
  | 'strikethrough'
  | 'note'
  | 'comment'
  | 'resolve'
  | 'reopen'
  | 'fill'
  | 'remove';

export type PdfOpLine = { readonly line: number; readonly operation: number; readonly op: PdfOp };

/** Why a changeset was refused (agents.md "Changesets": Named rejections), each writing nothing. */
export type PdfOpError =
  | 'invalid_operation'
  | 'text_not_found'
  | 'text_ambiguous'
  | 'page_not_found'
  | 'field_not_found'
  | 'field_value_invalid'
  | 'field_read_only'
  | 'ref_not_found'
  | 'level_too_low'
  | 'signature_is_a_persons'
  | 'pdf_too_many_marks'
  | 'pdf_certified'
  | 'mark_locked';

export type PdfOpRejection = {
  readonly error: PdfOpError;
  readonly line: number;
  readonly operation: number;
  readonly message: string;
  /** Each occurrence of an ambiguous text: its page and its line. */
  readonly occurrences?: readonly { readonly page: number; readonly line: string }[];
};
