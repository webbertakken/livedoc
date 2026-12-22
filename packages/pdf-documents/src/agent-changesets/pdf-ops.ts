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
  | { readonly op: 'fill'; readonly field: string; readonly value: string }
  | { readonly op: 'replace-text'; readonly target: PdfTextTarget; readonly to: string }
  | { readonly op: 'pages-rotate'; readonly pages: PdfPageList; readonly turn: 90 | 180 | 270 }
  | {
      readonly op: 'pages-move';
      readonly pages: PdfPageList;
      readonly side: 'before' | 'after';
      readonly at: number;
    }
  | { readonly op: 'pages-delete'; readonly pages: PdfPageList }
  | { readonly op: 'pages-insert-blank'; readonly side: 'before' | 'after'; readonly at: number }
  | {
      readonly op: 'pages-insert-from';
      /** The id of the PDF document whose pages are inserted. */
      readonly document: string;
      readonly side: 'before' | 'after';
      readonly at: number;
    }
  | { readonly op: 'bookmark-add'; readonly title: string; readonly page: number }
  | { readonly op: 'bookmark-rename'; readonly title: string; readonly to: string }
  | { readonly op: 'bookmark-delete'; readonly title: string }
  | {
      readonly op: 'bookmark-move';
      readonly title: string;
      readonly side: 'before' | 'after' | 'inside';
      readonly other: string;
    }
  | { readonly op: 'properties'; readonly key: PdfPropertyKey; readonly value: string }
  | { readonly op: 'allow-invalidating-signatures' };

/** Pages as an operation names them: their numbers, from 1, in order, each once; and as written, for its result. */
export type PdfPageList = { readonly numbers: readonly number[]; readonly written: string };

/** The properties an operation sets. */
export const PDF_PROPERTY_KEYS = ['title', 'author', 'subject', 'keywords'] as const;
export type PdfPropertyKey = (typeof PDF_PROPERTY_KEYS)[number];

/** The operations an Editor alone runs (agents.md "Changesets": Least level). */
export const EDITING_OPS: ReadonlySet<PdfOp['op']> = new Set([
  'replace-text',
  'pages-rotate',
  'pages-move',
  'pages-delete',
  'pages-insert-blank',
  'pages-insert-from',
  'bookmark-add',
  'bookmark-rename',
  'bookmark-delete',
  'bookmark-move',
  'properties',
]);

export type PdfOpName =
  | 'highlight'
  | 'underline'
  | 'strikethrough'
  | 'note'
  | 'comment'
  | 'resolve'
  | 'reopen'
  | 'fill'
  | 'remove'
  | 'replace-text'
  | 'pages'
  | 'bookmark'
  | 'properties'
  | 'allow-invalidating-signatures';

export type PdfOpLine = { readonly line: number; readonly operation: number; readonly op: PdfOp };

/** Why a changeset was refused (agents.md "Changesets": Named rejections), each writing nothing. */
export type PdfOpError =
  | 'invalid_operation'
  | 'text_not_found'
  | 'text_ambiguous'
  | 'text_not_editable'
  | 'text_too_long'
  | 'page_not_found'
  | 'field_not_found'
  | 'field_value_invalid'
  | 'field_read_only'
  | 'ref_not_found'
  | 'level_too_low'
  | 'signature_is_a_persons'
  | 'pdf_too_many_marks'
  | 'pdf_certified'
  | 'mark_locked'
  | 'last_page'
  | 'too_many_pages'
  | 'bookmark_not_found'
  | 'bookmark_ambiguous'
  | 'bookmark_move_invalid'
  | 'would_invalidate_signatures';

export type PdfOpRejection = {
  readonly error: PdfOpError;
  readonly line: number;
  readonly operation: number;
  readonly message: string;
  /** Each occurrence of an ambiguous text: its page and its line. */
  readonly occurrences?: readonly { readonly page: number; readonly line: string }[];
};
