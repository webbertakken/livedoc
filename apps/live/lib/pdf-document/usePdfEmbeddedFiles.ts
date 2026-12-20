'use client';

// The embedded files on a PDF's surface (docs/specs/035-pdf-documents/reading-surface.md "Embedded files";
// document-tools.md "Changing embedded files"): the stored file's, read once a file, with the live changes shown over
// them, as everyone reads them; and, for an Editor in Editing, files added (Add file…, Insert > Embedded file, a
// drop), renamed, described and deleted, each act one step of undo, live for everyone.
import { useCallback, useEffect, useMemo, useState } from 'react';
import type * as Y from 'yjs';
import type { BlobKey } from '@livedoc/document';
import {
  EmbeddedFile,
  EmbeddedFileEntries,
  PDF_EMBEDDED_FILE_MAX_BYTES,
  PDF_EMBEDDED_FILES_MAX,
  PDF_NAME_MAX_CHARS,
  PDF_PROPERTY_MAX_CHARS,
  PdfChange,
  PdfChangeset,
  PdfLiveChanges,
  type EmbeddedFileEntry,
  type EmbeddedFileId,
  type EmbeddedFileRead,
  type EmbeddedFiles,
  type PageName,
  type PdfEngine,
  type ShownEmbeddedFile,
} from '@livedoc/pdf-documents';
import { debugLog } from '@/lib/debug-log';
import type { OfficeActions } from '@/lib/office/office-catalogue';
import { track } from '@/lib/telemetry';
import { chooseFiles, sendChosenFile, type ChosenFile, type SentFile } from './chosen-file';
import { INSERT_EMBEDDED_FILE } from './pdf-menus';
import { PDF_LOCAL_ORIGIN, type PdfUndo } from './pdf-undo';

/** What a person is told as embedded files change (document-tools.md "Changing embedded files", "Errors"). */
export const EMBEDDED_CHANGE_COPY = {
  too_large: 'Files of up to 100 MB can be embedded.',
  files_full: 'Your files are full. Free some space, then try again.',
  failed: 'That file couldn’t be added. Check your connection, then try again.',
  tooMany: 'This PDF has as many embedded files as LiveDoc adds (500).',
  noName: 'A file needs a name.',
  added: (count: number) =>
    count === 1 ? 'Embedded file added.' : `${count} embedded files added.`,
  deleted: 'Embedded file deleted.',
  edited: 'Embedded file changed.',
} as const;

/** The list as it stands: reading, failed, or the files standing. */
export type PdfEmbeddedFilesListing =
  | { readonly phase: 'reading' }
  | { readonly phase: 'failed' }
  | {
      readonly phase: 'ready';
      readonly shown: readonly ShownEmbeddedFile[];
      readonly cut: boolean;
    };

/** A file's new name and description, as the Edit dialog gives them. */
export type EmbeddedFileChange = { readonly name: string; readonly description: string };

/** Changing the list: an Editor's in Editing. */
export type PdfEmbeddedFileChanging = {
  /** Adds the files given, one step; null where the deployment keeps no files. */
  readonly add: ((files: readonly ChosenFile[]) => Promise<void>) | null;
  /** Renames or describes one; answers what is wrong with the change, or null where it was made. */
  readonly edit: (id: EmbeddedFileId, change: EmbeddedFileChange) => string | null;
  readonly remove: (id: EmbeddedFileId) => void;
  /** Whether files are being sent. */
  readonly busy: boolean;
};

export type PdfEmbeddedFiles = {
  readonly listing: PdfEmbeddedFilesListing;
  /** A file's bytes: the stored file's read out of it, an added one's from its blob. */
  readonly readOut: (file: ShownEmbeddedFile) => Promise<EmbeddedFileRead>;
  readonly changing: PdfEmbeddedFileChanging | null;
  /** What was last said of a change, for the panel's live region. */
  readonly said: string;
  readonly actions: OfficeActions;
};

/** The open file as the list needs it; a step is made at its first page. */
type Live = {
  readonly engine: Pick<PdfEngine, 'embeddedFiles' | 'embeddedFile'>;
  readonly binding: { readonly doc: Y.Doc };
  readonly undo: Pick<PdfUndo, 'step'>;
  readonly pages: readonly { readonly name: PageName }[];
};

type Read =
  | { readonly engine: unknown; readonly phase: 'reading' | 'failed' }
  | { readonly engine: unknown; readonly phase: 'ready'; readonly listed: EmbeddedFiles };

/** Several files asked for at once. */
const chooseSeveral = () => chooseFiles(true);

const nameOf = (typed: string): string =>
  EmbeddedFile.of({ name: typed, size: null, type: '', description: '' }).name;

export function usePdfEmbeddedFiles({
  live,
  offered,
  readBlob,
  send = null,
  reveal,
  choose = chooseSeveral,
}: {
  live: Live | null;
  /** An Editor in Editing. */
  offered: boolean;
  readBlob: (key: BlobKey) => Promise<Uint8Array<ArrayBuffer>>;
  /** Keeps a file as a blob of the document; null where the deployment keeps no files. */
  send?: ((key: BlobKey, bytes: Uint8Array<ArrayBuffer>) => Promise<void>) | null;
  /** Shows the Embedded files panel. */
  reveal: () => void;
  choose?: () => Promise<ChosenFile[]>;
}): PdfEmbeddedFiles {
  const engine = live?.engine ?? null;
  const doc = live?.binding.doc ?? null;
  const [read, setRead] = useState<Read>({ engine: null, phase: 'reading' });
  const [entries, setEntries] = useState<{
    doc: Y.Doc | null;
    entries: ReadonlyMap<EmbeddedFileId, EmbeddedFileEntry>;
  }>({ doc: null, entries: new Map() });
  const [busy, setBusy] = useState(false);
  const [said, setSaid] = useState('');

  // The stored file's, read once a file.
  useEffect(() => {
    if (!engine) return;
    let current = true;
    engine.embeddedFiles().then(
      (listed) => {
        if (current) setRead({ engine, phase: 'ready', listed });
      },
      (error: unknown) => {
        debugLog('[pdf] embedded-list-failed', String(error));
        if (current) setRead({ engine, phase: 'failed' });
      },
    );
    return () => {
      current = false;
    };
  }, [engine]);

  // The live changes' entries, as they change, whoever changed them.
  useEffect(() => {
    if (!doc) return;
    const reread = () => setEntries({ doc, entries: PdfLiveChanges.embeddedFiles(doc) });
    reread();
    const root = doc.getMap('document');
    root.observeDeep(reread);
    return () => root.unobserveDeep(reread);
  }, [doc]);
  const held = useMemo(
    () => (entries.doc === doc ? entries.entries : new Map<EmbeddedFileId, EmbeddedFileEntry>()),
    [entries, doc],
  );

  const listed = read.engine === engine && read.phase === 'ready' ? read.listed : null;
  const listing = useMemo((): PdfEmbeddedFilesListing => {
    if (read.engine !== engine || read.phase === 'reading') return { phase: 'reading' };
    if (read.phase === 'failed' || !listed) return { phase: 'failed' };
    return {
      phase: 'ready',
      shown: EmbeddedFileEntries.shown(listed.files, held),
      cut: listed.cut,
    };
  }, [read, engine, listed, held]);
  const standing = listing.phase === 'ready' ? listing.shown.length : 0;

  const readOut = useCallback(
    async (file: ShownEmbeddedFile): Promise<EmbeddedFileRead> => {
      if ('at' in file.from) {
        if (!engine) return { ok: false, refusal: 'unreadable' };
        return engine.embeddedFile(file.from.at);
      }
      try {
        return { ok: true, bytes: await readBlob(file.from.key) };
      } catch (error) {
        debugLog('[pdf] embedded-blob-read-failed', String(error));
        return { ok: false, refusal: 'unreadable' };
      }
    },
    [engine, readBlob],
  );

  /** Makes `changes` one step; false where they were refused, logged. */
  const step = useCallback(
    (changes: readonly PdfChange[], op: 'added' | 'edited' | 'deleted'): boolean => {
      const home = live?.pages[0]?.name;
      if (!live || !home) return false;
      const refusal = live.undo.step({ page: home }, () => {
        const result = PdfChangeset.apply(live.binding.doc, changes, PDF_LOCAL_ORIGIN);
        return result.ok ? null : result.refusal;
      });
      if (refusal) {
        debugLog(`[pdf] embedded-file-refused reason=${refusal}`);
        return false;
      }
      debugLog(`[pdf] embedded-file op=${op} count=${changes.length}`);
      return true;
    },
    [live],
  );

  const add = useCallback(
    async (files: readonly ChosenFile[]) => {
      if (!send || files.length === 0 || busy) return;
      if (standing + files.length > PDF_EMBEDDED_FILES_MAX) {
        debugLog('[pdf] embedded-file-refused reason=too-many');
        setSaid(EMBEDDED_CHANGE_COPY.tooMany);
        return;
      }
      setBusy(true);
      setSaid('');
      const sent: SentFile[] = [];
      try {
        for (const chosen of files) {
          const out = await sendChosenFile(chosen, send, {
            most: PDF_EMBEDDED_FILE_MAX_BYTES,
            failed: '[pdf] embedded-file-send-failed',
          });
          if (!out.ok) {
            debugLog(`[pdf] embedded-file-refused reason=${out.reason}`);
            setSaid(EMBEDDED_CHANGE_COPY[out.reason]);
            return;
          }
          sent.push(out.file);
        }
      } finally {
        setBusy(false);
      }
      const now = Date.now();
      const changes = sent.map((file, at) =>
        PdfChange.addedEmbeddedFile(EmbeddedFileEntries.fresh(), {
          file: file.key,
          name: file.name,
          size: file.size,
          type: file.type,
          description: '',
          added: now + at,
        }),
      );
      if (!step(changes, 'added')) return;
      track('Pdf', 'Added', 'EmbeddedFile');
      setSaid(EMBEDDED_CHANGE_COPY.added(changes.length));
    },
    [send, busy, standing, step],
  );

  const edit = useCallback(
    (id: EmbeddedFileId, change: EmbeddedFileChange): string | null => {
      const name = nameOf(change.name);
      if (name === '') return EMBEDDED_CHANGE_COPY.noName;
      const wanted = {
        name: name.slice(0, PDF_NAME_MAX_CHARS),
        description: change.description.slice(0, PDF_PROPERTY_MAX_CHARS),
      };
      const shown = listing.phase === 'ready' ? listing.shown.find((file) => file.id === id) : null;
      if (!doc || !shown) return null;
      if (shown.file.name === wanted.name && shown.file.description === wanted.description)
        return null;
      const own = listed?.files.find((file) => file.id === id) ?? null;
      const entry = EmbeddedFileEntries.edited(id, held.get(id), own, wanted);
      if (!entry) return null;
      const made = EmbeddedFileEntries.isAdded(entry)
        ? PdfChange.addedEmbeddedFile(id, entry)
        : 'removed' in entry
          ? null
          : PdfChange.editedEmbeddedFile(id, entry);
      if (made && step([made], 'edited')) {
        track('Pdf', 'Changed', 'EmbeddedFile');
        setSaid(EMBEDDED_CHANGE_COPY.edited);
      }
      return null;
    },
    [doc, listing, listed, held, step],
  );

  const remove = useCallback(
    (id: EmbeddedFileId) => {
      if (!step([PdfChange.removeEmbeddedFile(id)], 'deleted')) return;
      track('Pdf', 'Removed', 'EmbeddedFile');
      setSaid(EMBEDDED_CHANGE_COPY.deleted);
    },
    [step],
  );

  const changing = useMemo(
    (): PdfEmbeddedFileChanging | null =>
      offered && live ? { add: send ? add : null, edit, remove, busy } : null,
    [offered, live, send, add, edit, remove, busy],
  );

  const actions: OfficeActions = useMemo(
    () =>
      changing?.add
        ? {
            [INSERT_EMBEDDED_FILE]: {
              run: () => {
                reveal();
                void choose().then((files) => changing.add?.(files));
              },
            },
          }
        : {},
    [changing, reveal, choose],
  );

  return { listing, readOut, changing, said, actions };
}
