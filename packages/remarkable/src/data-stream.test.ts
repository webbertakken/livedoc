import { describe, expect, it } from 'vitest';
import { DataStream, readOr, RmFormatError, TAG } from './data-stream';

const stream = (...bytes: number[]) => new DataStream(new Uint8Array(bytes));

describe('DataStream', () => {
  it('reads little-endian integers and floats', () => {
    const buf = new Uint8Array(19);
    const view = new DataView(buf.buffer);
    view.setUint8(0, 0xfe);
    view.setUint16(1, 0xbeef, true);
    view.setUint32(3, 0xdeadbeef, true);
    view.setFloat32(7, 1.5, true);
    view.setFloat64(11, -2.25, true);
    const d = new DataStream(buf);
    expect(d.uint8()).toBe(0xfe);
    expect(d.uint16()).toBe(0xbeef);
    expect(d.uint32()).toBe(0xdeadbeef);
    expect(d.float32()).toBe(1.5);
    expect(d.float64()).toBe(-2.25);
    expect(d.position).toBe(19);
    expect(d.remaining).toBe(0);
  });

  it('reads a bool as any non-zero byte', () => {
    const d = stream(0, 1, 2);
    expect([d.bool(), d.bool(), d.bool()]).toEqual([false, true, true]);
  });

  it('reads varuints past 32 bits without overflow', () => {
    // 0xfffffffffffe, the anchor counter for "top of the page".
    const d = stream(0xfe, 0xff, 0xff, 0xff, 0xff, 0xff, 0x3f);
    expect(d.varuint()).toBe(0xfffffffffffe);
    expect(stream(0x7f).varuint()).toBe(127);
    expect(stream(0x80, 0x01).varuint()).toBe(128);
  });

  it('refuses a varuint wider than a safe integer', () => {
    expect(() => stream(0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0x01).varuint()).toThrow(
      RmFormatError,
    );
  });

  it('reads a CRDT id as a byte then a varuint', () => {
    expect(stream(2, 0x90, 0x01).crdtId()).toEqual({ part1: 2, part2: 144 });
  });

  it('refuses to read past its end', () => {
    expect(() => stream(1).uint16()).toThrow(RmFormatError);
    expect(() => stream().uint8()).toThrow('end of data');
    expect(() => stream(1, 2).bytes(3)).toThrow(RmFormatError);
    expect(() => stream(1, 2).bytes(-1)).toThrow(RmFormatError);
  });

  it('reads and peeks tags', () => {
    // index 2, type Length4 (0xC): (2 << 4) | 0xC
    const d = stream(0x2c, 0x1f);
    expect(d.peekTag(2, TAG.length4)).toBe(true);
    expect(d.peekTag(3, TAG.length4)).toBe(false);
    expect(d.position).toBe(0);
    d.tag(2, TAG.length4);
    expect(d.peekTag(1, TAG.id)).toBe(true);
    d.tag(1, TAG.id);
    expect(d.peekTag(1, TAG.id)).toBe(false);
  });

  it('refuses a tag of another index or type, and rewinds', () => {
    const d = stream(0x2c);
    expect(() => d.tag(3, TAG.length4)).toThrow('expected index 3');
    expect(d.position).toBe(0);
    expect(() => d.tag(2, TAG.byte4)).toThrow('expected tag type');
    expect(d.position).toBe(0);
  });

  it('refuses a tag type it does not know', () => {
    const bad = stream(0x13);
    expect(() => bad.tag(1, TAG.byte1)).toThrow('bad tag type');
    expect(bad.position).toBe(0);
    expect(stream(0x13).peekTag(1, TAG.byte1)).toBe(false);
  });

  it('seeks within its bytes only', () => {
    const d = stream(1, 2, 3);
    d.seek(2);
    expect(d.uint8()).toBe(3);
    expect(() => d.seek(4)).toThrow(RmFormatError);
    expect(() => d.seek(-1)).toThrow(RmFormatError);
  });
});

describe('readOr', () => {
  it('answers the read, or what a format error makes of it', () => {
    expect(
      readOr(
        () => 1,
        () => 2,
      ),
    ).toBe(1);
    expect(
      readOr(
        () => {
          throw new RmFormatError('bad');
        },
        (err) => err.message,
      ),
    ).toBe('bad');
  });

  it('lets any other error go on up', () => {
    expect(() =>
      readOr(
        () => {
          throw new TypeError('bug');
        },
        () => 0,
      ),
    ).toThrow(TypeError);
  });
});
