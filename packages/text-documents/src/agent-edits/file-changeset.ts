// A text document file sent back whole (docs/specs/027-repositories/native-files.md "A text document": only the file
// moved since its record): the file's model replaces the tab's state, formatting, tables, pictures and comments all, as
// one change written by a client of its own, so it is relayed as an editor's and reverted as any changeset is. What
// stayed the same keeps nothing of its identity: the writer clears and writes each part.
import * as Y from 'yjs';
import { writeLiveDocument } from '../live/live-write';
import { writeLiveImportRecord } from '../live/live-report';
import type { TextDocument } from '../model/text-document';
import type { ImportRecord } from '../report-record';
import { TextDocumentState } from '../text-document-state';
import { UndoSteps, type UndoStep } from '../versions/undo-step';
import { readLiveDocument } from '../live/live-read';
import type { TextDocumentFormat } from '../model/text-document';
import { AGENT_TEXT_ORIGIN, type TextChangesetApplied } from './apply';
import { FIRST_DOCUMENT_TAB_ID } from '../model/document-tabs';

export type FileChangesetInput = {
  /** The tab's state as it stands. */
  readonly state: readonly Uint8Array[];
  /** The file read into a model, as File › Open reads it. */
  readonly document: TextDocument;
  /** What reading it dropped and kept. */
  readonly imported: ImportRecord | null;
  /** The tab's format, to read the state as the file would read. */
  readonly format: TextDocumentFormat;
};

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
): TextChangesetApplied {
  const paragraphs = input.document.body.length;
  return {
    ok: true,
    documentTab: FIRST_DOCUMENT_TAB_ID,
    results: [paragraphs > 1 ? `replaced ¶1..¶${paragraphs}` : 'replaced ¶1'],
    update,
    step,
    threads: [],
  };
}

/** The state made to read as the file; the state itself is never changed. */
export function applyFileChangeset(input: FileChangesetInput): TextChangesetApplied {
  const doc = TextDocumentState.load(input.state);
  try {
    const before = Y.snapshot(doc);
    // A file that reads as the state already does changes nothing: no update, an empty step.
    if (sameAs(doc, input)) return applied(input, null, UndoSteps.between(before, before));
    const updates: Uint8Array[] = [];
    doc.on('update', (update: Uint8Array) => updates.push(update));
    doc.transact(() => {
      writeLiveDocument(doc, input.document);
      if (input.imported) writeLiveImportRecord(doc, input.imported);
    }, AGENT_TEXT_ORIGIN);
    return applied(
      input,
      updates.length > 0 ? Y.mergeUpdates(updates) : null,
      UndoSteps.between(before, Y.snapshot(doc)),
    );
  } finally {
    doc.destroy();
  }
}
