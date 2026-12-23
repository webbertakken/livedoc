import { describe, expect, it } from 'vitest';
import type { PageMatrix } from '../engine-contract';
import { wholeStates, type StateEntries, type StatesHeld } from './whole-states';

// saving.md "A page written anew": each graphics state a page names made whole, read here over states of plain text.

type Named = { readonly sets: Record<string, string>; readonly says?: string };

/** States by name; a value that starts with "mask" is a soft mask. What is made is named by all it sets. */
function held(states: Record<string, Named>): StatesHeld<string> {
  return {
    entries: (name) => (states[name] ? new Map(Object.entries(states[name].sets)) : null),
    operators: (name) => states[name]?.says ?? '',
    value: (_, operand) => operand,
    isMask: (value) => value.startsWith('mask'),
    placed: (mask, matrix: PageMatrix) => `${mask}@${matrix.join(',')}`,
    named: (entries: StateEntries<string>) =>
      [...entries].map(([key, value]) => `${key}:${value}`).join('+'),
  };
}

const whole = (content: string, states: Record<string, Named>): string | null => {
  const written = wholeStates(new TextEncoder().encode(content), held(states));
  return written && new TextDecoder().decode(written);
};

const HALF = { sets: { ca: '.5' } };
const DARKEN = { sets: { BM: 'Darken' } };

describe('wholeStates', () => {
  it('gives a state all that is in force where it is named', () => {
    expect(whole('/A gs f /B gs f', { A: HALF, B: DARKEN })).toBe('/A gs f /ca:.5+BM:Darken gs f');
  });

  it('leaves states that are whole as they stand, and names the page has none by', () => {
    expect(
      whole('/A gs f /A gs f q /B gs f Q /None gs', { A: HALF, B: { sets: { ca: '1' } } }),
    ).toBe(null);
  });

  it('forgets a state with the graphics state it was set in', () => {
    expect(whole('q /A gs f Q /B gs f', { A: HALF, B: DARKEN })).toBeNull();
    expect(whole('/A gs q /B gs f Q /B gs Q Q', { A: HALF, B: DARKEN })).toBe(
      '/A gs q /ca:.5+BM:Darken gs f Q /ca:.5+BM:Darken gs Q Q',
    );
  });

  it('says a line’s width and dashes as operators, before what else the state sets', () => {
    const states = { A: { ...HALF, says: '8 w ' }, W: { sets: {}, says: '2 w ' } };
    expect(whole('/A gs S', states)).toBe('8 w /ca:.5 gs S');
    expect(whole('/W gs S', states)).toBe('2 w  S');
  });

  it('keeps a miter limit and a rendering intent in a state, but not what a page starts with', () => {
    expect(whole('2 M S 10 M S', {})).toBe('/ML:2 gs S /ML:10 gs S');
    expect(whole('/Perceptual ri f', {})).toBe('/RI:/Perceptual gs f');
    expect(whole('10 M /RelativeColorimetric ri S', {})).toBeNull();
  });

  it('sets a soft mask where the page’s own matrix stands, wherever it is named', () => {
    const states = { M: { sets: { SMask: 'mask' } }, A: HALF };
    expect(whole('/M gs f', states)).toBeNull();
    expect(whole('q 1 0 0 1 10 20 cm 2 0 0 2 0 0 cm /M gs f Q', states)).toBe(
      'q 1 0 0 1 10 20 cm 2 0 0 2 0 0 cm 0.5 0 0 0.5 -5 -10 cm /SMask:mask@2,0,0,2,10,20 gs 2 0 0 2 10 20 cm f Q',
    );
    // Set by the page, then more set where it was moved: the mask stays by the page.
    expect(whole('/M gs 1 0 0 1 5 0 cm /A gs f', states)).toBe(
      '/M gs 1 0 0 1 5 0 cm 1 0 0 1 -5 0 cm /SMask:mask+ca:.5 gs 1 0 0 1 5 0 cm f',
    );
  });

  it('moves no matrix within a text object, nor where the matrix cannot be undone', () => {
    const states = { M: { sets: { SMask: 'mask' } } };
    expect(whole('1 0 0 1 5 0 cm BT /M gs ET', states)).toBe(
      '1 0 0 1 5 0 cm BT /SMask:mask@1,0,0,1,5,0 gs ET',
    );
    expect(whole('0 0 0 0 5 0 cm /M gs f', states)).toBe(
      '0 0 0 0 5 0 cm /SMask:mask@0,0,0,0,5,0 gs f',
    );
    expect(whole('1 0 0 cm /M gs f', states)).toBeNull();
  });
});
