// Every object a file holds, wherever and however often it is written (docs/specs/035-pdf-documents/performance.md
// "What a file asks for").
import { describe, expect, it } from 'vitest';
import { PDF_SERVER_ASKS } from '../limits';
import { stream } from '../testing/fixtures';
import { AskBudget, AsksTooMuch } from './budget';
import { FileObjects } from './objects';
import { Ref } from './values';

const objectsOf = (text: string, unpacked = PDF_SERVER_ASKS.unpacked) => {
  const bytes = Uint8Array.from(text, (letter) => letter.charCodeAt(0));
  return new FileObjects(bytes, new AskBudget({ ...PDF_SERVER_ASKS, unpacked }, bytes.length));
};
const packed = (file: FileObjects, object: number) =>
  file.writings(object).map((written) => Buffer.from(written.packed ?? 'none').toString('latin1'));

describe('the objects of a file', () => {
  it.each([
    ['with a comment between its words', '5 % five\n0 % none\nobj 7', 5],
    ['with a word on either side', 'x 5 0 obj 7', 5],
  ])('are found by a header %s', (_, text, number) => {
    const file = objectsOf(text);
    expect([...file.numbers()]).toContain(number);
    expect(file.writings(number)[0]?.value).toBe(7);
  });

  it.each(['obj 7', ' obj 7', ' 0 obj 7', 'x obj 7', '5 x obj 7', 'x 0 obj 7', '5 0obj 7'])(
    'are none where "%s" stands',
    (text) => {
      expect([...objectsOf(text).numbers()]).toEqual([]);
    },
  );

  it('are each writing of a number, the last where one is enough', () => {
    const file = objectsOf('5 0 obj 1 endobj 5 0 obj 2 endobj 5 0 obj 3 endobj');
    expect(file.rewritten).toBe(true);
    expect(file.every(new Ref(5))).toEqual([1, 2, 3]);
    expect(file.one(new Ref(5))).toBe(3);
  });

  it('are followed through references, and are nothing where those go round or lead nowhere', () => {
    const file = objectsOf('5 0 obj 6 0 R endobj 6 0 obj 1 endobj 7 0 obj 7 0 R endobj');
    expect(file.every(new Ref(5))).toEqual([1]);
    expect(file.one(new Ref(7))).toBeUndefined();
    expect(file.every(new Ref(7))).toEqual([null]);
    expect(file.one(new Ref(8))).toBeUndefined();
    expect(file.every(new Ref(8))).toEqual([]);
  });
});

describe('the bytes of a stream', () => {
  const streamOf = (length: string, more = '') =>
    objectsOf(`5 0 obj << /Length ${length} >> stream\r\nabc endstream endstream endobj ${more}`);

  it.each([
    ['its length says', '10', '', 'abc endstream '],
    ['its end stands, past a length too short', '1', '', 'abc '],
    ['its end stands, past a length that is none', '/None', '', 'abc '],
    [
      'the longest length written elsewhere',
      '6 0 R',
      '6 0 obj 10 endobj 6 0 obj 1',
      'abc endstream ',
    ],
    ['its end stands, past a length that is no number', '6 0 R', '6 0 obj /None', 'abc '],
    ['its end stands, past a length written nowhere', '6 0 R', '', 'abc '],
  ])('go as far as %s', (_, length, more, held) => {
    expect(packed(streamOf(length, more), 5)).toEqual([held]);
  });

  it('go to the end of a file that never ends them', () => {
    expect(packed(objectsOf('5 0 obj << >> stream\nabc'), 5)).toEqual(['abc']);
    expect(packed(objectsOf('5 0 obj << >> stream'), 5)).toEqual(['']);
    expect(objectsOf('5 0 obj 1').unpacked({ value: 1, packed: null })).toHaveLength(0);
  });
});

describe('an object stream', () => {
  const held = (dict: string, body: string) => {
    const file = objectsOf(`5 0 obj ${stream(`/Type /ObjStm ${dict}`, body)} endobj`);
    file.writings(5).forEach((one) => file.hold(one));
    return file;
  };

  it('holds the objects it lists, as far as its list can be read', () => {
    const file = held('/N 9 /First 12', '6 0 x 0 7 2 1 (two)');
    expect([...file.numbers()]).toEqual([5, 6, 7]);
    expect(file.one(new Ref(6))).toBe(1);
  });

  it.each(['/N 1', '/First 4', '/N (1) /First 4'])(
    'holds nothing where it says only %s',
    (dict) => {
      expect([...held(dict, '6 0 1').numbers()]).toEqual([5]);
    },
  );

  it('gives no stream its length, as to the engine', () => {
    const file = objectsOf(
      `5 0 obj ${stream('/Type /ObjStm /N 1 /First 4', '6 0 14')} endobj 7 0 obj << /Length 6 0 R >> stream\nabc endstream endstream`,
    );
    file.writings(5).forEach((one) => file.hold(one));
    expect(file.one(new Ref(6))).toBe(14);
    expect(packed(file, 7)).toEqual(['abc ']);
  });
});

describe('objects written over one another', () => {
  // Each opens a list that never closes, so each is read to the end of the file.
  const overlapping = Array.from({ length: 1_000 }, (_, at) => `${at + 10} 0 obj [ `).join('');
  const readAll = (text: string) => {
    const file = objectsOf(text, 1_000);
    for (const number of file.numbers()) file.writings(number);
  };

  it('are read no more than so often', () => {
    expect(() => readAll(overlapping)).toThrow(AsksTooMuch);
  });

  it('are read no more often for a stream that says it is endless', () => {
    const endless = `5 0 obj << /Length 1${'0'.repeat(300)} >> stream\nabc endstream endobj `;
    expect(() => readAll(endless + overlapping)).toThrow(AsksTooMuch);
  });
});
