// A stream unpacked as the engine unpacks it (docs/specs/035-pdf-documents/performance.md "What a file asks for").
import { constants, deflateSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { PDF_SERVER_ASKS } from '../limits';
import { AskBudget, AsksTooMuch } from './budget';
import { unpack } from './unpack';
import { isDict, ValueReader, type Dict } from './values';

const bytes = (text: string) => Uint8Array.from(text, (letter) => letter.charCodeAt(0));
const dictOf = (written: string): Dict => {
  const value = new ValueReader(bytes(written)).value();
  if (!isDict(value)) throw new Error('no dictionary');
  return value;
};
const unpacked = (dict: string, packed: Uint8Array, most = 1_000_000) =>
  Buffer.from(
    unpack(
      packed,
      dictOf(dict),
      (value) => value,
      new AskBudget({ ...PDF_SERVER_ASKS, unpacked: most }, packed.length),
    ),
  ).toString('latin1');

/** `text` as LZW with a code for each letter alone, the codes growing as a reader's table does. */
function lzwLetters(text: string, early: number): Uint8Array {
  let bits = '';
  let width = 9;
  for (let at = 0; at < text.length; at += 1) {
    bits += text.charCodeAt(at).toString(2).padStart(width, '0');
    // The table gains an entry with every code but the first.
    const next = Math.min(258 + at, 4096);
    if (next + early >= 1 << width && width < 12) width += 1;
  }
  bits += (257).toString(2).padStart(width, '0');
  return Uint8Array.from(bits.match(/.{1,8}/g) ?? [], (byte) =>
    Number.parseInt(byte.padEnd(8, '0'), 2),
  );
}

describe('a stream unpacked', () => {
  it.each([
    ['run lengths', '<< /Filter /RunLengthDecode >>', '\u0002abc\u00f7d\u0080zz', 'abcdddddddddd'],
    ['hex digits', '<< /Filter /ASCIIHexDecode >>', '61 62 6>ff', 'ab`'],
    ['base 85', '<< /Filter [/ASCII85Decode] >>', '87cURD]i,"Ebo80~>', 'Hello World!'],
    [
      'LZW, as ISO 32000-1 7.4.4.2 has it',
      '<< /Filter [/AHx /LZWDecode] >>',
      '800B6050220C0C8501>',
      '-----A---B',
    ],
    ['a filter that is a picture’s own', '<< /Filter [/AHx /DCTDecode] >>', '6162>', 'ab'],
    ['no filter', '<< >>', 'as it is', 'as it is'],
  ])('reads %s', (_, dict, packed, plain) => {
    expect(unpacked(dict, bytes(packed))).toBe(plain);
  });

  it.each([
    ['zeroes in base 85', '<< /Filter /A85 >>', 'z', '\0\0\0\0'],
    ['a letter base 85 has not', '<< /Filter /A85 >>', '87cUR\n|D]i,"Ebo80', 'Hello World!'],
    ['a last group of base 85 cut short', '<< /Filter /A85 >>', '87cURDZ~>', 'Hello'],
    ['one letter of base 85 left over', '<< /Filter /A85 >>', '87cUR!', 'Hell'],
    ['a run cut off before its byte', '<< /Filter /RL >>', '\u0000a\u00ff', 'a\0\0'],
    ['a filter that is no name', '<< /Filter [(none) /AHx] >>', '6162>', 'ab'],
    ['a filter named for its key', '<< /Filter [/Crypt /AHx] >>', '6162>', 'ab'],
    ['a filter no reader has', '<< /Filter /constructor >>', '6162>', '6162>'],
  ])('reads past %s', (_, dict, packed, plain) => {
    expect(unpacked(dict, bytes(packed))).toBe(plain);
  });

  it.each([
    [1, '<< /Filter /LZW >>'],
    [0, '<< /Filter /LZW /DecodeParms << /EarlyChange 0 >> >>'],
  ])('reads LZW codes as they grow, until its table is full, changing %d early', (early, dict) => {
    const text = 'abcdefghij'.repeat(500);
    expect(unpacked(dict, lzwLetters(text, early))).toBe(text);
  });

  it('gives what came out before an LZW code that stands for nothing', () => {
    // Nine bits each: "a", then 300, which nothing has been written for.
    expect(unpacked('<< /Filter /LZW >>', Uint8Array.of(0x30, 0xcb, 0x00))).toBe('a');
    expect(unpacked('<< /Filter /LZW >>', Uint8Array.of(0x96, 0x00))).toBe('');
  });

  it('gives what came out before a stream broke or stopped short', () => {
    const whole = deflateSync(Buffer.from('some words '.repeat(5_000)));
    const cut = unpacked('<< /Filter /FlateDecode >>', new Uint8Array(whole.subarray(0, -20)));
    expect(cut.startsWith('some words some')).toBe(true);
    const broken = Buffer.concat([
      deflateSync(Buffer.from('whole')),
      Buffer.from('junk behind it'),
    ]);
    expect(unpacked('<< /Filter /FlateDecode >>', new Uint8Array(broken))).toBe('whole');
    // A block of the reserved type behind a flushed one: an error with the words still in hand.
    const flushed = deflateSync(Buffer.from('held words'), { finishFlush: constants.Z_SYNC_FLUSH });
    const spoilt = Buffer.concat([flushed, Buffer.of(0x07)]);
    expect(unpacked('<< /Filter /FlateDecode >>', new Uint8Array(spoilt))).toBe('held words');
  });

  it('undoes a predictor, of PNG and of TIFF', () => {
    const packed = (rows: readonly number[]) => new Uint8Array(deflateSync(Uint8Array.from(rows)));
    const parms = (predictor: number) =>
      `<< /Filter /FlateDecode /DecodeParms << /Predictor ${predictor} /Columns 3 >> >>`;
    expect(unpacked(parms(12), packed([0, 97, 98, 99, 2, 1, 1, 1, 1, 97, 1, 1]))).toBe('abcbcdabc');
    expect(unpacked(parms(15), packed([3, 97, 50, 50, 4, 1, 1, 1]))).toHaveLength(6);
    expect(unpacked(parms(2), packed([97, 1, 1, 98, 1, 1]))).toBe('abcbcd');
  });

  it('undoes a predictor that takes the nearest of its neighbours', () => {
    // Each row the filter "Paeth": the byte left, above, or above and left, whichever the three point at.
    const rows = [0, 10, 20, 30, 4, 1, 1, 1, 0, 50, 10, 60, 4, 1, 1, 1, 9, 1, 2, 3];
    const packed = new Uint8Array(deflateSync(Uint8Array.from(rows)));
    const dict =
      '<< /Filter [/Fl] /DecodeParms [<< /Predictor 15 /Columns 3 /Colors 1 /BitsPerComponent 8 >>] >>';
    expect([...Buffer.from(unpacked(dict, packed), 'latin1')]).toEqual([
      10, 20, 30, 11, 21, 31, 50, 10, 60, 51, 11, 61, 1, 2, 3,
    ]);
    const odd = '<< /Filter /Fl /DecodeParms << /Predictor 12 /Columns 0 /Colors (x) >> >>';
    expect(unpacked(odd, new Uint8Array(deflateSync(Uint8Array.of(0, 97, 2, 1))))).toBe('ab');
  });

  it('stops at the ceiling, however few bytes it was packed in', () => {
    const bomb = new Uint8Array(deflateSync(Buffer.alloc(5_000_000)));
    expect(() => unpacked('<< /Filter /FlateDecode >>', bomb, 100_000)).toThrow(AsksTooMuch);
    const twice = new Uint8Array(deflateSync(bomb));
    expect(() => unpacked('<< /Filter [/Fl /Fl] >>', twice, 100_000)).toThrow(AsksTooMuch);
  });
});
