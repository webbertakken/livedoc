import { describe, expect, it } from 'vitest';
import { nameProblemOf } from './portable-name';

// docs/specs/027-repositories/native-files.md "Names and paths": a name is a file name on every common system.

describe('nameProblemOf', () => {
  it('passes a portable name, accents, spaces inside and dots inside included', () => {
    for (const name of [
      'Plan',
      'Q3 plans',
      'Réunion v1.2',
      'a.b.c',
      'CONSOLE',
      'COM10',
      'auxiliary',
    ])
      expect(nameProblemOf(name)).toBeNull();
  });

  it('names the first character no system takes', () => {
    for (const character of ['/', '\\', ':', '*', '?', '"', '<', '>', '|'])
      expect(nameProblemOf(`a${character}b`)).toEqual({ kind: 'character', character });
    expect(nameProblemOf('tab\there')).toEqual({ kind: 'character', character: 'U+0009' });
    expect(nameProblemOf('del\u007f')).toEqual({ kind: 'character', character: 'U+007F' });
  });

  it('names a trailing space or dot', () => {
    expect(nameProblemOf('Plan ')).toEqual({ kind: 'ending', character: ' ' });
    expect(nameProblemOf('Plan.')).toEqual({ kind: 'ending', character: '.' });
  });

  it('names a name Windows reserves, with or without an extension, in any case', () => {
    for (const name of ['CON', 'nul', 'Aux', 'PRN', 'com1', 'LPT9', 'con.txt', 'COM¹'])
      expect(nameProblemOf(name)).toEqual({ kind: 'reserved' });
  });

  it('names an empty name, and the names . and .. as reserved', () => {
    expect(nameProblemOf('')).toEqual({ kind: 'reserved' });
    expect(nameProblemOf('.')).toEqual({ kind: 'ending', character: '.' });
    expect(nameProblemOf('..')).toEqual({ kind: 'ending', character: '.' });
  });
});
