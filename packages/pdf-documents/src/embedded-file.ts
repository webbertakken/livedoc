// An embedded file (docs/specs/035-pdf-documents/security.md "Embedded files"): a file a PDF carries inside it,
// listed by what the PDF says of it and never opened by LiveDoc. A value object made from a file's own strings, so
// every part is cleaned and bounded here.
import { PDF_NAME_MAX_CHARS, PDF_PROPERTY_MAX_CHARS } from './limits';

export type EmbeddedFile = {
  /** Its name as text: no control character, path separator or direction mark; empty where the file gives none. */
  readonly name: string;
  /** Its size in bytes as the file says it; null where the file says none. No file is decoded to be counted. */
  readonly size: number | null;
  /** The type the file names (`text/plain`); empty where it names none, or one not written as a type is. */
  readonly type: string;
  readonly description: string;
  /**
   * Whether it is of a type that runs on a computer, told by its name's ending: it carries a warning line before it
   * is saved. The type the PDF names is never asked: a file can say what it likes of itself.
   */
  readonly runs: boolean;
};

/** An embedded file's id (document-tools.md "An embedded file in the file"): `f:<n>`, the stored file's n-th by its
 *  name tree (from 0); or `n:<id>`, one added here. */
export type EmbeddedFileId = string;

/** An embedded file of the stored file as the engine lists it, with its id. */
export type ListedEmbeddedFile = EmbeddedFile & { readonly id: EmbeddedFileId };

export type EmbeddedFiles = {
  readonly files: readonly ListedEmbeddedFile[];
  /** Whether the PDF carries more files than were listed (`PDF_EMBEDDED_FILES_MAX`). */
  readonly cut: boolean;
};

// Control characters, the path separators, and the marks that turn the direction of text: a name such as
// "invoice\u202Efdp.exe" would otherwise show an ending it does not have.
const NOT_IN_A_NAME = /[\p{Cc}\p{Bidi_Control}/\\]/gu;
const TYPE = /^[a-z0-9][a-z0-9!#$&^_.+-]*\/[a-z0-9][a-z0-9!#$&^_.+-]*$/;
const TYPE_MAX_CHARS = 127;

/**
 * (default) The endings of names that run on a computer when opened: programs, scripts, shortcuts, and office files
 * that carry macros (security.md "Embedded files").
 */
const RUNS_ON_A_COMPUTER: ReadonlySet<string> = new Set([
  ...[
    'exe',
    'com',
    'scr',
    'msi',
    'msp',
    'dll',
    'cpl',
    'app',
    'dmg',
    'pkg',
    'deb',
    'rpm',
    'apk',
    'jar',
  ],
  ...[
    'bat',
    'cmd',
    'ps1',
    'vbs',
    'vbe',
    'js',
    'jse',
    'wsf',
    'wsh',
    'hta',
    'sh',
    'command',
    'py',
    'pl',
    'rb',
  ],
  ...['lnk', 'url', 'desktop', 'scf', 'inf', 'reg'],
  ...['docm', 'xlsm', 'pptm'],
]);

// A computer drops the dots and spaces a name ends with before it reads the ending: "run.exe. " runs. Walked from the
// end, one step a character: a name is a file's to say, and a pattern here would be slow on one made to be.
const withoutTrailing = (name: string): string => {
  let end = name.length;
  while (end > 0 && (name[end - 1] === '.' || name[end - 1] === ' ')) end -= 1;
  return name.slice(0, end);
};

const runs = (name: string): boolean => {
  const read = withoutTrailing(name);
  const dot = read.lastIndexOf('.');
  return dot >= 0 && RUNS_ON_A_COMPUTER.has(read.slice(dot + 1).toLowerCase());
};

export type EmbeddedFileInput = {
  readonly name: string;
  readonly size: number | null;
  readonly type: string;
  readonly description: string;
};

export const EmbeddedFile = {
  /** The embedded file a PDF's own words describe, each cleaned and bounded. */
  of: (said: EmbeddedFileInput): EmbeddedFile => {
    const type = said.type.trim().toLowerCase();
    // Judged by the name as cleaned and before it is cut: a long name's ending is still its ending.
    const name = said.name.replace(NOT_IN_A_NAME, '').trim();
    return {
      name: name.slice(0, PDF_NAME_MAX_CHARS),
      runs: runs(name),
      size:
        said.size !== null && Number.isSafeInteger(said.size) && said.size >= 0 ? said.size : null,
      type: type.length <= TYPE_MAX_CHARS && TYPE.test(type) ? type : '',
      description: said.description.slice(0, PDF_PROPERTY_MAX_CHARS),
    };
  },
} as const;
