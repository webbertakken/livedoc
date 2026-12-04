import { describe, expect, it } from 'vitest';
import { drawnString } from './capture-style';

describe('drawnString', () => {
  it('reads one plain string, in either quote', () => {
    expect(drawnString('"12"')).toBe('12');
    expect(drawnString(" 'a\"b' ")).toBe('a"b');
  });

  it('reads escapes: a character, a code point and its space, and U+FFFD where CSS puts it', () => {
    expect(drawnString('"\\"\\\\\\31 2"')).toBe('"\\12');
    expect(drawnString('"\\0 \\D800\\110000"')).toBe('\ufffd\ufffd\ufffd');
  });

  it('draws nothing for none, normal, an empty string or anything not one string', () => {
    for (const content of ['none', 'normal', '""', 'counter(note)', '"a" "b"', '"open', 'attr(x)'])
      expect(drawnString(content)).toBeNull();
  });
});
