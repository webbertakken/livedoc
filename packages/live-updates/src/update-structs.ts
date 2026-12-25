// An update's structs read one at a time, never all held, so memory does not follow a state's history
// (docs/specs/034-text-documents/live-editing-and-storage.md "What the room loads").
import { createDecoder } from 'lib0/decoding';
import * as Y from 'yjs';

export type Struct = Y.Item | Y.GC | Y.Skip;

/** The reader over an update's structs, gaps among them; the decoder stands at its delete set once they are read. */
export const structsOf = (update: Uint8Array) => {
  const decoder = new Y.UpdateDecoderV1(createDecoder(update));
  return { decoder, reader: new Y.LazyStructReader(decoder, false) };
};
