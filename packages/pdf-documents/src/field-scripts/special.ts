// Zip codes, phone numbers, social security numbers and input masks as Acrobat's special formats write and check them
// (docs/specs/035-pdf-documents/fields.md "Formats and calculations": `AFSpecial_*`).

/** `AFSpecial_Format`'s and `AFSpecial_Keystroke`'s masks, by the number Acrobat writes. */
const SPECIAL_MASKS = ['99999', '99999-9999', '999-9999', '999-99-9999'] as const;
const PHONE_LONG = '(999) 999-9999';
const PHONE = 2;

const isDigit = (char: string) => char >= '0' && char <= '9';
const isLetter = (char: string) => /^[A-Za-z]$/.test(char);

/** A value written through a picture (Acrobat's `util.printx`): 9 a digit, A a letter, X either, ? any, * the rest. */
export function printPicture(picture: string, source: string): string {
  let out = '';
  let at = 0;
  let caseOf = (char: string) => char;
  for (let n = 0; n < picture.length; n += 1) {
    const command = picture[n]!;
    if (command === '\\') {
      n += 1;
      out += picture[n] ?? '';
      continue;
    }
    if (at >= source.length) break;
    const take = (fits: (char: string) => boolean) => {
      while (at < source.length) {
        const char = source[at]!;
        at += 1;
        if (fits(char)) return void (out += caseOf(char));
      }
    };
    switch (command) {
      case '?':
        out += caseOf(source[at]!);
        at += 1;
        break;
      case 'X':
        take((char) => isDigit(char) || isLetter(char));
        break;
      case 'A':
        take(isLetter);
        break;
      case '9':
        take(isDigit);
        break;
      case '*':
        out += [...source.slice(at)].map(caseOf).join('');
        at = source.length;
        break;
      case '>':
        caseOf = (char) => char.toUpperCase();
        break;
      case '<':
        caseOf = (char) => char.toLowerCase();
        break;
      case '=':
        caseOf = (char) => char;
        break;
      default:
        out += command;
    }
  }
  return out;
}

/** `AFSpecial_Format`: 0 a zip code, 1 zip+4, 2 a phone number, 3 a social security number; null for another. */
export function formatSpecial(value: string, psf: number): string | null {
  if (value === '') return value;
  if (psf === PHONE)
    return printPicture(
      printPicture('9999999999', value).length >= 10 ? PHONE_LONG : SPECIAL_MASKS[PHONE],
      value,
    );
  const mask = SPECIAL_MASKS[psf];
  return mask ? printPicture(mask, value) : null;
}

/** Whether a value fills a mask exactly: 9 a digit, A a letter, O either, X anything, the rest as written. */
function fills(value: string, mask: string): boolean {
  if (value.length !== mask.length) return false;
  return [...mask].every((m, at) => {
    const char = value[at]!;
    if (m === '9') return isDigit(char);
    if (m === 'A') return isLetter(char);
    if (m === 'O') return isDigit(char) || isLetter(char);
    if (m === 'X') return true;
    return m === char;
  });
}

/**
 * `AFSpecial_KeystrokeEx` as a value is left: whether it fills the mask, with its punctuation or without it. An
 * empty value is kept.
 */
export function leftMask(value: string, mask: string): boolean {
  if (value === '') return true;
  return fills(value, mask) || fills(value, mask.replace(/[^9AOX]/g, ''));
}

/** `AFSpecial_Keystroke` as a value is left; a phone number fills either of its masks. */
export function leftSpecial(value: string, psf: number): boolean {
  if (psf === PHONE) {
    const bare = value.replace(/[-()\s]+/g, '');
    return [SPECIAL_MASKS[PHONE], PHONE_LONG].some(
      (mask) => leftMask(value, mask) || leftMask(bare, mask.replace(/[-()\s]+/g, '')),
    );
  }
  const mask = SPECIAL_MASKS[psf];
  return mask !== undefined && leftMask(value, mask);
}

/** The mask `AFSpecial_Keystroke` checks by its number; the long phone number for a phone. */
export const specialMask = (psf: number): string | null =>
  psf === PHONE ? PHONE_LONG : (SPECIAL_MASKS[psf] ?? null);

/** A mask filled as an example: digits 1 to 9 and 0, letters A to Z, each in turn; the rest as written. */
export function maskExample(mask: string): string {
  let digit = 0;
  let letter = 0;
  return [...mask]
    .map((m) => {
      if (m === '9' || m === 'O' || m === 'X') return String((digit++ + 1) % 10);
      if (m === 'A') return String.fromCharCode(65 + (letter++ % 26));
      return m;
    })
    .join('');
}
