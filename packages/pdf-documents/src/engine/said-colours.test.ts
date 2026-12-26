import { describe, expect, it } from 'vitest';
import { saidColours } from './said-colours';

// saving.md "A page written anew": a colour set before any space is the grey its first number says.

const said = (content: string): string | null => {
  const written = saidColours(new TextEncoder().encode(content));
  return written && new TextDecoder().decode(written);
};

describe('saidColours', () => {
  it('says a colour set before any space as a grey, to fill and to stroke with', () => {
    expect(said('0.9 0.2 0.2 scn f')).toBe('0.9 g f');
    expect(said('.5 sc 0.25 0 0 1 SCN 1 SC B')).toBe('0.5 g 0.25 G 1 G B');
  });

  it('leaves a colour whose space is named, or that a device operator set', () => {
    expect(said('/C cs 1 0 0 scn /C CS 1 0 0 SCN B')).toBeNull();
    expect(said('1 0 0 rg 0 1 0 sc 0 G 1 SC B')).toBeNull();
  });

  it('knows each side by itself, and forgets a space with the state it was named in', () => {
    expect(said('1 0 0 rg 0.3 0 0 SCN 0 1 0 sc B')).toBe('1 0 0 rg 0.3 G 0 1 0 sc B');
    expect(said('q /C cs 1 0 scn f Q 0.4 0 scn f')).toBe('q /C cs 1 0 scn f Q 0.4 g f');
  });

  it('leaves a pattern, whose name says all', () => {
    expect(said('/P scn f')).toBeNull();
  });
});
