// What a certificate signature will cover (docs/specs/035-pdf-documents/signing.md "Certificate signatures": What it
// covers): the pages, and the live changes about to be written in by the bake, each kind counted, with the names the
// marks, field values and comments carry, so a person signs what they see. Read from the live changes alone.
import type * as Y from 'yjs';
import { PdfLiveChanges } from './live-changes';
import { PdfThreads } from './threads';

export type SigningCover = {
  /** The pages as they show now. */
  readonly pages: number;
  /** Marks added or changed. */
  readonly marks: number;
  readonly fieldValues: number;
  /** Comments made here; a file's own are already in it. */
  readonly comments: number;
  /** Marks, fields or objects of the stored file removed. */
  readonly removals: number;
  /** Pages turned. */
  readonly turns: number;
  /** Who the marks, field values and comments name: once each, sorted. */
  readonly names: readonly string[];
};

export const SigningCover = {
  read: (doc: Y.Doc, pages: number): SigningCover => {
    const marks = PdfLiveChanges.marks(doc);
    const fieldValues = PdfLiveChanges.fieldValues(doc);
    const comments = PdfThreads.read(doc).flatMap((thread) =>
      thread.comments.filter((made) => made.author.fromFile !== true),
    );
    const named = [
      ...marks.map((mark) => mark.author),
      ...fieldValues.map((value) => value.by),
      ...comments.map((made) => made.author.name),
    ]
      .map((name) => name.trim())
      .filter((name) => name.length > 0);
    return {
      pages,
      marks: marks.length,
      fieldValues: fieldValues.length,
      comments: comments.length,
      removals: PdfLiveChanges.removed(doc).size,
      turns: PdfLiveChanges.pageTurns(doc).size,
      names: [...new Set(named)].sort((a, b) => a.localeCompare(b, 'en')),
    };
  },

  /** Whether any live change waits to be written in. */
  waiting: (cover: SigningCover): boolean =>
    cover.marks + cover.fieldValues + cover.comments + cover.removals + cover.turns > 0,
} as const;
