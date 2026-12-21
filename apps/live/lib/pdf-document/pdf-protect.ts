// Tools > Protect (docs/specs/035-pdf-documents/redaction-and-protection.md "Protection"): the bake of everything made
// here rewritten whole by the engine, protected as the dialog asks or plain, then made the stored file for everyone,
// reason `protected` or `unprotected`. The open password set is handed to the engine that opens the new file, so its
// setter is not asked it again; it is never logged, kept or sent.
import type * as Y from 'yjs';
import { blobKeyOf, type BlobKey } from '@livedoc/document';
import {
  PdfLiveChanges,
  replaceHearingRefusal,
  untilSaved,
  type PasswordStrengthWord,
  type PdfEngine,
  type PdfStoredRoom,
  type ProtectionChanges,
  type ProtectionEncrypts,
  type ProtectionPrinting,
  type ProtectionProblem,
  type ProtectionSettings,
} from '@livedoc/pdf-documents';
import { debugLog } from '@/lib/debug-log';
import { bakePictures, type ReadPicture } from './download-pdf';
import { FLATTEN_SAVE_STEP_MS, FLATTEN_SAVE_WAIT_MS } from './pdf-flatten';
import { PdfPasswordHandoff } from './pdf-password-handoff';

/** The dialog's copy (default), as the spec words it. */
export const PROTECT_COPY = {
  title: 'Passwords and permissions',
  openTick: 'Ask for a password to open',
  limitTick: 'Limit printing, changes and copying',
  openPassword: 'Open password',
  permissionsPassword: 'Permissions password',
  confirm: 'Confirm',
  printing: 'Printing',
  changes: 'Changes',
  copying: 'Copying text and pictures',
  encrypts: 'What is encrypted',
  forget: "If you forget this password, the PDF can't be opened. LiveDoc can't recover it.",
  request:
    'Other programs may ignore these limits. To keep people from reading a PDF, use an open password.',
  cipher: 'Encrypted with AES-256. Acrobat X and later, and every current browser, open it.',
  purge: 'Earlier versions of this PDF, which anyone on it could read, are deleted.',
  protect: 'Protect',
  save: 'Save',
  protecting: 'Protecting…',
} as const;

export const PRINTING_CHOICES: readonly {
  readonly value: ProtectionPrinting;
  readonly name: string;
}[] = [
  { value: 'allowed', name: 'Allowed' },
  { value: 'low', name: 'Low resolution only' },
  { value: 'none', name: 'Not allowed' },
];

export const CHANGES_CHOICES: readonly {
  readonly value: ProtectionChanges;
  readonly name: string;
}[] = [
  { value: 'any', name: 'Any' },
  { value: 'marks', name: 'Marks, filling and signing' },
  { value: 'filling', name: 'Filling and signing' },
  { value: 'pages', name: 'Inserting, deleting and rotating pages' },
  { value: 'none', name: 'None' },
];

export const ENCRYPTS_CHOICES: readonly {
  readonly value: ProtectionEncrypts;
  readonly name: string;
}[] = [
  { value: 'everything', name: 'Everything' },
  { value: 'not-metadata', name: 'Everything but the metadata, so search engines read the title' },
];

/** What the strength meter says beside its bar. */
export const STRENGTH_WORDS: Readonly<Record<PasswordStrengthWord, string>> = {
  weak: 'Weak',
  fair: 'Fair',
  good: 'Good',
  strong: 'Strong',
};

/** What a field says of a problem Protect is dimmed for; the others are said by the dimmed button alone. */
export const PROBLEM_COPY: Partial<Readonly<Record<ProtectionProblem, string>>> = {
  mismatch: "The passwords don't match.",
  same: 'Use a different password for permissions.',
  'too-long': 'This password is too long.',
};

/** Remove protection's question (default). */
export const REMOVE_PROTECTION_COPY = {
  title: 'Remove protection',
  question: "Remove this PDF's protection? Anyone with it can open, print, change and copy it.",
  remove: 'Remove',
  notProtected: "This PDF isn't protected.",
} as const;

/** The password this person opened the file with may not change its protection. */
export const PROTECT_OWNER = "That password doesn't change this PDF's protection.";

/** The room refused because the document changed since the bake. */
export const PROTECT_CHANGED = 'This PDF changed while it was being protected. Try again.';

export type PdfProtectDeps = PdfStoredRoom & {
  tabId: string;
  doc: Y.Doc;
  storedFile: BlobKey;
  pages: number;
  engine: Pick<PdfEngine, 'bake' | 'protect' | 'protection'>;
  readPicture?: ReadPicture;
  /** Whether the room holds every change made here. */
  isSaved: () => boolean;
  /** The waits, Flattening's unless a test sizes them. */
  saveWaitMs?: number;
  saveStepMs?: number;
};

/** How a protection, a change or a removal ended. */
export type ProtectOutcome = 'stored' | 'owner' | 'changed' | 'failed';

const failed = (why: string): ProtectOutcome => {
  debugLog(`[pdf] protection-failed why=${why}`);
  return 'failed';
};

/** The stored file with every change made here rewritten as `settings` ask, and made the stored file. */
export async function protectStoredFile(
  deps: PdfProtectDeps,
  settings: ProtectionSettings,
): Promise<ProtectOutcome> {
  const waitMs = deps.saveWaitMs ?? FLATTEN_SAVE_WAIT_MS;
  const stepMs = deps.saveStepMs ?? FLATTEN_SAVE_STEP_MS;
  if (!(await untilSaved(deps.isSaved, waitMs, stepMs))) return failed('unsaved');
  const update = PdfLiveChanges.encode(deps.doc);
  // Read with the update, before anything else can change the document: the changes the rewrite holds.
  const at = await PdfLiveChanges.fingerprint(deps.doc);
  const baked = await deps.engine.bake(update, await bakePictures(update, deps.readPicture));
  if (!baked.ok) return failed(`bake-${baked.refusal}`);
  const written = await deps.engine.protect(baked.bytes, settings);
  if (!written.ok) return written.why === 'owner' ? 'owner' : failed(written.why);
  const removing = settings.open === null && settings.permissions === null;
  // Held before the room is asked: the new file may be opened before the answer arrives.
  const blob = await blobKeyOf(written.bytes);
  if (settings.open !== null) PdfPasswordHandoff.give(blob, settings.open);
  const replaced = await replaceHearingRefusal(deps, {
    tabId: deps.tabId,
    storedFile: deps.storedFile,
    pages: deps.pages,
    reason: removing ? 'unprotected' : 'protected',
    bytes: written.bytes,
    at,
  });
  if (replaced.outcome === 'stored') return 'stored';
  PdfPasswordHandoff.drop(blob);
  if (replaced.outcome !== 'refused') return failed(replaced.outcome);
  debugLog(`[pdf] protection-refused name=${replaced.refusal ?? 'unknown'} tab=${deps.tabId}`);
  return replaced.refusal === 'live_changes_moved' || replaced.refusal === 'stored_file_changed'
    ? 'changed'
    : 'failed';
}
