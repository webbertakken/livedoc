'use client';

// A watermark's picture or PDF, chosen in its dialog (docs/specs/035-pdf-documents/document-tools.md "A watermark"):
// where the deployment keeps files. A picture is read as Insert > Picture reads one, drawn smaller only when asked,
// and kept as a blob of the document as soon as it is read, so the preview draws it; a PDF is read as Insert pages
// from a PDF reads one, its password asked in its row, and kept with its protection lifted, its page 1 until chosen.
// What is read lands in the fields as they then stand, its bytes handed to `onKept` so the preview draws them before
// any change names the blob; a file read after the dialog closed is let go.
import { useCallback, useEffect, useRef, useState } from 'react';
import type { BlobKey } from '@livedoc/document';
import type { PdfEngine } from '@livedoc/pdf-documents';
import { debugLog } from '@/lib/debug-log';
import { browserPictureDrawing } from './custom-stamp-drawing';
import type { PictureDrawing } from './custom-stamp-picture';
import { startPdfEngineWorker } from './pdf-engine-client';
import type { FieldPictureSend } from './pdf-field-picture';
import {
  insertFileOf,
  insertFileTooLarge,
  insertFileUnlocked,
  insertFileUnread,
  keepInsertFile,
  type InsertFile,
} from './pdf-insert-from-pdf';
import { keepPagePicture, PAGE_PICTURE_COPY, sendPagePicture } from './pdf-page-picture';
import { watermarkNameOf, type PdfSheetSourceForm } from './pdf-watermark';

export type PdfWatermarkSourcePicker = {
  /** Whether a file is being read or kept. */
  readonly reading: boolean;
  /** What stopped the last file, as an alert. */
  readonly problem: string | null;
  /** A PDF chosen that asks its password before it is kept; null otherwise. */
  readonly locked: InsertFile | null;
  /** A picture past its size, kept only once the person asks for it smaller; null otherwise. */
  readonly larger: string | null;
  readonly choosePicture: (files: readonly File[]) => Promise<void>;
  readonly scaleDown: () => Promise<void>;
  readonly choosePdf: (files: readonly File[]) => Promise<void>;
  readonly unlock: (password: string) => Promise<void>;
};

export function usePdfWatermarkSource<F extends PdfSheetSourceForm>({
  engine,
  send,
  open,
  amend,
  onKept,
  drawing,
}: {
  engine: Pick<PdfEngine, 'fileFacts' | 'plainFile'> | null;
  // Keeps the file as a blob of the document; null where the deployment keeps no files.
  send: FieldPictureSend | null;
  // Whether the dialog's fields are open: closing them lets go of what is being read.
  open: boolean;
  amend: (patch: (form: F) => F) => void;
  // Told each file kept, by its key: the document serves a blob only once a change names it.
  onKept: (key: BlobKey, bytes: Uint8Array<ArrayBuffer>) => void;
  // How a picture is read and drawn smaller; the browser's where none is given.
  drawing?: PictureDrawing<unknown>;
}): PdfWatermarkSourcePicker {
  const [reading, setReading] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [locked, setLocked] = useState<InsertFile | null>(null);
  const [larger, setLarger] = useState<{ name: string; bytes: Uint8Array<ArrayBuffer> } | null>(
    null,
  );
  const drawn = useRef<PictureDrawing<unknown> | null>(drawing ?? null);
  // The dialog being answered: what lands after it closed is let go.
  const asked = useRef(0);
  const [wasOpen, setWasOpen] = useState(open);
  if (wasOpen !== open) {
    setWasOpen(open);
    setReading(false);
    setProblem(null);
    setLocked(null);
    setLarger(null);
  }
  useEffect(() => {
    asked.current += 1;
  }, [open]);

  const start = useCallback(() => {
    setReading(true);
    setProblem(null);
    setLocked(null);
    setLarger(null);
    return asked.current;
  }, []);

  const keepPicture = useCallback(
    async (name: string, bytes: Uint8Array<ArrayBuffer>, smaller: boolean) => {
      if (!send) return;
      const now = start();
      drawn.current ??= browserPictureDrawing(startPdfEngineWorker) as PictureDrawing<unknown>;
      const read = await keepPagePicture(bytes, drawn.current, smaller);
      if (!read.ok && read.reason !== 'larger')
        debugLog(`[pdf] picture-refused reason=${read.reason}`);
      const kept = read.ok ? await sendPagePicture(read, send) : read;
      if (now !== asked.current) return;
      setReading(false);
      if (kept.ok) {
        onKept(kept.picture.key, read.ok ? read.bytes : bytes);
        amend((form) => ({
          ...form,
          picture: { picture: kept.picture, name: watermarkNameOf(name) },
        }));
        return;
      }
      if (kept.reason === 'larger') return setLarger({ name, bytes });
      setProblem(PAGE_PICTURE_COPY[kept.reason]);
    },
    [send, start, amend, onKept],
  );

  const choosePicture = useCallback(
    async (files: readonly File[]) => {
      const chosen = files[0];
      if (!chosen) return;
      const bytes = await chosen.arrayBuffer().then(
        (buffer) => new Uint8Array(buffer),
        () => null,
      );
      if (!bytes) {
        debugLog('[pdf] picture-refused reason=unreadable');
        return setProblem(PAGE_PICTURE_COPY.unreadable);
      }
      await keepPicture(chosen.name, bytes, false);
    },
    [keepPicture],
  );

  const scaleDown = useCallback(async () => {
    if (larger) await keepPicture(larger.name, larger.bytes, true);
  }, [larger, keepPicture]);

  /** The PDF read, kept once it asks nothing: its key and pages land in the fields, its page 1. */
  const keepPdf = useCallback(
    async (file: InsertFile, now: number) => {
      if (!engine || !send) return;
      if (file.lock) {
        setReading(false);
        return setLocked(file);
      }
      const kept = await keepInsertFile(file, engine, send);
      if (now !== asked.current) return;
      setReading(false);
      setLocked(null);
      if (!kept.ok) {
        debugLog('[pdf] watermark-file reason=not-kept');
        return setProblem(kept.said);
      }
      const pages = file.pages ?? 0;
      onKept(kept.key, kept.bytes);
      amend((form) => ({
        ...form,
        file: { key: kept.key, name: watermarkNameOf(file.name), pages },
        page: '1',
      }));
    },
    [engine, send, amend, onKept],
  );

  const choosePdf = useCallback(
    async (files: readonly File[]) => {
      const chosen = files[0];
      if (!engine || !chosen) return;
      const large = insertFileTooLarge(chosen.name, chosen.size);
      if (large) return setProblem(large.refused);
      const now = start();
      const read = await chosen.arrayBuffer().then(
        (buffer) => insertFileOf({ name: chosen.name, bytes: new Uint8Array(buffer) }, engine),
        () => insertFileUnread(chosen.name),
      );
      if (now !== asked.current) return;
      if ('refused' in read) {
        setReading(false);
        return setProblem(read.refused);
      }
      await keepPdf(read, now);
    },
    [engine, start, keepPdf],
  );

  const unlock = useCallback(
    async (password: string) => {
      if (!engine || !locked) return;
      const now = asked.current;
      setReading(true);
      const read = await insertFileUnlocked(locked, password, engine);
      if (now !== asked.current) return;
      await keepPdf(read, now);
    },
    [engine, locked, keepPdf],
  );

  return {
    reading,
    problem,
    locked,
    larger: larger?.name ?? null,
    choosePicture,
    scaleDown,
    choosePdf,
    unlock,
  };
}
