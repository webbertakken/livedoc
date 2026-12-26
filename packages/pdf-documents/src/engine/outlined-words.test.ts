import { describe, expect, it } from 'vitest';
import { outlinedWords } from './outlined-words';

// saving.md "A page written anew": words outlined on a scaled part of the page, set where the page's own matrix stands.

const set = (content: string): string | null => {
  const written = outlinedWords(new TextEncoder().encode(content));
  return written && new TextDecoder().decode(written);
};

describe('outlinedWords', () => {
  it('sets them by the page’s own matrix, their line as wide as it is drawn, and the state after them as before', () => {
    expect(set('q 0.5 0 0 0.5 10 0 cm 8 w BT 1 Tr (a) Tj ET S Q')).toBe(
      'q 0.5 0 0 0.5 10 0 cm 8 w 2 0 0 2 -20 0 cm 4 w BT 0.5 0 0 0.5 10 0 Tm 1 Tr (a) Tj ET 0.5 0 0 0.5 10 0 cm 8 w S Q',
    );
  });

  it('moves each text matrix, width and dashes said within them', () => {
    expect(set('2 0 0 2 0 0 cm [3 1] 2 d BT 5 Tr 1 0 0 1 7 8 Tm 3 w [4] 0 d (a) Tj ET')).toBe(
      '2 0 0 2 0 0 cm [3 1] 2 d 0.5 0 0 0.5 0 0 cm 2 w [6 2] 4 d BT 2 0 0 2 0 0 Tm 5 Tr 2 0 0 2 14 16 Tm 6 w [8] 0 d (a) Tj ET 2 0 0 2 0 0 cm 3 w [4] 0 d',
    );
  });

  it('knows a mode set before the text object, and one a state kept', () => {
    expect(set('2 0 0 2 0 0 cm 2 Tr q 0 Tr Q BT (a) Tj ET')).toContain('BT 2 0 0 2 0 0 Tm (a) Tj');
  });

  it('leaves words that are filled, moved or turned alone, and a matrix nothing undoes', () => {
    expect(set('2 0 0 2 0 0 cm BT 0 Tr (a) Tj ET')).toBeNull();
    expect(set('2 0 0 2 0 0 cm BT 1 Tr ET BT 0 Tr (a) Tj')).toBeNull();
    expect(set('0 1 -1 0 30 40 cm BT 1 Tr (a) Tj ET')).toBeNull();
    expect(set('0 0 0 0 1 1 cm BT 1 Tr (a) Tj ET')).toBeNull();
    expect(set('2 0 cm BT 1 Tr (a) Tj ET')).toBeNull();
  });
});
