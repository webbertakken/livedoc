import { describe, expect, it } from 'vitest';
import { PdfPermissions } from './permissions';
import { PDF_PASSWORD_MAX_BYTES } from './limits';
import { Protection, passwordStrength, type ProtectionChoices } from './protection';

const ALL: ProtectionChoices = { printing: 'allowed', changes: 'any', copying: true };

describe('Protection.bitsOf', () => {
  // redaction-and-protection.md "The dialog": each permission maps to the standard's bits.
  it('allows everything for Allowed, Any and Allowed', () => {
    expect(Protection.bitsOf(ALL)).toEqual({
      print: true,
      printHighQuality: true,
      modify: true,
      copy: true,
      annotate: true,
      fillForms: true,
      accessibility: true,
      assemble: true,
    });
  });

  it('prints at low resolution with bit 3 alone', () => {
    const bits = Protection.bitsOf({ ...ALL, printing: 'low' });
    expect([bits.print, bits.printHighQuality]).toEqual([true, false]);
  });

  it('sets neither printing bit where printing is not allowed', () => {
    const bits = Protection.bitsOf({ ...ALL, printing: 'none' });
    expect([bits.print, bits.printHighQuality]).toEqual([false, false]);
  });

  it.each([
    ['marks', { modify: false, annotate: true, fillForms: true, assemble: false }],
    ['filling', { modify: false, annotate: false, fillForms: true, assemble: false }],
    ['pages', { modify: false, annotate: false, fillForms: false, assemble: true }],
    ['none', { modify: false, annotate: false, fillForms: false, assemble: false }],
  ] as const)('maps changes %s to its bits', (changes, bits) => {
    expect(Protection.bitsOf({ ...ALL, changes })).toMatchObject(bits);
  });

  // Text for screen readers stays allowed, always.
  it('keeps accessibility set when nothing else is allowed', () => {
    const bits = Protection.bitsOf({ printing: 'none', changes: 'none', copying: false });
    expect(bits.accessibility).toBe(true);
    expect(bits.copy).toBe(false);
  });
});

describe('Protection.choicesOf', () => {
  it('reads every choice back from the bits it wrote', () => {
    for (const printing of ['allowed', 'low', 'none'] as const)
      for (const changes of ['any', 'marks', 'filling', 'pages', 'none'] as const)
        for (const copying of [true, false]) {
          const choices = { printing, changes, copying };
          const bits = Protection.bitsOf(choices);
          const read = PdfPermissions.of(
            (bits.print ? 4 : 0) |
              (bits.modify ? 8 : 0) |
              (bits.copy ? 16 : 0) |
              (bits.annotate ? 32 : 0) |
              (bits.fillForms ? 256 : 0) |
              (bits.assemble ? 1024 : 0) |
              (bits.printHighQuality ? 2048 : 0),
          );
          expect(Protection.choicesOf(read)).toEqual(choices);
        }
  });

  // A set of bits the table does not name shows the nearest choice that allows no more.
  it('reads changes the table does not name as the nearest that allows no more', () => {
    const contentAndPages = { ...PdfPermissions.all(), mark: false, fill: false };
    expect(Protection.choicesOf(contentAndPages).changes).toBe('pages');
    const contentAlone = {
      ...PdfPermissions.all(),
      mark: false,
      fill: false,
      organise: false,
    };
    expect(Protection.choicesOf(contentAlone).changes).toBe('none');
    const marksAndPages = { ...PdfPermissions.all(), changeContent: false };
    expect(Protection.choicesOf(marksAndPages).changes).toBe('marks');
  });
});

describe('passwordStrength', () => {
  // redaction-and-protection.md "Passwords": bits from length and kinds of characters, four steps.
  it.each([
    ['', 'weak'],
    ['abcdefgh', 'weak'],
    ['abcdefghijk', 'fair'],
    ['Abcdefgh12', 'fair'],
    ['Abcdefgh1234', 'good'],
    ['Abcdefgh12!?xyz', 'strong'],
  ] as const)('rates %j as %s', (password, word) => {
    expect(passwordStrength(password).word).toBe(word);
  });

  it('counts a character outside ASCII as one of the others', () => {
    expect(passwordStrength('ééééééééééé').bits).toBe(passwordStrength('!!!!!!!!!!!').bits);
  });
});

describe('Protection.problemOf', () => {
  const both = {
    open: { password: 'one', confirm: 'one' },
    permissions: { password: 'two', confirm: 'two' },
  };

  it('accepts two confirmed, different passwords', () => {
    expect(Protection.problemOf(both)).toBeNull();
  });

  it('asks for a tick', () => {
    expect(Protection.problemOf({ open: null, permissions: null })).toBe('none');
  });

  it('waits while a password shown is empty', () => {
    expect(Protection.problemOf({ ...both, open: { password: '', confirm: '' } })).toBe('empty');
  });

  it('says the passwords do not match', () => {
    expect(Protection.problemOf({ ...both, open: { password: 'one', confirm: 'on' } })).toBe(
      'mismatch',
    );
  });

  it('refuses the same password twice', () => {
    expect(
      Protection.problemOf({ ...both, permissions: { password: 'one', confirm: 'one' } }),
    ).toBe('same');
  });

  it('refuses a password longer than the standard allows, in UTF-8', () => {
    const long = 'é'.repeat(PDF_PASSWORD_MAX_BYTES / 2 + 1);
    expect(
      Protection.problemOf({ open: { password: long, confirm: long }, permissions: null }),
    ).toBe('too-long');
    const most = 'a'.repeat(PDF_PASSWORD_MAX_BYTES);
    expect(
      Protection.problemOf({ open: { password: most, confirm: most }, permissions: null }),
    ).toBeNull();
  });
});
