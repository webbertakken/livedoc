// Properties > Security (docs/specs/035-pdf-documents/document-tools.md "Security"): how the file is protected, and
// what it wanted that LiveDoc never performs, each kind of action by how many times (security.md "Links and actions").
// Pure: the engine walks the file, this names what it finds.

/** An action the file holds and LiveDoc never performs. */
export type ActionWanted =
  'launch' | 'submit' | 'import' | 'script' | 'media' | 'layers' | 'hide' | 'command' | 'other';

/** The order the kinds are listed in. */
export const ACTIONS_WANTED: readonly ActionWanted[] = [
  'launch',
  'submit',
  'import',
  'script',
  'media',
  'layers',
  'hide',
  'command',
  'other',
];

/** How a file is encrypted, where it is. */
export type FileEncryption = {
  readonly algorithm: 'AES-256' | 'AES-128' | 'RC4';
  /** Its key's length in bits. */
  readonly bits: number;
  /** Whether a password is asked to open it. */
  readonly openPassword: boolean;
  /** Whether a password, other than the one to open it, guards its permissions. */
  readonly permissionsPassword: boolean;
};

export type PdfSecurityRead = {
  /** Null where the file is not encrypted. */
  readonly encryption: FileEncryption | null;
  /** How many of each action the file holds that LiveDoc never performs; a kind it holds none of is left out. */
  readonly wanted: ReadonlyMap<ActionWanted, number>;
  /** How many scripts the file carries, anywhere. */
  readonly scripts: number;
  /** Whether more actions were held than were read (`PDF_ACTIONS_READ_MAX`): the counts are then at least. */
  readonly cut: boolean;
};

/** Actions a reader performs or shows, which LiveDoc follows, shows or performs as security.md says. */
const FOLLOWED: ReadonlySet<string> = new Set([
  'GoTo',
  'GoToR',
  'GoToE',
  'URI',
  'Thread',
  'ResetForm',
]);

const BY_TYPE: Readonly<Record<string, ActionWanted>> = {
  Launch: 'launch',
  SubmitForm: 'submit',
  ImportData: 'import',
  JavaScript: 'script',
  Sound: 'media',
  Movie: 'media',
  Rendition: 'media',
  SetOCGState: 'layers',
  Hide: 'hide',
  Named: 'command',
};

export const FileSecurity = {
  /** What an action of type `type` (its `/S`) is wanted as; null for one LiveDoc follows, shows or performs. */
  wantedOf: (type: string | null): ActionWanted | null => {
    if (type !== null && FOLLOWED.has(type)) return null;
    return (type !== null ? BY_TYPE[type] : undefined) ?? 'other';
  },
} as const;
