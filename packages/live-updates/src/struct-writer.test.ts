// docs/specs/034-text-documents/live-editing-and-storage.md "What the room loads".
import { describe, expect, it } from 'vitest';
import * as Y from 'yjs';
import { StructWriter } from './struct-writer';

const NOTHING_DELETED = Uint8Array.of(0);
const range = (client: number, clock: number, length: number) =>
  new Y.GC(Y.createID(client, clock), length);

describe('StructWriter', () => {
  it('writes each client’s structs, neighbouring collected ranges as one', () => {
    const doc = new Y.Doc();
    doc.clientID = 5;
    doc.getText('body').insert(0, 'words');
    const [words] = Y.decodeUpdate(Y.encodeStateAsUpdate(doc)).structs;
    const writer = new StructWriter();
    for (const struct of [range(7, 0, 2), range(7, 2, 3), words!, range(5, 5, 1), range(3, 0, 4)])
      writer.add(struct);

    const { structs } = Y.decodeUpdate(writer.finish(NOTHING_DELETED));

    expect(structs.map(({ id, length }) => [id.client, id.clock, length])).toEqual([
      [7, 0, 5],
      [5, 0, 5],
      [5, 5, 1],
      [3, 0, 4],
    ]);
  });

  it('writes nothing as an empty update', () => {
    expect(new StructWriter().finish(NOTHING_DELETED)).toEqual(Uint8Array.of(0, 0));
  });
});
