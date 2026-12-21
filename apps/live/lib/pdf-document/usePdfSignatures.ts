'use client';

// A PDF's certificate signatures, read and checked in the engine's worker once a stored file (docs/specs/035-pdf-
// documents/signing.md "The signatures panel": the check runs when the file opens and again when the stored file
// changes). One read feeds the title row's chip, the signed notice and the Signatures panel; a row past those
// checked on open is checked when asked. What changed after a signature is read when asked, one at a time.
import { useCallback, useEffect, useRef, useState } from 'react';
import type { FileSignature, LaterChanges, PdfEngine } from '@livedoc/pdf-documents';
import { debugLog } from '@/lib/debug-log';

export type PdfSignaturesRead =
  | { readonly phase: 'reading' }
  | { readonly phase: 'failed' }
  | { readonly phase: 'ready'; readonly signatures: readonly FileSignature[] };

/** What changed after a signature, once asked: read, or failed. */
export type LaterChangesRead =
  { readonly phase: 'failed' } | { readonly phase: 'read'; readonly changes: LaterChanges | null };

export type PdfSignatures = {
  readonly read: PdfSignaturesRead;
  /** Checks one signature not yet checked, by its place in the list. */
  readonly check: (at: number) => void;
  /** What changed after each signature asked, by its place; one asked and not yet here is being read. */
  readonly changes: ReadonlyMap<number, LaterChangesRead>;
  /** Reads what changed after a signature, by its place, once a stored file; asked again, nothing. */
  readonly readChanges: (at: number) => void;
  /** The row asked to take focus, by its place, and how many times focus was asked (signing.md "The page button"). */
  readonly focused: { readonly at: number; readonly n: number } | null;
  /** Asks the row at `at` to take focus. */
  readonly focusRow: (at: number) => void;
};

const NO_CHANGES: ReadonlyMap<number, LaterChangesRead> = new Map();

const READING: PdfSignaturesRead = { phase: 'reading' };

export function usePdfSignatures(
  engine: Pick<PdfEngine, 'signatures' | 'checkSignature' | 'laterChanges'> | null,
  // The stored file the engine holds: a new one is read again.
  storedFile: string | null,
): PdfSignatures {
  const [held, setHeld] = useState<{ by: string; read: PdfSignaturesRead } | null>(null);
  useEffect(() => {
    if (!engine || !storedFile) return;
    let gone = false;
    engine.signatures().then(
      (signatures) => {
        if (!gone) setHeld({ by: storedFile, read: { phase: 'ready', signatures } });
      },
      (error: unknown) => {
        debugLog(`[pdf] signatures-failed reason=${String(error)}`);
        if (!gone) setHeld({ by: storedFile, read: { phase: 'failed' } });
      },
    );
    return () => {
      gone = true;
    };
  }, [engine, storedFile]);
  const read = held && held.by === storedFile ? held.read : READING;

  const check = useCallback(
    (at: number) => {
      if (!engine || !storedFile) return;
      void engine.checkSignature(at).then((found) =>
        setHeld((before) => {
          if (!before || before.by !== storedFile || before.read.phase !== 'ready') return before;
          const signatures = before.read.signatures.map((signature, n) =>
            n === at ? { ...signature, check: found } : signature,
          );
          return { by: storedFile, read: { phase: 'ready', signatures } };
        }),
      );
    },
    [engine, storedFile],
  );
  // signing.md "The signatures panel": one signed version open at a time, each read once a stored file.
  const [changed, setChanged] = useState<{
    by: string;
    changes: ReadonlyMap<number, LaterChangesRead>;
  } | null>(null);
  const asked = useRef<{ by: string | null; at: Set<number>; queue: Promise<void> }>({
    by: null,
    at: new Set(),
    queue: Promise.resolve(),
  });
  const readChanges = useCallback(
    (at: number) => {
      if (!engine || !storedFile) return;
      const held = asked.current;
      if (held.by !== storedFile)
        asked.current = { by: storedFile, at: new Set(), queue: Promise.resolve() };
      if (asked.current.at.has(at)) return;
      asked.current.at.add(at);
      const settle = (found: LaterChangesRead) =>
        setChanged((before) => {
          const kept = before?.by === storedFile ? before.changes : NO_CHANGES;
          return { by: storedFile, changes: new Map(kept).set(at, found) };
        });
      asked.current.queue = asked.current.queue.then(() =>
        engine.laterChanges(at).then(
          (changes) =>
            settle(changes === 'unreadable' ? { phase: 'failed' } : { phase: 'read', changes }),
          (error: unknown) => {
            debugLog(`[pdf] later-changes-failed reason=${String(error)}`);
            settle({ phase: 'failed' });
          },
        ),
      );
    },
    [engine, storedFile],
  );
  const changes = changed && changed.by === storedFile ? changed.changes : NO_CHANGES;
  const [focused, setFocused] = useState<{ at: number; n: number } | null>(null);
  const focusRow = useCallback(
    (at: number) => setFocused((before) => ({ at, n: (before?.n ?? 0) + 1 })),
    [],
  );
  return { read, check, changes, readChanges, focused, focusRow };
}
