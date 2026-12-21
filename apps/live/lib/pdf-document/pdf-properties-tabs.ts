// Properties' Security and Fonts tabs as words (docs/specs/035-pdf-documents/document-tools.md "Tabs", "Security",
// "Fonts", "Size"): the file's protection, what its permissions ask, its signatures and scripts, and what it wanted that
// LiveDoc never performs; each font's type, embedding and encoding; each part of the file's bytes; and Description's
// Additional metadata. Pure: the tabs show what this answers.
import {
  ACTIONS_WANTED,
  PDF_XMP_TREE_NODES_MAX,
  type ActionWanted,
  type FileEncryption,
  type FontEmbedding,
  type FontKind,
  type PdfPermissions,
  type PdfSecurityRead,
  type SizePart,
} from '@livedoc/pdf-documents';

/** The dialog's tabs, in order. */
export type PdfPropertiesTab = 'description' | 'security' | 'fonts' | 'size';

export const PDF_PROPERTIES_TABS: readonly (readonly [PdfPropertiesTab, string])[] = [
  ['description', 'Description'],
  ['security', 'Security'],
  ['fonts', 'Fonts'],
  ['size', 'Size'],
];

/** What Security shows: the engine's read, with the permissions and the signatures the surface holds. */
export type PdfSecurityShown = PdfSecurityRead & {
  readonly permissions: PdfPermissions;
  readonly signatures: number;
};

export const PDF_PROPERTIES_TABS_COPY = {
  reading: 'Reading…',
  failed: 'This couldn’t be read.',
  kept: 'LiveDoc keeps to what it asks.',
  wanted: 'What the file wanted',
  nothing: 'Nothing.',
  noFonts: 'This PDF uses no fonts.',
  fontsCut: 'This PDF uses more fonts than LiveDoc lists (1,000).',
  notEmbeddedNote: 'Not embedded: shown with a font like it.',
  fontColumns: ['Font', 'Type', 'Embedded', 'Encoding'] as const,
  sizeColumns: ['Part', 'Size', 'Share'] as const,
  sizeNote: 'Counted from the file: each part reads near, not exact.',
  xmp: 'Additional metadata',
  xmpNone: 'This PDF has no XMP metadata.',
  xmpUnreadable: 'Its XMP metadata couldn’t be read.',
  xmpCut: `Only the first ${PDF_XMP_TREE_NODES_MAX.toLocaleString('en-GB')} entries are shown.`,
  xmpEmpty: '(empty)',
} as const;

const WANTED_WORDS: Readonly<Record<ActionWanted, string>> = {
  launch: 'start a program',
  submit: 'send form data',
  import: 'import form data',
  script: 'run a script',
  media: 'play media',
  layers: 'change which layers show',
  hide: 'show or hide fields',
  command: 'run a reader’s command',
  other: 'do something else',
};

export const SIZE_PART_WORDS: Readonly<Record<SizePart, string>> = {
  pictures: 'Pictures',
  fonts: 'Fonts',
  embedded: 'Embedded files',
  content: 'Page content',
  marks: 'Marks',
  fields: 'Fields',
  structure: 'Structure',
  other: 'Other',
};

export const FONT_KIND_WORDS: Readonly<Record<FontKind, string>> = {
  type1: 'Type 1',
  truetype: 'TrueType',
  opentype: 'OpenType',
  type3: 'Type 3',
  'cid-type0': 'CID Type 0',
  'cid-truetype': 'CID TrueType',
};

export const FONT_EMBEDDING_WORDS: Readonly<Record<FontEmbedding, string>> = {
  embedded: 'Embedded',
  subset: 'Embedded subset',
  'not-embedded': 'Not embedded',
};

const allowed = (yes: boolean): string => (yes ? 'Allowed' : 'Not allowed');
const counted = (count: number, one: string, many: string): string =>
  `${count.toLocaleString('en-GB')} ${count === 1 ? one : many}`;

/** How the file is protected, in words. */
export function pdfProtectionWords(encryption: FileEncryption | null): string {
  if (!encryption) return 'None';
  const { openPassword, permissionsPassword } = encryption;
  if (openPassword && permissionsPassword)
    return 'Passwords to open it and to change its permissions';
  if (openPassword) return 'A password to open it';
  if (permissionsPassword) return 'A password to change its permissions';
  return 'Encrypted, with no password';
}

/** The lines of the Security tab: each a label and its value. */
export function pdfSecurityLines(shown: PdfSecurityShown): (readonly [string, string])[] {
  const { encryption, permissions } = shown;
  const encrypted: (readonly [string, string])[] = encryption
    ? [['Encryption', `${encryption.algorithm === 'RC4' ? 'RC4' : 'AES'} ${encryption.bits}-bit`]]
    : [];
  return [
    ['Protection', pdfProtectionWords(encryption)],
    ...encrypted,
    [
      'Printing',
      !permissions.print
        ? 'Not allowed'
        : permissions.printSharp
          ? 'Allowed'
          : 'Low resolution only',
    ],
    ['Changing pages', allowed(permissions.changeContent)],
    ['Copying text and pictures', allowed(permissions.copy)],
    ['Marks and comments', allowed(permissions.mark)],
    ['Filling fields and signing', allowed(permissions.fill || permissions.mark)],
    ['Organising pages', allowed(permissions.organise)],
    [
      'Signatures',
      shown.signatures === 0
        ? 'None'
        : `${counted(shown.signatures, 'signature', 'signatures')}. The Signatures panel checks ${shown.signatures === 1 ? 'it' : 'them'}.`,
    ],
    [
      'Scripts',
      shown.scripts === 0
        ? 'None'
        : `${counted(shown.scripts, 'script', 'scripts')}, ${shown.scripts === 1 ? 'not' : 'none'} run.`,
    ],
  ];
}

/** Whether the permissions forbid anything: then the tab says LiveDoc keeps to them. */
export const pdfPermissionsLimit = (permissions: PdfPermissions): boolean =>
  Object.values(permissions).some((value) => value === false);

/** What the file wanted, a line a kind, in order: "This file wanted to start a program (2 times)". */
export function pdfWantedLines(shown: PdfSecurityRead): string[] {
  return ACTIONS_WANTED.flatMap((kind) => {
    const count = shown.wanted.get(kind);
    if (!count) return [];
    const times =
      count === 1 ? 'once' : `${shown.cut ? 'at least ' : ''}${counted(count, 'time', 'times')}`;
    return [`This file wanted to ${WANTED_WORDS[kind]} (${times})`];
  });
}
