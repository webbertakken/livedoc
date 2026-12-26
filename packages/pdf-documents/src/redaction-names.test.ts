// redaction-and-protection.md "Names that repeat the words".
import { describe, expect, it } from 'vitest';
import { RedactedNames } from './redaction-names';

const taken = (...phrases: string[]) => RedactedNames.phrases(phrases);

describe('RedactedNames.without', () => {
  it.each([
    ['the words as they were', 'About SECRET plans', 'SECRET', 'About  plans'],
    ['other capitals', 'About Secretword', 'SECRETWORD', 'About '],
    ['other spaces', 'The secret  word here', 'SECRET WORD', 'The  here'],
    ['no space at all', 'The secretword here', 'SECRET WORD', 'The  here'],
    ['soft hyphens', 'The sec\u00adret\u00adword', 'SECRETWORD', 'The '],
    ['a number before the words marked', 'Secretword plan', '3. SECRETWORD', ' plan'],
    ['accents set apart', 'Cafe\u0301 Rene\u0301', 'CAFÉ RENÉ', ''],
    ['wide and joined letters', 'the ﬁle', 'FILE', 'the '],
  ])('takes out %s', (_, name, phrase, left) => {
    expect(RedactedNames.without(name, taken(phrase))).toBe(left);
  });

  it('leaves a short word within another that is written otherwise', () => {
    expect(RedactedNames.without('Annual report', taken('ANN'))).toBe('Annual report');
    expect(RedactedNames.without('Secretwords', taken('SECRETWORD'))).toBe('s');
  });

  it('takes the longest first, so nothing of it is left behind', () => {
    expect(RedactedNames.without('Ann Lee', taken('Ann', 'Ann Lee'))).toBe('');
  });

  it('leaves what is shorter than any word worth taking', () => {
    expect(RedactedNames.without('Plan A', taken('A', '1.'))).toBe('Plan A');
  });
});

describe('RedactedNames.isRepeated', () => {
  const heading = taken('3. SECRETWORD and what it means');
  it.each([
    ['Secretword', true],
    ['3 Secretword', true],
    ['12.4 what it means', true],
    ['secret', false],
    ['it', false],
    ['Appendix', false],
  ])('%s: %s', (name, repeated) => {
    expect(RedactedNames.isRepeated(name, heading)).toBe(repeated);
  });
});

describe('RedactedNames.saysNothing', () => {
  it('is so where no letter is left, or no digit of a name that was a number', () => {
    expect(RedactedNames.saysNothing('3. ', '3. SECRETWORD')).toBe(true);
    expect(RedactedNames.saysNothing('About ', 'About SECRETWORD')).toBe(false);
    expect(RedactedNames.saysNothing('-', '2024')).toBe(true);
    expect(RedactedNames.saysNothing('20', '2024')).toBe(false);
  });
});
