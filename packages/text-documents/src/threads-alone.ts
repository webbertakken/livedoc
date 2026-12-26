// Whether an update to a text document writes its comment threads and nothing else
// (docs/specs/006-document/locked-tabs.md "What a lock leaves"): a thread stands beside the writing, never in it.
import { changesThreadsAlone } from '@livedoc/live-updates';
import { THREADS_MAP } from './live/live-names';
import { TextDocumentState } from './text-document-state';

export const textDocumentThreadsAlone = (
  stored: readonly Uint8Array[],
  update: Uint8Array,
): boolean | 'unreadable' =>
  changesThreadsAlone(TextDocumentState.load(stored), update, THREADS_MAP);
