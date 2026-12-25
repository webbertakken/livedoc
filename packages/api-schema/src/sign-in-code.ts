// The sign-in code (docs/specs/014-identity/auth-and-guest-access.md "The chance to guess a code"): what the api
// mails and the pages read back. Eight characters of 32 are 40 bits.
import { normaliseTypedCode, TYPED_DASH, UNAMBIGUOUS_ALPHABET } from './typed-code';

export const SIGN_IN_CODE_LENGTH = 8;

const HALF = `[${UNAMBIGUOUS_ALPHABET}]{${SIGN_IN_CODE_LENGTH / 2}}`;
const WHOLE = new RegExp(`^${HALF}${HALF}$`);
const IN_A_SENTENCE = new RegExp(`(?<![A-Z0-9])${HALF}${TYPED_DASH}${HALF}(?![A-Z0-9])`, 'i');

export function newSignInCode(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(SIGN_IN_CODE_LENGTH));
  return Array.from(bytes, (byte) => UNAMBIGUOUS_ALPHABET[byte & 31]).join('');
}

/** The whole code in what was typed or pasted, a sentence around it included; null while there is none. */
export function readSignInCode(text: string): string | null {
  const typed = normaliseTypedCode(IN_A_SENTENCE.exec(text)?.[0] ?? text);
  return WHOLE.test(typed) ? typed : null;
}
