// What the PDF reader is asked and what it answers (docs/specs/035-pdf-documents/performance.md "Where the engine
// runs"): files by the names object storage knows them by, words and pictures back. Everything here crosses from one
// Worker to another, so it is plain values, and one function that says where a blob lies.
import type { BlobKey } from '@livedoc/document';
import type {
  PdfChangesetApplied,
  PdfChangesetInput,
  PdfChangesetRefused,
} from '@livedoc/pdf-documents';
import type { PdfAgentReading, StoredTextRead } from '@livedoc/pdf-documents/agent-engine';

/** A PDF tab as the reader is handed it: its stored file, its live changes, and where its document's blobs lie. */
export type PdfTabFiles = {
  readonly stored: { readonly blob: BlobKey; readonly object: string };
  readonly state: Uint8Array;
  readonly objectOf: (key: string) => Promise<string | null>;
};

/** Why a file was not read, each answered by name; `found` is for the log. */
export type PdfReadRefusal =
  | 'pdf_protected'
  | 'pdf_unreadable'
  /** Object storage did not answer. */
  | 'files_unavailable'
  /** It asks for more than a server gives one file. */
  | 'pdf_asks_too_much'
  /** The engine failed on it, or the Worker it ran in ended. */
  | 'pdf_reader_failed';

export type NotRead<T extends string = PdfReadRefusal> = {
  readonly ok: false;
  readonly refusal: T;
  readonly found: string;
};

/** Why the live changes are not in what was read; null where they are. */
type Baked = { readonly notBaked: string | null };

export type PdfViewRead =
  | ({ readonly ok: true; readonly reading: PdfAgentReading } & Baked)
  | NotRead<PdfReadRefusal | 'pdf_too_large_for_server'>;
/** A changeset as its route has it: what the file says is the reader's to add, too much of it to cross over. */
export type PdfChangesetAsked = Pick<
  PdfChangesetInput,
  'insertFiles' | 'ops' | 'author' | 'edits' | 'now'
>;
/** What a changeset did, its undo step encoded, or null where there is nothing to undo. */
export type PdfChangesetMade = Omit<PdfChangesetApplied, 'step'> & {
  readonly step: Uint8Array | null;
};
/** The changeset applied, or refused by an operation of its own; nothing is stored by it. */
export type PdfChangesetTried =
  { readonly ok: true; readonly applied: PdfChangesetMade | PdfChangesetRefused } | NotRead;
export type PdfPageDrawn =
  | { readonly ok: true; readonly png: Uint8Array<ArrayBuffer>; readonly pages: number }
  | (NotRead<PdfReadRefusal | 'page_not_found'> & { readonly pages?: number });
export type PdfPagesTaken =
  | {
      readonly ok: true;
      readonly bytes: Uint8Array<ArrayBuffer>;
      readonly key: BlobKey;
      readonly pages: number;
    }
  | NotRead<PdfReadRefusal | 'pdf_too_large_for_server'>;
export type PdfSignatureJudged =
  | { readonly ok: true }
  | NotRead<
      | PdfReadRefusal
      | 'not_the_bake'
      | 'not_a_signature'
      | 'cannot_check_protected'
      | 'cannot_check_calculated'
    >;
export type PdfTextRead = Extract<StoredTextRead, { ok: true }> | NotRead;

export type PdfReader = {
  /** The stored file's own text, `most` pages from `from`. */
  text(
    file: PdfTabFiles['stored'],
    slice: { readonly from: number; readonly most: number },
  ): Promise<PdfTextRead>;
  /** The file as Download writes it, as an agent reads it. */
  view(tab: PdfTabFiles): Promise<PdfViewRead>;
  /** One page of it as a PNG. */
  page(tab: PdfTabFiles, page: number, width: number): Promise<PdfPageDrawn>;
  /** A changeset applied to the live changes over the file as it stands. */
  changeset(tab: PdfTabFiles, asked: PdfChangesetAsked): Promise<PdfChangesetTried>;
  /** The whole bake, for its pages to be inserted elsewhere. */
  pages(tab: PdfTabFiles): Promise<PdfPagesTaken>;
  /** Whether `signed` is the bake and a signature behind it, and nothing else. */
  signature(
    tab: PdfTabFiles,
    signed: { readonly object: string; readonly size: number },
  ): Promise<PdfSignatureJudged>;
};
