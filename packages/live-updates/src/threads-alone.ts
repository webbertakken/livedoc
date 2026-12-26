// Whether an update writes comment threads and nothing else (docs/specs/006-document/locked-tabs.md "What a lock
// leaves"): the one change a locked live tab takes, judged by what the update touches, never by what its sender says.
import type * as Y from 'yjs';
import { touchedRoots } from './touched-roots';

/**
 * Applies `update` to `doc` and says whether every root it landed in is `threads` or one `besides` allows, asked
 * once the update is in; `unreadable` when it stands on changes the state lacks.
 */
export function changesThreadsAlone(
  doc: Y.Doc,
  update: Uint8Array,
  threads: string,
  besides: (root: string) => boolean = () => false,
): boolean | 'unreadable' {
  const touched = touchedRoots(doc, update);
  if (touched === 'unreadable') return touched;
  return [...touched].every((root) => root === threads || besides(root));
}
