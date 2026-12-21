// A person's redaction code sets (docs/specs/035-pdf-documents/redaction-and-protection.md "Redaction codes"): read
// from LiveDoc once the dialog opens, oldest first, held for the page so every PDF open shares one read; and each change
// the dialog makes: checked here first and said by name, then LiveDoc's at once, the sets as LiveDoc answered. A change
// that fails is said and the sets read again.
import { useEffect, useSyncExternalStore } from 'react';
import {
  PDF_REDACTION_CODE_SETS_MAX,
  PDF_REDACTION_CODES_MAX,
  type RedactionCode,
  type RedactionCodeSetRecord,
} from '@livedoc/pdf-documents';
import {
  apiCreateRedactionCodeSet,
  apiDeleteRedactionCodeSet,
  apiListRedactionCodeSets,
  apiUpdateRedactionCodeSet,
} from '@/lib/api/redaction-codes';
import { debugLog } from '@/lib/debug-log';
import { createListeners } from '@/lib/listeners';

export type RedactionCodeSetsPhase = 'idle' | 'loading' | 'ready' | 'failed';

export type RedactionCodeSetsRead = {
  readonly phase: RedactionCodeSetsPhase;
  readonly sets: readonly RedactionCodeSetRecord[];
};

/** What the dialog says of a change. */
export const REDACTION_CODES_COPY = {
  reading: 'Reading your redaction codes…',
  readFailed: "Couldn't read your redaction codes.",
  none: 'No code sets. Make one with New set.',
  noName: 'Give the set a name.',
  noWords: 'Give the code its words.',
  twice: 'This set has that code already.',
  tooManyCodes: `A set holds at most ${PDF_REDACTION_CODES_MAX} codes.`,
  tooManySets: `You can keep at most ${PDF_REDACTION_CODE_SETS_MAX} code sets.`,
  failed: "Couldn't save that change. Try again.",
  tooLong: 'Too long for overlay text. Tick fewer codes.',
} as const;

export type CodeSetChanged =
  { readonly ok: true } | { readonly ok: false; readonly problem: string };

const IDLE: RedactionCodeSetsRead = { phase: 'idle', sets: [] };
const DONE: CodeSetChanged = { ok: true };
const said = (problem: string): CodeSetChanged => ({ ok: false, problem });

const reads = new Map<string, RedactionCodeSetsRead>();
const listeners = createListeners();

const set = (ownerId: string, read: RedactionCodeSetsRead) => {
  reads.set(ownerId, read);
  listeners.notify();
};

export const redactionCodeSetsOf = (ownerId: string): RedactionCodeSetsRead =>
  reads.get(ownerId) ?? IDLE;

/** Reads an owner's sets from LiveDoc, once; a read that failed is tried again by the next call. */
export function loadRedactionCodeSets(ownerId: string): void {
  const { phase, sets } = redactionCodeSetsOf(ownerId);
  if (phase === 'loading' || phase === 'ready') return;
  set(ownerId, { phase: 'loading', sets });
  apiListRedactionCodeSets(ownerId).then(
    (read) => {
      debugLog(`[pdf] redaction-codes-read sets=${read.length}`);
      set(ownerId, { phase: 'ready', sets: read });
    },
    (error: unknown) => {
      debugLog('[pdf] redaction-codes-failed reason=list', String(error));
      set(ownerId, { phase: 'failed', sets: [] });
    },
  );
}

/** An owner's sets, read once `enabled`; none before. */
export function useRedactionCodeSets(ownerId: string, enabled: boolean): RedactionCodeSetsRead {
  useEffect(() => {
    if (enabled) loadRedactionCodeSets(ownerId);
  }, [ownerId, enabled]);
  const read = useSyncExternalStore(
    listeners.subscribe,
    () => redactionCodeSetsOf(ownerId),
    () => IDLE,
  );
  return enabled ? read : IDLE;
}

/** Runs a change on LiveDoc and keeps what it answered; a failure said, and the sets read again. */
async function changed(
  ownerId: string,
  reason: string,
  run: () => Promise<
    (sets: readonly RedactionCodeSetRecord[]) => readonly RedactionCodeSetRecord[]
  >,
): Promise<CodeSetChanged> {
  try {
    const next = await run();
    set(ownerId, { phase: 'ready', sets: next(redactionCodeSetsOf(ownerId).sets) });
    debugLog(`[pdf] redaction-codes-changed how=${reason}`);
    return DONE;
  } catch (error) {
    debugLog(`[pdf] redaction-codes-failed reason=${reason}`, String(error));
    set(ownerId, { phase: 'idle', sets: redactionCodeSetsOf(ownerId).sets });
    loadRedactionCodeSets(ownerId);
    return said(REDACTION_CODES_COPY.failed);
  }
}

const replacing =
  (made: RedactionCodeSetRecord) =>
  (sets: readonly RedactionCodeSetRecord[]): readonly RedactionCodeSetRecord[] =>
    sets.map((kept) => (kept.id === made.id ? made : kept));

/** A new set, empty, named; last among them. */
export function makeCodeSet(ownerId: string, typed: string): Promise<CodeSetChanged> {
  const name = typed.trim();
  if (name === '') return Promise.resolve(said(REDACTION_CODES_COPY.noName));
  if (redactionCodeSetsOf(ownerId).sets.length >= PDF_REDACTION_CODE_SETS_MAX)
    return Promise.resolve(said(REDACTION_CODES_COPY.tooManySets));
  const id = `codes-${crypto.randomUUID()}`;
  return changed(ownerId, 'made', async () => {
    const made = await apiCreateRedactionCodeSet(ownerId, { id, name, codes: [] });
    return (sets) => [...sets, made];
  });
}

/** A set renamed. */
export function renameCodeSet(
  ownerId: string,
  codeSet: RedactionCodeSetRecord,
  typed: string,
): Promise<CodeSetChanged> {
  const name = typed.trim();
  if (name === '') return Promise.resolve(said(REDACTION_CODES_COPY.noName));
  if (name === codeSet.name) return Promise.resolve(DONE);
  return changed(ownerId, 'renamed', async () =>
    replacing(await apiUpdateRedactionCodeSet(ownerId, codeSet.id, { name })),
  );
}

/** A set deleted with its codes. */
export function deleteCodeSet(
  ownerId: string,
  codeSet: RedactionCodeSetRecord,
): Promise<CodeSetChanged> {
  return changed(ownerId, 'deleted', async () => {
    await apiDeleteRedactionCodeSet(ownerId, codeSet.id);
    return (sets) => sets.filter((kept) => kept.id !== codeSet.id);
  });
}

/** A code saved in its set: a new one last (`at` null), or the one at `at` changed. */
export function saveCode(
  ownerId: string,
  codeSet: RedactionCodeSetRecord,
  at: number | null,
  typed: RedactionCode,
): Promise<CodeSetChanged> {
  const code = { code: typed.code.trim(), meaning: typed.meaning.trim() };
  if (code.code === '') return Promise.resolve(said(REDACTION_CODES_COPY.noWords));
  if (codeSet.codes.some((kept, place) => place !== at && kept.code === code.code))
    return Promise.resolve(said(REDACTION_CODES_COPY.twice));
  if (at === null && codeSet.codes.length >= PDF_REDACTION_CODES_MAX)
    return Promise.resolve(said(REDACTION_CODES_COPY.tooManyCodes));
  const codes =
    at === null
      ? [...codeSet.codes, code]
      : codeSet.codes.map((kept, place) => (place === at ? code : kept));
  return changed(ownerId, at === null ? 'code-made' : 'code-changed', async () =>
    replacing(await apiUpdateRedactionCodeSet(ownerId, codeSet.id, { codes })),
  );
}

/** The code at `at` deleted from its set. */
export function deleteCode(
  ownerId: string,
  codeSet: RedactionCodeSetRecord,
  at: number,
): Promise<CodeSetChanged> {
  const codes = codeSet.codes.filter((_, place) => place !== at);
  return changed(ownerId, 'code-deleted', async () =>
    replacing(await apiUpdateRedactionCodeSet(ownerId, codeSet.id, { codes })),
  );
}

/** Reads the sets again after a read that failed (Try again). */
export function retryRedactionCodeSets(ownerId: string): void {
  set(ownerId, { phase: 'idle', sets: [] });
  loadRedactionCodeSets(ownerId);
}

/** For tests: forget every owner's sets. */
export function resetRedactionCodeSets(): void {
  reads.clear();
  listeners.notify();
}
