// What a certified file's certification forbids, held for one person's live changes (docs/specs/035-pdf-documents/
// signing.md "Certified files"): no changes refuses every change; filling in and signing refuses marks, comments and
// the file's own marks deleted; a page's turn and every deletion of an object are refused by all three. The page
// holds the file's certification on its live document; the live changes then refuse a forbidden change by name,
// `pdf_certified`, whatever way it comes, and tell whoever listens once a refusal.
import type * as Y from 'yjs';
import type { Certification } from './file-signature';
import type { PdfChange } from './pdf-change';

/** What a certification refuses a change on: its marks and comments, or its field values. */
export type CertifiedReach = 'marks' | 'fields' | 'pages';

const held = new WeakMap<Y.Doc, Certification>();
// How many signatures the file carries, once they are read: none lets it be certified ("Certify"); any is what a
// rewrite invalidates ("Changes after a signature").
const counted = new WeakMap<Y.Doc, number>();
const listening = new WeakMap<Y.Doc, Set<(certification: Certification) => void>>();

/** What a change reaches, as a certification judges it; `there` the kind a deletion already named holds. */
function reachOf(change: PdfChange, there: unknown): CertifiedReach {
  if (change.root === 'marks') return 'marks';
  if (change.root === 'fieldValues') return 'fields';
  // A page's turn and its content alike; the document's own properties and the fields built with them.
  if (
    change.root === 'pages' ||
    change.root === 'objects' ||
    change.root === 'places' ||
    change.root === 'document' ||
    change.root === 'fields'
  )
    return 'pages';
  // A deletion of the file's own names its kind; taking one back is judged by the kind it named.
  const kind = 'put' in change ? change.put.kind : there;
  return kind === 'field' ? 'fields' : kind === 'object' || kind === 'place' ? 'pages' : 'marks';
}

/** Whether `certification` forbids a change on `reach`. */
export const certificationForbids = (
  certification: Certification,
  reach: CertifiedReach,
): boolean =>
  certification === 'no-changes' ||
  reach === 'pages' ||
  (reach === 'marks' && certification === 'fields');

export const PdfCertifiedChanges = {
  /**
   * Holds the file's certification on `doc`, null letting every change through again; and, once its signatures are
   * read, how many certificate signatures it carries.
   */
  hold: (
    doc: Y.Doc,
    certification: Certification | null,
    signatures: number | null = null,
  ): void => {
    if (certification) held.set(doc, certification);
    else held.delete(doc);
    if (signatures === null) counted.delete(doc);
    else counted.set(doc, signatures);
  },
  /** Whether the file is known to carry no certificate signature, so a signing may certify it. */
  certifiable: (doc: Y.Doc): boolean => counted.get(doc) === 0,
  /** How many signatures, document time stamps included, the file carries; null until they are read. */
  signatures: (doc: Y.Doc): number | null => counted.get(doc) ?? null,
  /** The certification held on `doc`; null where none is. */
  held: (doc: Y.Doc): Certification | null => held.get(doc) ?? null,
  /** Whether the certification held on `doc` forbids `change`; `there` the kind of the deletion it takes back. */
  forbids: (doc: Y.Doc, change: PdfChange, there?: unknown): boolean => {
    const certification = held.get(doc);
    return (
      certification !== undefined &&
      // A text box grouped by hand changes no file (live-editing-and-storage.md "The layout").
      change.root !== 'boxes' &&
      certificationForbids(certification, reachOf(change, there))
    );
  },
  /**
   * Whether the certification held on `doc` forbids a change to its comments, which are written as marks; where it
   * does, those listening are told.
   */
  refusesComments: (doc: Y.Doc): boolean => {
    const certification = held.get(doc);
    if (!certification || !certificationForbids(certification, 'marks')) return false;
    PdfCertifiedChanges.refused(doc);
    return true;
  },
  /** Listen for a change to `doc` refused for its certification; answers how to stop. */
  on: (doc: Y.Doc, listener: (certification: Certification) => void): (() => void) => {
    const set = listening.get(doc) ?? new Set();
    set.add(listener);
    listening.set(doc, set);
    return () => set.delete(listener);
  },
  /** A change to `doc` was refused for its certification. */
  refused: (doc: Y.Doc): void => {
    const certification = held.get(doc);
    if (!certification) return;
    for (const listener of [...(listening.get(doc) ?? [])]) listener(certification);
  },
} as const;
