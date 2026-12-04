'use client';

// A PDF's certificate signatures, read and checked in the engine's worker once a stored file (docs/specs/035-pdf-
// documents/signing.md "The signatures panel": the check runs when the file opens and again when the stored file
// changes). One read feeds the title row's chip, the signed notice and the Signatures panel; a row past those
// checked on open is checked when asked.
import { useCallback, useEffect, useState } from 'react';
import type { FileSignature, PdfEngine } from '@livedoc/pdf-documents';
import { debugLog } from '@/lib/debug-log';

export type PdfSignaturesRead =
  | { readonly phase: 'reading' }
  | { readonly phase: 'failed' }
  | { readonly phase: 'ready'; readonly signatures: readonly FileSignature[] };

export type PdfSignatures = {
  readonly read: PdfSignaturesRead;
  /** Checks one signature not yet checked, by its place in the list. */
  readonly check: (at: number) => void;
};

const READING: PdfSignaturesRead = { phase: 'reading' };

export function usePdfSignatures(
  engine: Pick<PdfEngine, 'signatures' | 'checkSignature'> | null,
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
  return { read, check };
}
