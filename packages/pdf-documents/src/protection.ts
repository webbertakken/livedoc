// A PDF's protection as the dialog sets it (docs/specs/035-pdf-documents/redaction-and-protection.md "Protection"):
// the permission choices and the standard's bits they map to, both ways; how strong a password is; and what keeps
// Protect dimmed. Pure: the dialog and the engine share it. Never logs or keeps a password.
import { PDF_PASSWORD_MAX_BYTES } from './limits';
import type { PdfPermissions } from './permissions';

export type ProtectionPrinting = 'allowed' | 'low' | 'none';
export type ProtectionChanges = 'any' | 'marks' | 'filling' | 'pages' | 'none';

/** The three permission choices of the dialog. */
export type ProtectionChoices = {
  readonly printing: ProtectionPrinting;
  readonly changes: ProtectionChanges;
  readonly copying: boolean;
};

/** What is encrypted: everything, or everything but the XMP metadata. */
export type ProtectionEncrypts = 'everything' | 'not-metadata';

/** What a protected file is written with; a null password is off. Both null writes the file unprotected. */
export type ProtectionSettings = {
  readonly open: string | null;
  readonly permissions: string | null;
  readonly choices: ProtectionChoices;
  readonly encrypts: ProtectionEncrypts;
};

/** Why a file was not protected: the password it was opened with may not change it, or the writer cannot read it. */
export type ProtectRefusal = 'owner' | 'unreadable';

export type ProtectWritten =
  | { readonly ok: true; readonly bytes: Uint8Array<ArrayBuffer> }
  | { readonly ok: false; readonly why: ProtectRefusal };

/** The protection a file has, as the dialog opens on it. */
export type PdfProtectionRead =
  | { readonly protected: false }
  | {
      readonly protected: true;
      /** Whether it asks a password to open it. */
      readonly open: boolean;
      /** Whether its permissions limit anything. */
      readonly limits: boolean;
      readonly choices: ProtectionChoices;
      readonly encrypts: ProtectionEncrypts;
      /** Whether the password it was opened with may change and remove it. */
      readonly mayChange: boolean;
    };

/** The writer's permission flags, the standard's bits by name (ISO 32000-2, table 22). */
export type ProtectionBits = {
  readonly print: boolean;
  readonly printHighQuality: boolean;
  readonly modify: boolean;
  readonly copy: boolean;
  readonly annotate: boolean;
  readonly fillForms: boolean;
  readonly accessibility: boolean;
  readonly assemble: boolean;
};

/** A password and its second entry, as typed under a tick that is on. */
export type PasswordEntry = { readonly password: string; readonly confirm: string };

/** Why Protect stays dimmed, or says a problem under a field. */
export type ProtectionProblem = 'none' | 'empty' | 'mismatch' | 'same' | 'too-long';

/** How strong a password is, as the meter says it. */
export type PasswordStrengthWord = 'weak' | 'fair' | 'good' | 'strong';

/** Each change choice's bits: content (4), marks (6), filling and signing (9), pages (11). */
const CHANGES: Readonly<
  Record<ProtectionChanges, { content: boolean; mark: boolean; fill: boolean; organise: boolean }>
> = {
  any: { content: true, mark: true, fill: true, organise: true },
  marks: { content: false, mark: true, fill: true, organise: false },
  filling: { content: false, mark: false, fill: true, organise: false },
  pages: { content: false, mark: false, fill: false, organise: true },
  none: { content: false, mark: false, fill: false, organise: false },
};

/** The order a file's changes are read back in: the first that allows no more than the file does. */
const CHANGES_READ: readonly ProtectionChanges[] = ['any', 'marks', 'filling', 'pages', 'none'];

// The meter's steps, in bits (default).
const FAIR_BITS = 40;
const GOOD_BITS = 60;
const STRONG_BITS = 80;

// The sizes of the kinds of characters a password draws on; anything not a letter or digit of ASCII is an other.
const LOWER = 26;
const UPPER = 26;
const DIGITS = 10;
const OTHERS = 33;

export const Protection = {
  /** The writer's flags for the dialog's choices; text for screen readers is always allowed. */
  bitsOf: (choices: ProtectionChoices): ProtectionBits => {
    const changes = CHANGES[choices.changes];
    return {
      print: choices.printing !== 'none',
      printHighQuality: choices.printing === 'allowed',
      modify: changes.content,
      copy: choices.copying,
      annotate: changes.mark,
      fillForms: changes.fill,
      accessibility: true,
      assemble: changes.organise,
    };
  },

  /** The dialog's choices for what a file asks; changes the table does not name read as the nearest allowing no more. */
  choicesOf: (asked: PdfPermissions): ProtectionChoices => {
    const within = (choice: ProtectionChanges) => {
      const { content, mark, fill, organise } = CHANGES[choice];
      return (
        (!content || asked.changeContent) &&
        (!mark || asked.mark) &&
        (!fill || asked.fill) &&
        (!organise || asked.organise)
      );
    };
    return {
      printing: !asked.print ? 'none' : asked.printSharp ? 'allowed' : 'low',
      changes: CHANGES_READ.find(within) ?? 'none',
      copying: asked.copy,
    };
  },

  /** The first reason Protect stays dimmed, or null: a tick on, every password typed, confirmed, short and apart. */
  problemOf: ({
    open,
    permissions,
  }: {
    readonly open: PasswordEntry | null;
    readonly permissions: PasswordEntry | null;
  }): ProtectionProblem | null => {
    const shown = [open, permissions].filter((entry): entry is PasswordEntry => entry !== null);
    if (shown.length === 0) return 'none';
    if (shown.some((entry) => entry.password === '')) return 'empty';
    if (shown.some((entry) => tooLong(entry.password))) return 'too-long';
    if (shown.some((entry) => entry.password !== entry.confirm)) return 'mismatch';
    if (open && permissions && open.password === permissions.password) return 'same';
    return null;
  },
} as const;

const encoder = new TextEncoder();

/** Whether a password passes the standard's limit for revision 6, in UTF-8. */
export const tooLong = (password: string): boolean =>
  encoder.encode(password).length > PDF_PASSWORD_MAX_BYTES;

/** A password's strength: its length times the bits of the kinds of characters it draws on, and the meter's word. */
export function passwordStrength(password: string): {
  readonly bits: number;
  readonly word: PasswordStrengthWord;
} {
  const characters = [...password];
  const uses = (test: RegExp) => characters.some((character) => test.test(character));
  const pool =
    (uses(/[a-z]/) ? LOWER : 0) +
    (uses(/[A-Z]/) ? UPPER : 0) +
    (uses(/[0-9]/) ? DIGITS : 0) +
    (uses(/[^a-zA-Z0-9]/) ? OTHERS : 0);
  const bits = pool === 0 ? 0 : characters.length * Math.log2(pool);
  const word =
    bits < FAIR_BITS ? 'weak' : bits < GOOD_BITS ? 'fair' : bits < STRONG_BITS ? 'good' : 'strong';
  return { bits, word };
}
