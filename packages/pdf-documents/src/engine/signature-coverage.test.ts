// signing.md "The signatures panel": A signature covers everything but itself. The bytes its range leaves out are its
// own `/Contents` and nothing more, in a signed dictionary that holds the range once; anything else covers nothing
// that can be said, and is never intact.
import { beforeAll, describe, expect, it } from 'vitest';
import type { PdfEngine } from '../engine-contract';
import {
  readerWasm,
  signaturesPdf,
  signedPdf,
  signedThenMarkedPdf,
  twiceSignedPdf,
} from '../testing/fixtures';
import {
  CHANGED_WORDS,
  lastRange,
  numberOf,
  objectIn,
  revised,
  wrapped,
} from '../testing/signed-and-changed';
import { createPdfEngine } from './index';
import { signatureCoverage } from './signature-coverage';

let engine: PdfEngine;
let signed: Uint8Array<ArrayBuffer>;

beforeAll(async () => {
  engine = await createPdfEngine({ wasm: readerWasm() });
  signed = await signedPdf();
});

const signaturesOf = async (file: Uint8Array<ArrayBuffer>) => {
  const opened = await engine.open(file.slice());
  if (!opened.ok) throw new Error('the file did not open');
  return engine.signatures();
};

const latin = (file: Uint8Array) => Buffer.from(file).toString('latin1');
const bytesOf = (text: string) => new Uint8Array(Buffer.from(text, 'latin1'));

/** The signed fixture with the end of the gap its range leaves out written as `end`, the signed bytes as they are. */
function gapEnding(end: string, file = signed): Uint8Array<ArrayBuffer> {
  const { second } = lastRange(file);
  const text = latin(file);
  // The signature's bytes are followed by noughts to spare: what takes their place leaves the signature whole.
  const taken = text.slice(second - end.length, second);
  if (!/^0+>$/.test(taken)) throw new Error('no noughts to spare');
  return bytesOf(text.slice(0, second - end.length) + end + text.slice(second));
}

const rangeOf = (file: Uint8Array) => {
  const { start, first, second, last } = lastRange(file);
  return [start, first, second, last] as const;
};

const UNCHECKED = { check: 'unchecked', covers: 'unknown', signedBytes: null };

describe('a signature that covers everything but itself', () => {
  it('is intact as signed, with white space among its digits too', async () => {
    expect(await signaturesOf(signed)).toMatchObject([
      { check: 'intact', covers: 'whole-file', signedBytes: signed.length, reason: 'I approve' },
    ]);
    // White space takes the place of two noughts: the same bytes but one, and that one never read.
    const spaced = gapEnding('00 \n 00>');
    expect(await signaturesOf(spaced)).toMatchObject([{ check: 'intact', covers: 'whole-file' }]);
  });

  it('says where its two runs lie, and what its own dictionary says', () => {
    const [, first, second, last] = rangeOf(signed);
    expect(signatureCoverage([0, first, second, last], signed)).toMatchObject({
      first,
      second,
      signedBytes: signed.length,
      encoding: 'ETSI.CAdES.detached',
      time: 'D:20261121140203Z',
      reason: 'I approve',
      permission: 0,
    });
  });
});

describe('a signature that leaves out more than itself', () => {
  it('can’t be checked where other words were put between its two runs', async () => {
    const file = wrapped(signed, numberOf(signed, /54686520/));
    expect(await signaturesOf(file)).toMatchObject([UNCHECKED]);
    expect(JSON.stringify(await engine.pageText(0))).toContain(CHANGED_WORDS);
    expect(await engine.laterChanges(0)).toBeNull();
    expect(await engine.checkSignature(0)).toBe('unchecked');
  });

  it.each([
    ['a comment', '>%a word\n'],
    ['a space', '> '],
    ['a second byte range', '>/ByteRange [0 1 2 3]\n'],
    ['a second signature', '>/Contents <00>\n'],
    ['another key', '>/Reason (Something else)\n'],
    ['a second dictionary', '>>>\nendobj\n99 0 obj\n<< /Other <00>\n'],
  ])('can’t be checked with %s in the gap', async (_what, end) => {
    expect(signatureCoverage(rangeOf(signed), gapEnding(end))).toBeNull();
  });

  it.each([
    ['a comment', '>%a word\n'],
    ['a space', '> '],
    ['another key', '>/Reason (Something else)\n'],
  ])('is not intact on the panel with %s in the gap', async (_what, end) => {
    expect(await signaturesOf(gapEnding(end))).toMatchObject([UNCHECKED]);
  });

  it('can’t be checked where the second run begins inside its bytes, or past them', () => {
    const [start, first, second, last] = rangeOf(signed);
    expect(signatureCoverage([start, first, second - 100, last + 100], signed)).toBeNull();
    expect(signatureCoverage([start, first, second + 1, last - 1], signed)).toBeNull();
    expect(signatureCoverage([start, first + 1, second, last], signed)).toBeNull();
    expect(signatureCoverage([start, first - 1, second, last], signed)).toBeNull();
  });

  it('can’t be checked where its bytes are none, or no hexadecimal string', () => {
    const [start, first, second, last] = rangeOf(signed);
    const text = latin(signed);
    const holding = (gap: string) =>
      signatureCoverage(
        [start, first, second, last],
        bytesOf(text.slice(0, first) + gap + text.slice(second)),
      );
    const length = second - first;
    expect(holding(`<${' '.repeat(length - 2)}>`)).toBeNull();
    expect(holding(`<${'0G'.repeat(length / 2 - 1)}>`)).toBeNull();
    expect(holding(`(${'00'.repeat(length / 2 - 1)})`)).toBeNull();
    expect(holding(`<${'00'.repeat(length / 2 - 1)}0`)).toBeNull();
    expect(holding(`<${'00'.repeat(length / 2 - 1)}>`)).not.toBeNull();
  });

  it('can’t be checked where the bytes checked are not those left out', () => {
    expect(signatureCoverage(rangeOf(signed), signed, Uint8Array.of(1, 2, 3))).toBeNull();
  });

  it('can’t be checked for a range that is not two runs in order inside the file', () => {
    const [, first, second, last] = rangeOf(signed);
    for (const range of [
      [],
      [0, first, second],
      [0, first, second, last, 5],
      [1, first, second, last],
      [0, 0, second, last],
      [0, second, first, last],
      [0, first, second, last + 1],
      [0, first, -second, last],
      [0, first, second + 0.5, last - 0.5],
      [0, first, second, Number.NaN],
      [0, first, second, 0],
    ])
      expect(signatureCoverage(range, signed)).toBeNull();
  });

  it('can’t be checked where its dictionary names the range twice', () => {
    const { at, text } = lastRange(signed);
    const twice = latin(signed).slice(0, at) + text + latin(signed).slice(at);
    // The range moves with the bytes written before it.
    const moved = bytesOf(twice);
    const [, first, second, last] = rangeOf(signed);
    const range = [0, first + text.length, second + text.length, last];
    expect(signatureCoverage(range, moved)).toBeNull();
  });

  it('is judged by itself: the other signature of the file stays intact', async () => {
    const twice = await twiceSignedPdf();
    const file = wrapped(twice, numberOf(twice, /54686520/));
    expect(await signaturesOf(file)).toMatchObject([
      { check: 'intact', covers: 'earlier-state', reason: 'I approve' },
      UNCHECKED,
    ]);
    // What came after the honest one is not vouched for either.
    expect(await engine.laterChanges(0)).toMatchObject({ other: true });
  });
});

describe('what a signature says of itself', () => {
  it('is read from its signed dictionary, never from a later copy of it', async () => {
    const number = numberOf(signed, /\/ByteRange/);
    const copy = objectIn(signed, number)
      .replace('(I approve)', '(I agree to everything)')
      .replace('D:20261121140203Z', 'D:20200101000000Z');
    const file = revised(signed, { objects: [[number, copy]] });
    expect(await signaturesOf(file)).toMatchObject([
      { covers: 'earlier-state', reason: 'I approve', time: 'D:20261121140203Z' },
    ]);
    expect(await engine.laterChanges(0)).toMatchObject({ other: true });
  });

  it('is what the reader hands over where its coverage can’t be said', async () => {
    expect(await signaturesOf(signaturesPdf())).toMatchObject([
      { ...UNCHECKED, reason: 'Certified', certifies: 'fields' },
      UNCHECKED,
    ]);
  });

  it('stays as it was once the file was added to', async () => {
    expect(await signaturesOf(await signedThenMarkedPdf())).toMatchObject([
      { check: 'intact', covers: 'earlier-state', reason: 'I approve' },
    ]);
  });
});
