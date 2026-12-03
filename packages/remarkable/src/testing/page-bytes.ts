// Test-only: builds v6 page bytes (tags, subblocks, blocks) the way the tablet writes them, so a test can make the
// edge cases no real page holds. Mirrors rmscene's `TaggedBlockWriter`.
import { TAG } from '../data-stream';

export const V6_HEADER = 'reMarkable .lines file, version=6          ';

export class PageBytes {
  private readonly out: number[] = [];

  raw(...bytes: number[]): this {
    this.out.push(...bytes);
    return this;
  }

  text(s: string): this {
    return this.raw(...new TextEncoder().encode(s));
  }

  private fixed(n: number, write: (view: DataView) => void): this {
    const buf = new Uint8Array(n);
    write(new DataView(buf.buffer));
    return this.raw(...buf);
  }

  u8(v: number): this {
    return this.raw(v & 0xff);
  }

  u16(v: number): this {
    return this.fixed(2, (d) => d.setUint16(0, v, true));
  }

  u32(v: number): this {
    return this.fixed(4, (d) => d.setUint32(0, v, true));
  }

  f32(v: number): this {
    return this.fixed(4, (d) => d.setFloat32(0, v, true));
  }

  f64(v: number): this {
    return this.fixed(8, (d) => d.setFloat64(0, v, true));
  }

  varuint(v: number): this {
    let n = v;
    while (n >= 0x80) {
      this.raw((n % 0x80) | 0x80);
      n = Math.floor(n / 0x80);
    }
    return this.raw(n);
  }

  tag(index: number, type: number): this {
    return this.varuint(index * 16 + type);
  }

  crdt(part1: number, part2: number): this {
    return this.u8(part1).varuint(part2);
  }

  id(index: number, part1: number, part2: number): this {
    return this.tag(index, TAG.id).crdt(part1, part2);
  }

  bool(index: number, v: boolean): this {
    return this.tag(index, TAG.byte1).u8(v ? 1 : 0);
  }

  byte(index: number, v: number): this {
    return this.tag(index, TAG.byte1).u8(v);
  }

  int(index: number, v: number): this {
    return this.tag(index, TAG.byte4).u32(v);
  }

  float(index: number, v: number): this {
    return this.tag(index, TAG.byte4).f32(v);
  }

  double(index: number, v: number): this {
    return this.tag(index, TAG.byte8).f64(v);
  }

  sub(index: number, fill: (w: PageBytes) => unknown): this {
    const inner = new PageBytes();
    fill(inner);
    return this.tag(index, TAG.length4)
      .u32(inner.out.length)
      .raw(...inner.out);
  }

  string(index: number, s: string, format?: number): this {
    const bytes = new TextEncoder().encode(s);
    return this.sub(index, (w) => {
      w.varuint(bytes.length)
        .u8(1)
        .raw(...bytes);
      if (format !== undefined) w.int(2, format);
    });
  }

  lwwId(index: number, value: [number, number]): this {
    return this.sub(index, (w) => w.id(1, 0, 1).id(2, ...value));
  }

  lwwBool(index: number, value: boolean): this {
    return this.sub(index, (w) => w.id(1, 0, 1).bool(2, value));
  }

  lwwByte(index: number, value: number): this {
    return this.sub(index, (w) => w.id(1, 0, 1).byte(2, value));
  }

  lwwFloat(index: number, value: number): this {
    return this.sub(index, (w) => w.id(1, 0, 1).float(2, value));
  }

  lwwString(index: number, value: string): this {
    return this.sub(index, (w) => w.id(1, 0, 1).string(2, value));
  }

  /** A main block: its length, a zero, min and current version, its type, then its content. */
  block(type: number, version: number, fill: (w: PageBytes) => unknown): this {
    const inner = new PageBytes();
    fill(inner);
    return this.u32(inner.out.length)
      .u8(0)
      .u8(version)
      .u8(version)
      .u8(type)
      .raw(...inner.out);
  }

  get length(): number {
    return this.out.length;
  }

  bytes(): Uint8Array<ArrayBuffer> {
    return new Uint8Array(this.out);
  }
}

/** A page: the v6 header, then the blocks `fill` writes. */
export function pageBytes(fill: (w: PageBytes) => unknown): Uint8Array<ArrayBuffer> {
  const w = new PageBytes().text(V6_HEADER);
  fill(w);
  return w.bytes();
}
