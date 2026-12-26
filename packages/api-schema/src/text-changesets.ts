// A text document's changesets on the wire (docs/specs/024-agents/agent-changesets.md "A text document's changesets";
// docs/specs/034-text-documents/agents-and-sync.md "Writing").
import type { ChangesetAuthor, ChangesetCounts } from './changesets';

// `tc_` and 10 lowercase Crockford base32 characters, as every changeset id.
export const TEXT_CHANGESET_ID_PATTERN = /^tc_[0-9abcdefghjkmnpqrstvwxyz]{10}$/;

export function isTextChangesetId(value: unknown): value is string {
  return typeof value === 'string' && TEXT_CHANGESET_ID_PATTERN.test(value);
}

// The operations' text, the document tab (an id or a name; the first by default), a summary, and the state vector read
// (base64, a view's `X-State-Vector`), which `replace` must match.
export type TextChangesetRequest = {
  ops: string;
  documentTab?: string;
  summary?: string;
  base?: string;
};

/** A text document file sent back whole (native-files.md "A text document"): its bytes, base64, in place of `ops`. */
export type TextFileChangesetRequest = {
  file: string;
  // The live revision the file was written from: a tab past it answers 412 stale_tab.
  baseRev?: number;
  summary?: string;
};

/** The most characters of a merged file's path, as its notes name it. */
export const TEXT_FILE_PATH_MAX = 1024;

/**
 * A text document file changed here and in LiveDoc, merged by its text (native-files.md "A text document", both moved):
 * the file, the base it was last written as (base64; absent when none was found), and its path for the notes.
 */
export type TextFileMergeRequest = {
  file: string;
  merge: true;
  base?: string;
  path: string;
  summary?: string;
};

/** A change of the file a merge of text does not apply, by kind, with the file's paragraph where it has one. */
export type TextFileUnapplied = { kind: string; paragraph?: number };

/** A stretch both changed differently: LiveDoc's paragraph holding its note, and whether its text or formatting. */
export type TextFileMergeConflict = {
  paragraph: number;
  kind: 'text' | 'formatting' | 'table' | 'comment';
};

/** A merge's answer: the changeset's, each conflict by LiveDoc's paragraph, and each change not applied. */
export type TextFileMergeResponse = TextChangesetResponse & {
  merge: {
    conflicts: TextFileMergeConflict[];
    unapplied: TextFileUnapplied[];
    baseless: boolean;
    /** Threads the file removed, resolved in the tab rather than deleted. */
    threadsResolved: number;
    /** Replies the file removed, gone from the tab too, by author and first words. */
    repliesRemoved: TextFileRemovedReply[];
  };
};

/** A reply the file removed, as the report names it. */
export type TextFileRemovedReply = { author: string; words: string };

/** A file sent whole: the changeset's answer, and the tab's threads the file lacks, kept resolved or, taken, removed. */
export type TextFileSendResponse = TextChangesetResponse & {
  file: {
    threadsResolved: number;
    threadsRemoved: number;
    repliesRemoved: TextFileRemovedReply[];
    /** Threads whose every reply the file removed: kept, noted on LiveDoc's paragraph. */
    conflicts: TextFileMergeConflict[];
  };
};

export type TextChangesetWritten = {
  id: string;
  tabId: string;
  documentTab: string;
  counts: ChangesetCounts;
};

// The changeset (null when nothing changed, and on a dry run), a result line per operation, and those lines as text.
export type TextChangesetResponse = {
  dryRun: boolean;
  changeset: TextChangesetWritten | null;
  results: string[];
  text: string;
};

export const TEXT_CHANGESET_ERRORS = [
  'invalid_operation',
  'not_a_text_document',
  'text_not_found',
  'text_ambiguous',
  'ref_not_found',
  'stale_tab',
  'document_too_large',
  'forbidden_operation',
  'element_locked',
] as const;
export type TextChangesetError = (typeof TEXT_CHANGESET_ERRORS)[number];

// A refusal: the operation's line in the text and its place among the operations (0 for the changeset as a whole),
// and each paragraph an ambiguous text occurs in.
export type TextChangesetRefusal = {
  error: TextChangesetError;
  line: number;
  operation: number;
  message: string;
  paragraphs?: number[];
};

// The room's notice of a text changeset (agent-changesets.md "In the editor"), relayed after its update: the writing
// arrives as that update, this only raises the toast. `agentKey` as a tab changeset's: a digest of the token id, so a
// burst from one agent shares one toast.
export type TextChangesetRoomOp = {
  kind: 'text-changeset';
  tabId: string;
  id: string;
  author: ChangesetAuthor;
  agentKey?: string;
  summary?: string;
  counts: ChangesetCounts;
  revertOf?: string;
};

// A text changeset's revert: the changeset it wrote (null when there was nothing left to undo).
export type TextRevertResponse = {
  changeset: TextChangesetWritten | null;
};
