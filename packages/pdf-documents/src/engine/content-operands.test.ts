// The operands of a content stream read further than their names.
import { describe, expect, it } from 'vitest';
import { nameWritten, shownIn, stringWritten, withoutEntries } from './content-operands';
import { operationsOf } from './content-operations';

const bytes = (text: string) => [...text].map((char) => char.charCodeAt(0));

describe('shownIn', () => {
  it('reads strings, their escapes and nesting, and the moves between them', () => {
    expect(shownIn('[(a\\(b\\)(c)\\101\\n) -120.5 <4142 4>]')).toEqual([
      bytes('a(b)(c)A\n'),
      -120.5,
      [0x41, 0x42, 0x40],
    ]);
    expect(shownIn('(one\\\r\ntwo)')).toEqual([bytes('onetwo')]);
  });
});

describe('withoutEntries', () => {
  const keys = new Set(['ActualText', 'Alt']);
  it('takes entries out with their values, whatever these are, and leaves the rest as written', () => {
    expect(
      withoutEntries(
        '/Span << /MCID 3 /ActualText (a >> \\) b) /Alt <</X [1 2]>> /Lang (en) >>',
        keys,
      ),
    ).toBe('/Span << /MCID 3   /Lang (en) >>');
  });
  it('does not take a value or an inner entry for one', () => {
    const operands = '/Span << /X /Alt /Y << /Alt (kept) >> >>';
    expect(withoutEntries(operands, keys)).toBe(operands);
  });
});

describe('nameWritten', () => {
  it.each(['Plain', 'with space', 'a#b', 'é\u00ff', 'naïve (1)', '日本'])(
    'is read back: %s',
    (name) => {
      const content = new Uint8Array(bytes(`${nameWritten(name)} Do`));
      expect([...operationsOf(content, new Set(['Do']))][0]!.names).toEqual([name]);
    },
  );
});

it('writes bytes as a string that is read back', () => {
  expect(shownIn(stringWritten([0, 40, 255]))).toEqual([[0, 40, 255]]);
});
