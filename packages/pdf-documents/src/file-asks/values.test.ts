// The values a PDF writes, read as the engine reads them however they are damaged (docs/specs/035-pdf-documents/
// performance.md "What a file asks for").
import { describe, expect, it } from 'vitest';
import { isDict, isList, Name, numberOf, RawString, Ref, ValueReader, type Value } from './values';

const bytes = (text: string) => Uint8Array.from(text, (letter) => letter.charCodeAt(0));

/** A value as a plain one: a name as `/Name`, a reference as `R7`, a string as its bytes in brackets. */
const plain = (value: Value): unknown => {
  if (value instanceof Name) return `/${value.name}`;
  if (value instanceof Ref) return `R${value.object}`;
  if (value instanceof RawString) return `(${Buffer.from(value.bytes).toString('latin1')})`;
  if (isList(value)) return value.map(plain);
  if (isDict(value))
    return Object.fromEntries([...value].map(([key, entry]) => [key, plain(entry)]));
  return value;
};
const read = (text: string) => plain(new ValueReader(bytes(text)).value());

describe('a value of a PDF', () => {
  it.each([
    ['true', true],
    ['false', false],
    ['null', null],
    [' % said before\n 12', 12],
    ['-3 0 R', -3],
    ['3 0 R', 'R3'],
    ['3.9 0 R]', 'R3'],
    ['3 0 Rx', 3],
    ['3 0', 3],
    ['3 x', 3],
    ['/A#42c#zz', '/ABc#zz'],
    ['(a (b) \\) c) d', '(a (b) \\) c)'],
    ['(never closed', '(never closed)'],
    ['(ends in a slash\\', '(ends in a slash\\)'],
    ['<61 62>', '(61 62)'],
    ['<61', '(61)'],
  ])('is read from %s', (text, value) => {
    expect(read(text)).toEqual(value);
  });

  it.each(['', '  ', 'endobj', ']', '>', '>>', '}', ')'])('is null where "%s" stands', (text) => {
    expect(read(text)).toBeNull();
  });

  it.each([
    ['[1 word 2 >> 3]', [1, 2, 3]],
    ['[1 } 2]', [1, null, 2]],
    ['[1 [2', [1, [2]]],
    ['[1 2 endobj 3]', [1, 2]],
  ])('is the list %s, what is no value left out', (text, value) => {
    expect(read(text)).toEqual(value);
  });

  it.each([
    ['<< /A 1 2 /B 3 >>', { A: 1, B: 3 }],
    ['<< /A word /B 3 >>', { B: 3 }],
    ['<< word /B 3 >>', { B: 3 }],
    ['<< /A 1 /B >>', { A: 1 }],
    ['<< /A 1 /B', { A: 1 }],
    ['<< /A 1', { A: 1 }],
    ['<< /A 1 endobj /B 2 >>', { A: 1 }],
    ['<< /A 1 /B endobj /C 2 >>', { A: 1 }],
  ])('is the dictionary %s, as far as it can be read', (text, value) => {
    expect(read(text)).toEqual(value);
  });

  it('leaves the end of its object to whoever reads on', () => {
    for (const text of ['[1 endobj', '<< /A 1 endobj', '<< /A endobj']) {
      const reader = new ValueReader(bytes(text));
      reader.value();
      reader.skipSpace();
      expect(reader.word()).toBe('endobj');
    }
  });

  it('is null past the depth the engine reads', () => {
    const deepest = (text: string) => {
      let value = new ValueReader(bytes(text)).value();
      let depth = 0;
      for (; isList(value) || isDict(value); depth += 1)
        value = (isList(value) ? value[0] : value.get('A')) ?? null;
      return depth;
    };
    expect(deepest('['.repeat(500))).toBe(64);
    expect(deepest('<< /A '.repeat(500))).toBe(64);
  });
});

describe('a number of a PDF', () => {
  it.each([
    ['+3', 3],
    ['-.5', -0.5],
    ['1.2.3', 1.2],
    ['12abc', 12],
    ['-', 0],
    ['1e999', 0],
    ['abc', null],
    ['', null],
  ])('is read from "%s" as far as it is one', (word, number) => {
    expect(numberOf(word)).toBe(number);
  });
});
