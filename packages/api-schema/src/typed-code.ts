// Short codes a person reads in one place and types in another: the sign-in code, the device grant's user code, the
// code in a share link.

// Capitals and digits without the ones that look alike (no 0, 1, I or O): 32 of them, so five bits a character.
export const UNAMBIGUOUS_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

// A dash as people and mail programs write it.
export const TYPED_DASH = '[-\u2010-\u2015]';
const SPACING = new RegExp(`${TYPED_DASH}|\\s`, 'g');

/** An eight-character code as a person reads it: two halves with a dash. */
export const formatTypedCode = (code: string) => `${code.slice(0, 4)}-${code.slice(4)}`;

/** What a person typed, as the code is stored: capitals, no dash, no spaces. */
export const normaliseTypedCode = (typed: string) => typed.replace(SPACING, '').toUpperCase();
