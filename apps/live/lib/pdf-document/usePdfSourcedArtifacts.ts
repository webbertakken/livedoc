'use client';

// Page artifacts that draw pictures and PDFs (docs/specs/035-pdf-documents/document-tools.md "A watermark", "A
// background"): those of `usePdfPageArtifacts.ts` whose kind draws blobs of the document, each blob read once and
// handed to the engine with them, the same blobs not handed again; and a picture or PDF chosen in the dialog, kept as
// a blob as it is read (usePdfWatermarkSource.ts), drawn from its own bytes until a change names it.
import { useCallback, useMemo, useRef } from 'react';
import type { BlobKey } from '@livedoc/document';
import type { PdfEngine } from '@livedoc/pdf-documents';
import type { PictureDrawing } from './custom-stamp-picture';
import type { ReadPicture } from './download-pdf';
import { readBlobBytes } from './pdf-blob-bytes';
import type { FieldPictureSend } from './pdf-field-picture';
import type { PdfSheetSourceForm } from './pdf-watermark';
import type { PdfDocumentOpen } from './usePdfDocument';
import {
  usePdfPageArtifacts,
  type PdfArtifactKind,
  type PdfPageArtifacts,
  type ShownArtifact,
} from './usePdfPageArtifacts';
import { usePdfWatermarkSource, type PdfWatermarkSourcePicker } from './usePdfWatermarkSource';

type Ready = Extract<PdfDocumentOpen, { phase: 'ready' }>;

export type PdfSourcedArtifacts<S, F, O> = PdfPageArtifacts<S, F, O> & {
  /** Choosing a picture or a PDF; null where the deployment keeps no files. */
  readonly source: PdfWatermarkSourcePicker | null;
};

export function usePdfSourcedArtifacts<
  S extends { readonly added: number },
  F extends PdfSheetSourceForm,
  O,
>(
  base: PdfArtifactKind<S, F, O>,
  {
    blobOf,
    showWith,
  }: {
    // The blob one draws; null for none.
    blobOf: (set: S) => BlobKey | null;
    // Hands the engine those standing, hidden ones and the bytes of their blobs (none: those handed last).
    showWith: (
      engine: PdfEngine,
      shown: readonly ShownArtifact<S>[],
      hidden: string[],
      sources?: ReadonlyMap<string, Uint8Array>,
    ) => Promise<void>;
  },
  {
    ready,
    editing,
    readPicture,
    send = null,
    drawing,
  }: {
    ready: Ready | null;
    // An Editor in Editing.
    editing: boolean;
    // Reads a picture or PDF they draw from the document.
    readPicture?: ReadPicture;
    // Keeps a picture or PDF chosen as a blob of the document; null where the deployment keeps no files.
    send?: FieldPictureSend | null;
    drawing?: PictureDrawing<unknown>;
  },
): PdfSourcedArtifacts<S, F, O> {
  // Each blob read once a document; and the blobs last handed to each engine, so the same are not handed again.
  const cache = useRef(new Map<string, Promise<Uint8Array | null>>());
  const handed = useRef<{ engine: unknown; keys: string }>({ engine: null, keys: '' });
  const kind = useMemo<PdfArtifactKind<S, F, O>>(
    () => ({
      ...base,
      show: async (engine, shown, hidden) => {
        const keys = [
          ...new Set(
            shown.flatMap(({ set }): BlobKey[] => {
              const key = blobOf(set);
              return key ? [key] : [];
            }),
          ),
        ].sort();
        const named = keys.join(',');
        if (handed.current.engine === engine && handed.current.keys === named)
          return showWith(engine, shown, hidden);
        const sources = await readBlobBytes(keys, readPicture, cache.current);
        // Handed whole, the same are not handed again; with one missing, they are read again next time.
        if (sources.size === keys.length) handed.current = { engine, keys: named };
        return showWith(engine, shown, hidden, sources);
      },
    }),
    [base, blobOf, showWith, readPicture],
  );
  const artifacts = usePdfPageArtifacts(kind, { ready, editing });
  // A file kept in the dialog is drawn from its own bytes: no change names its blob yet.
  const onKept = useCallback((key: BlobKey, bytes: Uint8Array<ArrayBuffer>) => {
    cache.current.set(key, Promise.resolve(bytes));
  }, []);
  const source = usePdfWatermarkSource<F>({
    engine: ready?.engine ?? null,
    send,
    open: artifacts.view.phase === 'editing',
    amend: artifacts.amend,
    onKept,
    drawing,
  });
  return { ...artifacts, source: send ? source : null };
}
