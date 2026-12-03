import { describe, expect, it } from 'vitest';
import { RmFormatError } from './data-stream';
import { TaggedReader } from './tagged-reader';
import { PageBytes } from './testing/page-bytes';

const reader = (fill: (w: PageBytes) => unknown) => {
  const w = new PageBytes();
  fill(w);
  return new TaggedReader(w.bytes());
};

describe('TaggedReader', () => {
  it('reads tagged values', () => {
    const r = reader((w) =>
      w.id(1, 2, 300).bool(2, true).byte(3, 9).int(4, 70000).float(5, 0.5).double(6, 1.25),
    );
    expect(r.id(1)).toEqual({ part1: 2, part2: 300 });
    expect(r.bool(2)).toBe(true);
    expect(r.byte(3)).toBe(9);
    expect(r.int(4)).toBe(70000);
    expect(r.float(5)).toBe(0.5);
    expect(r.double(6)).toBe(1.25);
  });

  it('reads an optional int only when its tag is next', () => {
    const r = reader((w) => w.int(2, 5));
    expect(r.intOptional(3)).toBeUndefined();
    expect(r.intOptional(2)).toBe(5);
  });

  it('unpacks a colour stored BGRA into RGBA', () => {
    const r = reader((w) => w.int(8, 0x80112233));
    expect(r.colourOptional(7)).toBeUndefined();
    expect(r.colourOptional(8)).toEqual([0x11, 0x22, 0x33, 0x80]);
  });

  it('reads last-write-wins values', () => {
    const r = reader((w) =>
      w.lwwId(1, [0, 11]).lwwBool(2, false).lwwByte(3, 4).lwwFloat(4, 2.5).lwwString(5, 'Layer 1'),
    );
    expect(r.lwwId(1).value).toEqual({ part1: 0, part2: 11 });
    expect(r.lwwBool(2)).toEqual({ timestamp: { part1: 0, part2: 1 }, value: false });
    expect(r.lwwByte(3).value).toBe(4);
    expect(r.lwwFloat(4).value).toBe(2.5);
    expect(r.lwwString(5).value).toBe('Layer 1');
  });

  it('reads strings as UTF-8, with a format code when one follows', () => {
    const r = reader((w) => w.string(1, 'café').string(2, '', 1).int(2, 99));
    expect(r.string(1)).toBe('café');
    expect(r.stringWithFormat(2)).toEqual({ text: '', format: 1 });
    // The int after the subblock is not taken for its format.
    expect(r.int(2)).toBe(99);
  });

  it('refuses a string longer than its subblock', () => {
    const r = reader((w) => w.sub(1, (s) => s.varuint(9).u8(1).text('ab')));
    expect(() => r.string(1)).toThrow(RmFormatError);
  });

  it('reads an int pair', () => {
    expect(reader((w) => w.sub(5, (s) => s.u32(1620).u32(2160))).intPair(5)).toEqual([1620, 2160]);
  });

  it('passes over what a subblock holds past what was read', () => {
    const r = reader((w) => w.sub(1, (s) => s.u8(7).u8(8).u8(9)).int(2, 1));
    expect(r.subblock(1, () => r.data.uint8())).toBe(7);
    expect(r.int(2)).toBe(1);
  });

  it('refuses a read past a subblock, or a subblock past the data', () => {
    const over = reader((w) => w.sub(1, (s) => s.u8(7)).u8(0));
    expect(() => over.subblock(1, () => over.data.uint16())).toThrow('read past the end');
    const long = reader((w) => w.tag(1, 0xc).u32(50).u8(1));
    expect(() => long.subblock(1, () => 0)).toThrow('past the end');
  });

  it('finds a subblock only inside the main block', () => {
    const r = reader((w) => w.sub(6, (s) => s.u8(1)));
    expect(r.hasSubblock(6)).toBe(true);
    expect(r.remainingInBlock()).toBe(0);
    r.block = { offset: 0, size: 0, type: 5, version: 2 };
    expect(r.hasSubblock(6)).toBe(false);
    r.block = { offset: 0, size: 6, type: 5, version: 2 };
    expect(r.hasSubblock(6)).toBe(true);
    expect(r.remainingInBlock()).toBe(6);
  });
});
