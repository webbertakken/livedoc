// The sign-in code (docs/specs/014-identity/auth-and-guest-access.md "The chance to guess a code"): what the api
// mails and the pages read back. Capitals and digits without the ones that look alike (no 0, 1, I or O): 32 of them,
// so eight characters are 40 bits.
export const SIGN_IN_CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
export const SIGN_IN_CODE_LENGTH = 8;

// A dash as people and mail programs write it.
const DASH = '[-\u2010-\u2015]';
const HALF = `[${SIGN_IN_CODE_ALPHABET}]{${SIGN_IN_CODE_LENGTH / 2}}`;
const WHOLE = new RegExp(`^${HALF}${HALF}$`);
const IN_A_SENTENCE = new RegExp(`(?<![A-Z0-9])(${HALF})${DASH}(${HALF})(?![A-Z0-9])`, 'i');
const SPACING = new RegExp(`${DASH}|\\s`, 'g');

export function newSignInCode(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(SIGN_IN_CODE_LENGTH));
  return Array.from(bytes, (byte) => SIGN_IN_CODE_ALPHABET[byte & 31]).join('');
}

/** The code as a person reads it: two halves with a dash. */
export function displaySignInCode(code: string): string {
  const half = SIGN_IN_CODE_LENGTH / 2;
  return `${code.slice(0, half)}-${code.slice(half)}`;
}

/** What was typed, as the code is stored: capitals, no dash, no spaces. */
export function normaliseSignInCode(typed: string): string {
  return typed.replace(SPACING, '').toUpperCase();
}

/** The whole code in what was typed or pasted, a sentence around it included; null while there is none. */
export function readSignInCode(text: string): string | null {
  const quoted = IN_A_SENTENCE.exec(text);
  if (quoted) return normaliseSignInCode(quoted[0]);
  const typed = normaliseSignInCode(text);
  return WHOLE.test(typed) ? typed : null;
}
