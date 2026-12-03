// The bytes of a reMarkable v6 page (docs/specs/020-import-export/remarkable-import.md "The page format"), read as
// rmscene's `DataStream` reads them (MIT, Rick Lupton): little-endian numbers, varuints, CRDT ids and tags. The bytes
// are untrusted: every read is bounds-checked, and a read that cannot be made throws `RmFormatError`, which the block
// and page readers catch and count.

export class RmFormatError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'RmFormatError';
  }
}

/**
 * `read()`, or what `refused` makes of the format error it threw. Any other error is a bug, never damage in the file,
 * and goes on up.
 */
export function readOr<T, F>(read: () => T, refused: (err: RmFormatError) => F): T | F {
  try {
    return read();
  } catch (err) {
    if (err instanceof RmFormatError) return refused(err);
    throw err;
  }
}

/** What follows a tag: a CRDT id, a length-prefixed subblock, or a fixed-width value. */
export const TAG = { id: 0xf, length4: 0xc, byte8: 0x8, byte4: 0x4, byte1: 0x1 } as const;
export type TagType = (typeof TAG)[keyof typeof TAG];

const TAG_TYPES: ReadonlySet<number> = new Set(Object.values(TAG));

/** An identifier or timestamp of the tablet's CRDT: its author, then a counter. */
export type CrdtId = { readonly part1: number; readonly part2: number };

/** A CRDT id as a map key. */
export const idKey = (id: CrdtId): string => `${id.part1}:${id.part2}`;

export class DataStream {
  private offset = 0;
  private readonly view: DataView;
  private readonly data: Uint8Array;

  constructor(data: Uint8Array) {
    this.data = data;
    this.view = new DataView(data.buffer, data.byteOffset, data.byteLength);
  }

  get position(): number {
    return this.offset;
  }

  get remaining(): number {
    return this.data.byteLength - this.offset;
  }

  seek(position: number): void {
    if (position < 0 || position > this.data.byteLength)
      throw new RmFormatError(`seek to ${position} outside ${this.data.byteLength} bytes`);
    this.offset = position;
  }

  private take(n: number): number {
    if (n < 0 || this.offset + n > this.data.byteLength)
      throw new RmFormatError(`end of data at ${this.offset} reading ${n} bytes`);
    const at = this.offset;
    this.offset += n;
    return at;
  }

  bytes(n: number): Uint8Array {
    const at = this.take(n);
    return this.data.subarray(at, at + n);
  }

  uint8(): number {
    return this.view.getUint8(this.take(1));
  }

  bool(): boolean {
    return this.uint8() !== 0;
  }

  uint16(): number {
    return this.view.getUint16(this.take(2), true);
  }

  uint32(): number {
    return this.view.getUint32(this.take(4), true);
  }

  float32(): number {
    return this.view.getFloat32(this.take(4), true);
  }

  float64(): number {
    return this.view.getFloat64(this.take(8), true);
  }

  /** An unsigned LEB128 number; arithmetic, not bit shifts, so counters past 32 bits stay whole. */
  varuint(): number {
    let result = 0;
    let scale = 1;
    for (;;) {
      const byte = this.uint8();
      result += (byte & 0x7f) * scale;
      if (!Number.isSafeInteger(result))
        throw new RmFormatError(`varuint too large at ${this.offset}`);
      if (!(byte & 0x80)) return result;
      scale *= 128;
    }
  }

  crdtId(): CrdtId {
    const part1 = this.uint8();
    return { part1, part2: this.varuint() };
  }

  private tagValues(): { index: number; type: number } {
    const x = this.varuint();
    const type = x % 16;
    if (!TAG_TYPES.has(type)) throw new RmFormatError(`bad tag type 0x${type.toString(16)}`);
    return { index: Math.floor(x / 16), type };
  }

  /** Whether the next tag is this index and type; never moves. */
  peekTag(index: number, type: TagType): boolean {
    const at = this.offset;
    try {
      const tag = this.tagValues();
      return tag.index === index && tag.type === type;
    } catch {
      return false;
    } finally {
      this.offset = at;
    }
  }

  /** Reads the tag, refusing (and rewinding) when it is not this index and type. */
  tag(index: number, type: TagType): void {
    const at = this.offset;
    try {
      const tag = this.tagValues();
      if (tag.index !== index)
        throw new RmFormatError(`expected index ${index}, got ${tag.index} at ${at}`);
      if (tag.type !== type)
        throw new RmFormatError(
          `expected tag type 0x${type.toString(16)}, got 0x${tag.type.toString(16)}`,
        );
    } catch (err) {
      this.offset = at;
      throw err;
    }
  }
}
