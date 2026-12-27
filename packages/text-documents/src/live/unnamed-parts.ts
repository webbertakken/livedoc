// A state for somebody who writes in the document and sees none of its versions (docs/specs/034-text-documents/
// review.md "What the document no longer names"): what the file brought and nothing in the document names any more is
// left out of it. Nothing is deleted: each value keeps its id and holds less, so what its reader sends back takes
// nothing from the room, where an Editor may still undo.
import * as Y from 'yjs';
import { withStandingSource } from '../standing/standing-source';
import { TextDocumentState } from '../text-document-state';
import { SOURCE_MAP } from './live-names';
import { readLiveDocument } from './live-read';
import { readSource, sourceValues } from './live-source';
import { sameValue } from './live-values';

const NOTHING = new Uint8Array();

const placeOf = ({ client, clock }: Y.ID): string => `${client}:${clock}`;

/** The state without what nothing names; the state itself when everything is named. */
export function withoutUnnamedParts(state: Uint8Array): Uint8Array {
  const doc = TextDocumentState.loadStanding([state]);
  const values = new Map<string, unknown>();
  try {
    const map = doc.getMap<unknown>(SOURCE_MAP);
    const source = readSource(map);
    if (!source) return state;
    const standing = withStandingSource(readLiveDocument(doc, source.format)).source;
    const want = sourceValues(standing!, map);
    for (const [key, item] of map._map) {
      if (item.deleted) continue;
      const value = want.get(key) ?? NOTHING;
      if (!sameValue(value, map.get(key))) values.set(placeOf(item.id), value);
    }
  } finally {
    doc.destroy();
  }
  if (values.size === 0) return state;
  return Y.convertUpdateFormat(
    state,
    (struct) => {
      if (!(struct instanceof Y.Item)) return struct;
      const value = values.get(placeOf(struct.id));
      if (value !== undefined)
        struct.content =
          value instanceof Uint8Array ? new Y.ContentBinary(value) : new Y.ContentAny([value]);
      return struct;
    },
    Y.UpdateDecoderV1,
    Y.UpdateEncoderV1,
  );
}
