// Writes structs as one Yjs update while they are read from another, so nothing but the bytes is held. Neighbouring
// collected ranges become one: Yjs builds an object for each struct it reads, and a much rewritten document's
// collected ranges are most of them.
import { createEncoder, toUint8Array, writeUint8Array, writeVarUint } from 'lib0/encoding';
import * as Y from 'yjs';

type Struct = Y.Item | Y.GC | Y.Skip;
type ClientStructs = {
  readonly client: number;
  readonly clock: number;
  readonly encoder: Y.UpdateEncoderV1;
  count: number;
};

export class StructWriter {
  private readonly clients: ClientStructs[] = [];
  private last: Struct | null = null;

  /** The next struct, each client's in clock order and one client after another, as an update holds them. */
  add(struct: Struct): void {
    const { last } = this;
    if (
      last instanceof Y.GC &&
      last.id.client === struct.id.client &&
      last.mergeWith(struct as Y.GC)
    )
      return;
    this.write();
    this.last = struct;
  }

  /** The update, with the deletions as another update encodes them. */
  finish(deletions: Uint8Array): Uint8Array {
    this.write();
    const update = createEncoder();
    writeVarUint(update, this.clients.length);
    for (const { client, clock, count, encoder } of this.clients) {
      writeVarUint(update, count);
      writeVarUint(update, client);
      writeVarUint(update, clock);
      writeUint8Array(update, encoder.toUint8Array());
    }
    writeUint8Array(update, deletions);
    return toUint8Array(update);
  }

  private write(): void {
    const { last } = this;
    if (!last) return;
    this.last = null;
    const { client, clock } = last.id;
    let structs = this.clients.at(-1);
    if (structs?.client !== client) {
      structs = { client, clock, count: 0, encoder: new Y.UpdateEncoderV1() };
      this.clients.push(structs);
    }
    last.write(structs.encoder, 0);
    structs.count += 1;
  }
}
