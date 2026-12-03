// Tagged values, subblocks and last-write-wins values of a v6 page, as rmscene's `TaggedBlockReader` reads them (MIT,
// Rick Lupton). A subblock's length is enforced: reading past it throws, and what is left of it unread (a newer
// tablet's extra fields) is passed over.
import { DataStream, RmFormatError, TAG, type CrdtId } from './data-stream';

/** A value with the CRDT timestamp of its last write. */
export type Lww<T> = { readonly timestamp: CrdtId; readonly value: T };

/** The main block being read: where its content starts and how long it is. */
export type MainBlock = {
  readonly offset: number;
  readonly size: number;
  readonly type: number;
  readonly version: number;
};

export class TaggedReader {
  readonly data: DataStream;
  block: MainBlock | null = null;

  constructor(bytes: Uint8Array) {
    this.data = new DataStream(bytes);
  }

  id(index: number): CrdtId {
    this.data.tag(index, TAG.id);
    return this.data.crdtId();
  }

  bool(index: number): boolean {
    this.data.tag(index, TAG.byte1);
    return this.data.bool();
  }

  byte(index: number): number {
    this.data.tag(index, TAG.byte1);
    return this.data.uint8();
  }

  int(index: number): number {
    this.data.tag(index, TAG.byte4);
    return this.data.uint32();
  }

  float(index: number): number {
    this.data.tag(index, TAG.byte4);
    return this.data.float32();
  }

  double(index: number): number {
    this.data.tag(index, TAG.byte8);
    return this.data.float64();
  }

  /** A 4-byte int when its tag is next, else undefined. */
  intOptional(index: number): number | undefined {
    return this.data.peekTag(index, TAG.byte4) ? this.int(index) : undefined;
  }

  /** A colour packed as a little-endian uint32 (stored BGRA), as [r, g, b, a]; undefined when absent. */
  colourOptional(index: number): readonly [number, number, number, number] | undefined {
    const packed = this.intOptional(index);
    if (packed === undefined) return undefined;
    return [(packed >>> 16) & 0xff, (packed >>> 8) & 0xff, packed & 0xff, (packed >>> 24) & 0xff];
  }

  /** Bytes left in the main block; 0 outside one. */
  remainingInBlock(): number {
    return this.block ? this.block.offset + this.block.size - this.data.position : 0;
  }

  /** Reads a subblock's length, runs `read` inside it, and checks it ended where the length says. */
  subblock<T>(index: number, read: (size: number) => T): T {
    this.data.tag(index, TAG.length4);
    const size = this.data.uint32();
    const start = this.data.position;
    if (size > this.data.remaining)
      throw new RmFormatError(`subblock of ${size} bytes past the end at ${start}`);
    const value = read(size);
    this.endAt(start + size);
    return value;
  }

  /** Whether a subblock with this index is next, within the main block. */
  hasSubblock(index: number): boolean {
    if (this.block && this.remainingInBlock() <= 0) return false;
    return this.data.peekTag(index, TAG.length4);
  }

  /** Overrunning `end` throws; stopping short of it skips the rest. */
  endAt(end: number): void {
    if (this.data.position > end)
      throw new RmFormatError(`read past the end of a block by ${this.data.position - end}`);
    this.data.seek(end);
  }

  lwwId(index: number): Lww<CrdtId> {
    return this.subblock(index, () => ({ timestamp: this.id(1), value: this.id(2) }));
  }

  lwwBool(index: number): Lww<boolean> {
    return this.subblock(index, () => ({ timestamp: this.id(1), value: this.bool(2) }));
  }

  lwwByte(index: number): Lww<number> {
    return this.subblock(index, () => ({ timestamp: this.id(1), value: this.byte(2) }));
  }

  lwwFloat(index: number): Lww<number> {
    return this.subblock(index, () => ({ timestamp: this.id(1), value: this.float(2) }));
  }

  lwwString(index: number): Lww<string> {
    return this.subblock(index, () => ({ timestamp: this.id(1), value: this.string(2) }));
  }

  /** A string subblock: its length, an "is ASCII" flag, UTF-8 bytes, and a format code after when present. */
  stringWithFormat(index: number): { text: string; format: number | undefined } {
    return this.subblock(index, (size) => {
      const end = this.data.position + size;
      const length = this.data.varuint();
      this.data.bool();
      if (length + 2 > size) throw new RmFormatError(`string of ${length} bytes in ${size}`);
      const text = new TextDecoder().decode(this.data.bytes(length));
      // Looked for only inside the subblock: the bytes after it belong to the next value.
      const format = this.data.position < end ? this.intOptional(2) : undefined;
      return { text, format };
    });
  }

  string(index: number): string {
    return this.stringWithFormat(index).text;
  }

  intPair(index: number): readonly [number, number] {
    return this.subblock(index, () => [this.data.uint32(), this.data.uint32()] as const);
  }
}
