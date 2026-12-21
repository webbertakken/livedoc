// A PDF document's changesets on the wire (docs/specs/035-pdf-documents/agents.md "Changesets", "How a changeset is
// written"; docs/specs/024-agents/agent-changesets.md "A PDF document's changesets").
import type { ChangesetAuthor, ChangesetCounts } from './changesets';
import type { TextChangesetRoomOp } from './text-changesets';

// `pc_` and 10 lowercase Crockford base32 characters, as every changeset id.
export const PDF_CHANGESET_ID_PATTERN = /^pc_[0-9abcdefghjkmnpqrstvwxyz]{10}$/;

export function isPdfChangesetId(value: unknown): value is string {
  return typeof value === 'string' && PDF_CHANGESET_ID_PATTERN.test(value);
}

/** The operations' text, one a line, and a summary as a tab changeset's. */
export type PdfChangesetRequest = {
  ops: string;
  summary?: string;
};

export type PdfChangesetWritten = {
  id: string;
  tabId: string;
  counts: ChangesetCounts;
};

// The changeset (null when nothing changed, and on a dry run), a result line per operation, and those lines as text.
export type PdfChangesetResponse = {
  dryRun: boolean;
  changeset: PdfChangesetWritten | null;
  results: string[];
  text: string;
};

// A refusal: the operation's line in the text and its place among the operations (0 for the changeset as a whole),
// and each occurrence of an ambiguous text by its page and line.
export type PdfChangesetRefusal = {
  error: string;
  line: number;
  operation: number;
  message: string;
  occurrences?: { page: number; line: string }[];
};

// The room's notice of a PDF changeset (agents.md "How a changeset is written"), relayed after its update: the change
// arrives as that update, this only raises the toast. `agentKey` as a text changeset's.
export type PdfChangesetRoomOp = {
  kind: 'pdf-changeset';
  tabId: string;
  id: string;
  author: ChangesetAuthor;
  agentKey?: string;
  summary?: string;
  counts: ChangesetCounts;
  revertOf?: string;
};

// A PDF changeset's revert: the changeset it wrote (null when there was nothing left to undo).
export type PdfRevertResponse = {
  changeset: PdfChangesetWritten | null;
};

/** The notice of a changeset on a live tab, a text document's or a PDF document's: it raises the toast alone. */
export type LiveTabChangesetRoomOp = TextChangesetRoomOp | PdfChangesetRoomOp;
