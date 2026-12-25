import { describe, expect, it } from 'vitest';
import { newSignInCode, readSignInCode, SIGN_IN_CODE_LENGTH } from './sign-in-code';
import { formatTypedCode, UNAMBIGUOUS_ALPHABET } from './typed-code';

// docs/specs/014-identity/auth-and-guest-access.md "The chance to guess a code".

describe('newSignInCode', () => {
  it('has forty bits, in characters that do not look alike', () => {
    expect(new Set(UNAMBIGUOUS_ALPHABET).size).toBe(32);
    expect(UNAMBIGUOUS_ALPHABET).not.toMatch(/[01IO]/);
    expect(SIGN_IN_CODE_LENGTH * Math.log2(UNAMBIGUOUS_ALPHABET.length)).toBe(40);
  });

  it('is a code the reader takes, another one each time', () => {
    const codes = Array.from({ length: 50 }, newSignInCode);

    expect(codes.map((code) => readSignInCode(formatTypedCode(code)))).toEqual(codes);
    expect(new Set(codes).size).toBe(50);
  });
});

describe('readSignInCode', () => {
  it.each([
    ['K7QM-4XPB'],
    ['k7qm4xpb'],
    [' K7QM 4XPB\n'],
    ['K7QM\u20134XPB'],
    ['K7QM-4XPB is your LiveDoc code'],
    ['Your LiveDoc sign-in code is k7qm-4xpb. It works for 5 minutes.'],
  ])('reads the code in %j', (text) => {
    expect(readSignInCode(text)).toBe('K7QM4XPB');
  });

  it.each([[''], ['K7QM-4XP'], ['K7QM-4XPBZ'], ['K7QM-4XP0'], ['123456'], ['Your LiveDoc code']])(
    'finds none in %j',
    (text) => {
      expect(readSignInCode(text)).toBeNull();
    },
  );
});
