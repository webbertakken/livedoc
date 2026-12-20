// Redaction codes (docs/specs/035-pdf-documents/redaction-and-protection.md "Redaction codes").
import { describe, expect, it } from 'vitest';
import {
  PDF_OVERLAY_TEXT_MAX_CHARS,
  PDF_REDACTION_CODE_MAX_CHARS,
  PDF_REDACTION_CODE_MEANING_MAX_CHARS,
  PDF_REDACTION_CODE_SET_NAME_MAX_CHARS,
  PDF_REDACTION_CODES_MAX,
} from './limits';
import { RedactionCodes } from './redaction-codes';
import { SHIPPED_REDACTION_CODES } from './shipped-redaction-codes';

const ID = 'codes-12345678-1234-1234-1234-123456789abc';
const code = (words: string, meaning = '') => ({ code: words, meaning });

describe('RedactionCodes.input', () => {
  it('reads a set, trimmed, a missing meaning empty', () => {
    expect(
      RedactionCodes.input({
        id: ID,
        name: ' Mine ',
        codes: [{ code: ' A1 ' }, code('B', ' why ')],
      }),
    ).toEqual({
      ok: true,
      value: { id: ID, name: 'Mine', codes: [code('A1'), code('B', 'why')] },
    });
  });

  it('takes a set with no codes', () => {
    expect(RedactionCodes.input({ id: ID, name: 'Empty', codes: [] }).ok).toBe(true);
  });

  it.each([
    ['an id not codes-<uuid>', { id: 'custom-1', name: 'A', codes: [] }],
    ['no name', { id: ID, name: '  ', codes: [] }],
    [
      'a name too long',
      { id: ID, name: 'n'.repeat(PDF_REDACTION_CODE_SET_NAME_MAX_CHARS + 1), codes: [] },
    ],
    ['codes not a list', { id: ID, name: 'A', codes: {} }],
    ['a code with no words', { id: ID, name: 'A', codes: [code(' ')] }],
    [
      'words too long',
      { id: ID, name: 'A', codes: [code('w'.repeat(PDF_REDACTION_CODE_MAX_CHARS + 1))] },
    ],
    [
      'a meaning too long',
      {
        id: ID,
        name: 'A',
        codes: [code('A', 'm'.repeat(PDF_REDACTION_CODE_MEANING_MAX_CHARS + 1))],
      },
    ],
    ['a meaning not words', { id: ID, name: 'A', codes: [{ code: 'A', meaning: 3 }] }],
    ['words twice', { id: ID, name: 'A', codes: [code('A'), code(' A ')] }],
    [
      'codes past the most',
      {
        id: ID,
        name: 'A',
        codes: Array.from({ length: PDF_REDACTION_CODES_MAX + 1 }, (_, n) => code(`c${n}`)),
      },
    ],
    ['no object', 'set'],
  ])('refuses %s', (_why, sent) => {
    expect(RedactionCodes.input(sent)).toEqual({ ok: false, refusal: 'redaction_codes_invalid' });
  });

  it('tells codes apart by letter case', () => {
    expect(RedactionCodes.input({ id: ID, name: 'A', codes: [code('a'), code('A')] }).ok).toBe(
      true,
    );
  });
});

describe('RedactionCodes.patch', () => {
  it('reads a name, codes, or both', () => {
    expect(RedactionCodes.patch({ name: ' B ' })).toEqual({ ok: true, value: { name: 'B' } });
    expect(RedactionCodes.patch({ codes: [code('X')] })).toEqual({
      ok: true,
      value: { codes: [code('X')] },
    });
  });

  it.each([
    ['nothing', {}],
    ['an empty name', { name: '' }],
    ['codes twice', { codes: [code('X'), code('X')] }],
    ['no object', null],
  ])('refuses %s', (_why, sent) => {
    expect(RedactionCodes.patch(sent).ok).toBe(false);
  });
});

describe('RedactionCodes.overlayWords', () => {
  it('joins the ticked codes by ", " in the order given', () => {
    expect(RedactionCodes.overlayWords([code('(b)(6)'), code('(b)(7)(C)')])).toBe(
      '(b)(6), (b)(7)(C)',
    );
  });

  it('refuses words past the overlay text most', () => {
    const many = Array.from({ length: 10 }, (_, n) =>
      code(`${n}`.padEnd(PDF_OVERLAY_TEXT_MAX_CHARS / 10, 'x')),
    );
    expect(RedactionCodes.overlayWords(many)).toBeNull();
  });
});

describe('the shipped sets', () => {
  it('ship FOIA, then the Privacy Act, each a set LiveDoc would keep', () => {
    expect(SHIPPED_REDACTION_CODES.map(({ name, codes }) => [name, codes.length])).toEqual([
      ['U.S. FOIA', 15],
      ['U.S. Privacy Act', 10],
    ]);
    for (const { name, codes } of SHIPPED_REDACTION_CODES)
      expect(RedactionCodes.input({ id: ID, name, codes }).ok).toBe(true);
  });

  it('hold every FOIA exemption and the six of (b)(7)', () => {
    expect(SHIPPED_REDACTION_CODES[0]!.codes.map(({ code: words }) => words)).toEqual([
      '(b)(1)',
      '(b)(2)',
      '(b)(3)',
      '(b)(4)',
      '(b)(5)',
      '(b)(6)',
      '(b)(7)',
      '(b)(7)(A)',
      '(b)(7)(B)',
      '(b)(7)(C)',
      '(b)(7)(D)',
      '(b)(7)(E)',
      '(b)(7)(F)',
      '(b)(8)',
      '(b)(9)',
    ]);
  });

  it('give every code a meaning', () => {
    for (const { codes } of SHIPPED_REDACTION_CODES)
      for (const { meaning } of codes) expect(meaning).not.toBe('');
  });
});
