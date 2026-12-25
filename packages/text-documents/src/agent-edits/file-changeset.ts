// A text document file sent back whole (docs/specs/027-repositories/native-files.md "A text document": only the file
// moved since its record): the file's model replaces the tab's state, formatting, tables, pictures and comments all, as
// one change written by a client of its own, so it is relayed as an editor's and reverted as any changeset is. What
// stayed the same keeps nothing of its identity: the writer clears and writes each part. A thread the file lacks is kept,
// resolved (keep-threads.ts), unless the file is taken whole (`--take file`).
import * as Y from 'yjs';
import { writeLiveDocument } from '../live/live-write';
import { writeLiveImportRecord } from '../live/live-report';
import type { TextDocument } from '../model/text-document';
import type { ImportRecord } from '../report-record';
import { TextDocumentState } from '../text-document-state';
import { UndoSteps, type UndoStep } from '@livedoc/live-updates';
import { readLiveDocument } from '../live/live-read';
import type { TextDocumentFormat } from '../model/text-document';
import { AGENT_TEXT_ORIGIN, type TextChangesetApplied } from './apply';
import { FIRST_DOCUMENT_TAB_ID } from '../model/document-tabs';
import { keepStrippedReplies, keepThreads, threadsTheFileLacks } from './keep-threads';
import type { MergeConflict } from './merge-notes';
import { removedReply, type RemovedReply, type SyncResolver } from './resolve-by-sync';

export type FileChangesetInput = {
  /** The tab's state as it stands. */
  readonly state: readonly Uint8Array[];
  /** The file read into a model, as File › Open reads it. */
  readonly document: TextDocument;
  /** What reading it dropped and kept. */
  readonly imported: ImportRecord | null;
  /** The tab's format, to read the state as the file would read. */
  readonly format: TextDocumentFormat;
  /** Who sends it, as the replies on threads it keeps name them. */
  readonly resolver: SyncResolver;
  /** `--take file`: the file's threads replace the state's, the one act that deletes threads. */
  readonly take?: boolean;
};

/** The changeset, and the state's threads the file lacks: kept, resolved; or, taken, removed. */
export type FileChangesetApplied = TextChangesetApplied & {
  readonly threadsResolved: number;
  readonly threadsRemoved: number;
  /** Replies the file removed, gone from the tab too, as the report names them. */
  readonly repliesRemoved: readonly RemovedReply[];
  /** Threads whose every reply the file removed: kept, noted on LiveDoc's paragraph. */
  readonly conflicts: readonly MergeConflict[];
};

/** What became of the tab's threads. */
type ThreadsDone = {
  readonly resolved: number;
  readonly removed: number;
  readonly repliesRemoved: readonly RemovedReply[];
  readonly conflicts: readonly MergeConflict[];
  /** The note threads begun, resolved on revert. */
  readonly notes: readonly string[];
};

const NOTHING: ThreadsDone = {
  resolved: 0,
  removed: 0,
  repliesRemoved: [],
  conflicts: [],
  notes: [],
};

const threadsLine = (n: number, done: string) =>
  n > 0 ? [`${done} ${n} comment thread${n === 1 ? '' : 's'}`] : [];

// Whether the state reads as the file would, once written: both read by the same reader.
function sameAs(doc: Y.Doc, input: FileChangesetInput): boolean {
  const written = TextDocumentState.load([TextDocumentState.fromDocument(input.document)]);
  try {
    return (
      JSON.stringify(readLiveDocument(doc, input.format)) ===
      JSON.stringify(readLiveDocument(written, input.format))
    );
  } finally {
    written.destroy();
  }
}

function applied(
  input: FileChangesetInput,
  update: Uint8Array | null,
  step: UndoStep,
  threads: ThreadsDone = NOTHING,
): FileChangesetApplied {
  const replies = threads.repliesRemoved.length;
  const paragraphs = input.document.body.length;
  return {
    ok: true,
    documentTab: FIRST_DOCUMENT_TAB_ID,
    results: [
      paragraphs > 1 ? `replaced ¶1..¶${paragraphs}` : 'replaced ¶1',
      ...threadsLine(threads.resolved, 'resolved'),
      ...threadsLine(threads.removed, 'removed'),
      ...(replies > 0 ? [`removed ${replies} repl${replies === 1 ? 'y' : 'ies'}`] : []),
    ],
    update,
    step,
    threads: [...threads.notes],
    threadsResolved: threads.resolved,
    threadsRemoved: threads.removed,
    repliesRemoved: threads.repliesRemoved,
    conflicts: threads.conflicts,
  };
}

/** The state made to read as the file; the state itself is never changed. */
export function applyFileChangeset(input: FileChangesetInput): FileChangesetApplied {
  const doc = TextDocumentState.loadStanding(input.state);
  try {
    const before = Y.snapshot(doc);
    // A file that reads as the state already does changes nothing: no update, an empty step.
    if (sameAs(doc, input)) return applied(input, null, UndoSteps.between(before, before));
    const updates: Uint8Array[] = [];
    doc.on('update', (update: Uint8Array) => updates.push(update));
    const held = threadsTheFileLacks(doc, input.document);
    let done: ThreadsDone = {
      ...NOTHING,
      removed: held.threads.length,
      // Taken whole, the stripped threads' replies go too, each named.
      repliesRemoved: [
        ...held.repliesRemoved,
        ...held.stripped.flatMap((t) => t.replies.map(removedReply)),
      ],
    };
    doc.transact(() => {
      writeLiveDocument(doc, input.document);
      if (input.imported) writeLiveImportRecord(doc, input.imported);
      if (input.take) return;
      const resolved = keepThreads(doc, held, input.resolver);
      const kept = keepStrippedReplies(doc, held, input.resolver);
      done = {
        resolved,
        removed: 0,
        repliesRemoved: held.repliesRemoved,
        conflicts: kept.conflicts,
        notes: kept.threads,
      };
    }, AGENT_TEXT_ORIGIN);
    return applied(
      input,
      updates.length > 0 ? Y.mergeUpdates(updates) : null,
      UndoSteps.between(before, Y.snapshot(doc)),
      done,
    );
  } finally {
    doc.destroy();
  }
}
