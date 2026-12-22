'use client';

// File > Version history (docs/specs/035-pdf-documents/version-history.md "The mode"): for a Participant or an Editor of
// a PDF stored in LiveDoc, the shell's version-history mode over the whole window, the versions listed and the chosen
// one drawn read-only: its stored file with its live changes as they stood, from the tab's state now, or from an
// earlier term's kept changes. Previous versions opens it on the newest version of an earlier term. In This Browser
// there is no room and no versions, so the items are dimmed and say why. The live surface stays beneath it.
// Show changes ("Show changes") draws what the chosen version changed since the one before it in its term, each in its
// writer's colour, with the keys between changes; a version a replacement opened compares with nothing. The save
// status's "Last edit was …" opens the mode.
import { useCallback, useMemo, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import type {
  AccessLevel,
  PdfVersionDto,
  PdfVersionListDto,
  PdfVersionReadDto,
} from '@livedoc/api-schema';
import { PdfVersionChanges } from '@livedoc/pdf-documents';
import { isBlobKey, type BlobKey } from '@livedoc/document';
import { bytesOfBase64 } from '@livedoc/office-packages';
import { lazyPart } from '@/lib/lazy-part';
import type { OfficeActions } from '@/lib/office/office-catalogue';
import { apiLoadPdfState, type PdfDocumentScope } from '@/lib/api/pdf-documents';
import { apiListPdfVersions, apiReadPdfVersion } from '@/lib/api/pdf-versions';
import { apiReadBlob } from '@/lib/api/files';
import type { VersionAuthorLabel } from '@/lib/api/text-document-versions';
import { debugLog } from '@/lib/debug-log';
import { CURRENT_VERSION, VERSION_FAILED, versionLabel } from '@/lib/office/office-version-list';
import { PREVIOUS_VERSIONS, SEE_VERSION_HISTORY } from '@/lib/pdf-document/pdf-menus';
import {
  pdfHistoryVersionOf,
  pdfStateVersionOf,
  type PdfVersion,
} from '@/lib/pdf-document/pdf-version';
import {
  newestEarlierVersion,
  PDF_VERSION_COPY,
  pdfOfficeVersion,
} from '@/lib/pdf-document/pdf-version-list';
import { track } from '@/lib/telemetry';
import {
  pdfVersionChangesShown,
  pdfVersionDeletionsLine,
  pdfVersionDrawsChanges,
  type PdfVersionChangesShown,
} from '@/lib/pdf-document/pdf-version-changes';
import type {
  PdfVersionChangeStep,
  PdfVersionChangesDrawing,
} from '@/lib/pdf-document/usePdfVersionChangeSteps';
import { TEXT_DOCUMENT_SHORTCUTS } from '@/lib/text-document/text-document-shortcuts';
import type { OfficeVersionChanges } from '@/components/office/review/OfficeVersionHistory';
import { OfficeLastEdit } from '@/components/office/review/OfficeLastEdit';
import { NO_CHANGES_SHOWN, VERSION_CHANGE_KEY_ROWS } from '@/lib/office/office-version-changes';
import { usePdfVersionWrites } from './usePdfVersionWrites';

// Drawn only when asked for: loaded on first use (performance.md "Loaded on first use").
const OfficeVersionHistory = lazyPart('OfficeVersionHistory', () =>
  import('@/components/office/review/OfficeVersionHistory').then((m) => m.OfficeVersionHistory),
);

/** What a dimmed item says in This Browser (version-history.md "What a version is", (default)). */
export const PDF_VERSIONS_LOCAL = {
  note: 'LiveDoc only',
  hint: 'Version history is kept for documents saved in LiveDoc.',
} as const;

type Opened = {
  readonly list: PdfVersionListDto | null;
  /** The tab's live changes now: what the current term's versions are read from. */
  readonly state: Uint8Array | null;
  /** The stored file they are on. */
  readonly stored: BlobKey | null;
  readonly failed: boolean;
};

const NONE: Opened = { list: null, state: null, stored: null, failed: false };

/** The keys between changes: a text document's, so one habit serves both (review-surfaces.md "The keys"). */
const keysOf = (id: string) => TEXT_DOCUMENT_SHORTCUTS.find((row) => row.id === id)!.keys;

/** A version shown: drawn from its term, with what it changed since the one before it; none for one that opened a
 *  stored file, which compares with nothing. */
type Shown = {
  readonly id: string;
  readonly version: PdfVersion;
  readonly changes: PdfVersionChangesShown | null;
};

/** What the version changed, read from its term and the record of who wrote it; none where it opened a stored file. */
function changesOf(read: PdfVersionReadDto, term: Uint8Array, snapshot: Uint8Array) {
  if (read.version.reason !== null) return null;
  const previous = bytesOfBase64(read.previous);
  if (!previous) throw new Error('version: unreadable previous');
  return pdfVersionChangesShown(PdfVersionChanges.between([term], snapshot, previous), read);
}

export function usePdfVersionHistory({
  scope,
  local,
  level,
  author,
  renderVersion,
  onClosed,
  onCompare = null,
  now = () => Date.now(),
}: {
  scope: PdfDocumentScope;
  /** A PDF in This Browser, which keeps no versions. */
  local: boolean;
  /** The session's level on the PDF: a Participant sees, an Editor names and restores. */
  level: AccessLevel;
  author?: VersionAuthorLabel;
  /** A version drawn read-only, as any PDF is drawn; keyed by the version so each opens afresh. */
  renderVersion: (
    version: PdfVersion,
    key: string,
    changes: PdfVersionChangesDrawing | null,
  ) => ReactNode;
  /** The mode left: the pages take the keyboard again. */
  onClosed: () => void;
  /** Compares a version, by its name or its time, with this PDF now (document-tools.md "Comparing"); null for none. */
  onCompare?: ((name: string, version: PdfVersion) => void) | null;
  now?: () => number;
}): {
  actions: OfficeActions;
  mode: ReactNode;
  open: boolean;
  /** Opens the mode on a version (signing.md "Changes after a signature": View signed version). */
  openVersion: (versionId: string) => void;
  /** The save status's "Last edit was …", which opens the mode; none in This Browser. */
  saveDetails: ((close: () => void) => ReactNode) | undefined;
} {
  const [open, setOpen] = useState(false);
  const [opened, setOpened] = useState<Opened>(NONE);
  const [selected, setSelected] = useState(CURRENT_VERSION);
  const [shown, setShown] = useState<Shown | null>(null);
  const [status, setStatus] = useState<string | null>(null);
  // Show changes, on by default as a text document's; kept while the mode is open.
  const [showChanges, setShowChanges] = useState(true);
  // What the keys between changes last went to, for a screen reader; and the shown surface's step.
  const [said, setSaid] = useState('');
  const [stepper, setStepper] = useState<PdfVersionChangeStep | null>(null);
  const onStep = useCallback((step: PdfVersionChangeStep | null) => setStepper(() => step), []);
  const changeKeys = useMemo<OfficeVersionChanges>(
    () => ({
      next: keysOf(VERSION_CHANGE_KEY_ROWS.next),
      previous: keysOf(VERSION_CHANGE_KEY_ROWS.previous),
      onStep: (forward) => {
        if (!stepper) return setSaid(NO_CHANGES_SHOWN);
        void stepper(forward).then((went) => setSaid(went ?? NO_CHANGES_SHOWN));
      },
    }),
    [stepper],
  );
  // The newest ask wins: an answer to an older one is dropped.
  const asked = useRef(0);
  const { ownerId, documentId, tabId, shareCode } = scope;
  const where = useMemo(
    () => ({ ownerId, documentId, tabId, shareCode }),
    [ownerId, documentId, tabId, shareCode],
  );
  const readBlob = useCallback(
    (key: Parameters<typeof apiReadBlob>[1]) => apiReadBlob(where, key),
    [where],
  );

  /** One version, read whole from its term's state; thrown where a part of it cannot be read. */
  const readVersion = useCallback(
    async (id: string, state: Uint8Array, list: PdfVersionListDto) => {
      const read = await apiReadPdfVersion(where, id);
      const earlier = read.version.term < list.term;
      const term = earlier ? bytesOfBase64(read.changes ?? '') : state;
      const snapshot = bytesOfBase64(read.snapshot);
      const blob = read.version.blob;
      if (!term || !snapshot || !isBlobKey(blob)) throw new Error('version: unreadable parts');
      return {
        earlier,
        changes: changesOf(read, term, snapshot),
        version: pdfHistoryVersionOf({ term, snapshot, blob, readBlob }),
      };
    },
    [where, readBlob],
  );

  /** Shows one version, drawn once it is read. */
  const show = useCallback(
    (id: string, state: Uint8Array, list: PdfVersionListDto) => {
      setSelected(id);
      setStatus(null);
      setSaid('');
      const ask = ++asked.current;
      if (id === CURRENT_VERSION) {
        setShown(null);
        return;
      }
      const started = performance.now();
      readVersion(id, state, list)
        .then(({ earlier, changes, version }) => {
          if (ask !== asked.current) return;
          setShown({ id, version, changes });
          debugLog(
            `[pdf] version-shown earlier=${earlier} changes=${changes ? pdfVersionDrawsChanges(changes) : 'none'} ms=${Math.round(performance.now() - started)}`,
          );
        })
        .catch((error: unknown) => {
          if (ask !== asked.current) return;
          setShown(null);
          setStatus(PDF_VERSION_COPY.unreadable);
          debugLog(`[pdf] version-unreadable error=${String(error)}`);
        });
    },
    [readVersion],
  );

  /** Opens the mode: the list and the state now read, then the version asked for shown (the current one by default). */
  const load = useCallback(
    (first: 'current' | 'earlier' | { readonly id: string } = 'current') => {
      const ask = ++asked.current;
      const started = performance.now();
      setOpened(NONE);
      setSelected(CURRENT_VERSION);
      setShown(null);
      setStatus(null);
      Promise.all([apiListPdfVersions(where), apiLoadPdfState(where)]).then(
        ([list, state]) => {
          if (ask !== asked.current) return;
          setOpened({ list, state: state.update, stored: state.storedFile, failed: false });
          debugLog(
            `[pdf] version-history-opened versions=${list.versions.length} ms=${Math.round(performance.now() - started)}`,
          );
          if (first === 'current') return;
          // signing.md "Changes after a signature": View signed version, on the version it names.
          if (first !== 'earlier') return show(first.id, state.update, list);
          // version-history.md "The mode": Previous versions, on the newest of an earlier term; said where none is.
          const earlier = newestEarlierVersion(list.versions, list.term);
          if (earlier) show(earlier.id, state.update, list);
          else setStatus(PDF_VERSION_COPY.noEarlierFile);
        },
        (error: unknown) => {
          if (ask !== asked.current) return;
          setOpened({ ...NONE, failed: true });
          debugLog(`[pdf] version-history-failed reason=load error=${String(error)}`);
        },
      );
    },
    [where, show],
  );

  const reloadList = useCallback(() => {
    apiListPdfVersions(where).then(
      (list) => setOpened((was) => (was.state ? { ...was, list } : was)),
      (error: unknown) => {
        setStatus(VERSION_FAILED);
        debugLog(`[pdf] version-history-failed reason=list error=${String(error)}`);
      },
    );
  }, [where]);

  const close = useCallback(() => {
    asked.current += 1;
    setOpen(false);
    setOpened(NONE);
    setShown(null);
    setShowChanges(true);
    setSaid('');
    onClosed();
  }, [onClosed]);

  const select = useCallback(
    (id: string) => {
      if (opened.state && opened.list) show(id, opened.state, opened.list);
    },
    [opened, show],
  );

  // document-tools.md "Comparing": the version, under its name or its time, beside this PDF now.
  const compare = useCallback(
    (id: string) => {
      const version = opened.list?.versions.find((v) => v.id === id);
      if (!onCompare || !opened.state || !opened.list || !version) return;
      const name = versionLabel(pdfOfficeVersion(version), now());
      readVersion(id, opened.state, opened.list).then(
        (read) => onCompare(name, read.version),
        (error: unknown) => {
          setStatus(PDF_VERSION_COPY.unreadable);
          debugLog(`[pdf] version-unreadable error=${String(error)}`);
        },
      );
    },
    [onCompare, opened, readVersion, now],
  );

  const termOf = useCallback(
    (id: string): 'same' | 'earlier' => {
      const version = opened.list?.versions.find((v) => v.id === id);
      return version && opened.list && version.term < opened.list.term ? 'earlier' : 'same';
    },
    [opened.list],
  );

  const versionWrites = usePdfVersionWrites({
    scope: where,
    local: local ? PDF_VERSIONS_LOCAL : null,
    canWrite: level === 'edit',
    author,
    say: setStatus,
    onNamed: reloadList,
    onRestored: close,
    termOf,
    now,
  });

  const openHistory = useCallback(
    (first: 'current' | 'earlier' | { readonly id: string }) => {
      track('Pdf', 'Opened', 'VersionHistory');
      setOpen(true);
      load(first);
    },
    [load],
  );

  const actions = useMemo<OfficeActions>(() => {
    const dimmed = { run: () => {}, disabled: true, ...PDF_VERSIONS_LOCAL };
    return {
      [SEE_VERSION_HISTORY]: local ? dimmed : { run: () => openHistory('current') },
      [PREVIOUS_VERSIONS]: local ? dimmed : { run: () => openHistory('earlier') },
      ...versionWrites.actions,
    };
  }, [local, openHistory, versionWrites.actions]);

  const versions = useMemo(
    () => opened.list?.versions.map((version: PdfVersionDto) => pdfOfficeVersion(version)) ?? null,
    [opened.list],
  );
  // The live changes as they are now, drawn read-only beside the list.
  const current = useMemo(
    () =>
      opened.state && opened.stored
        ? pdfStateVersionOf({ update: opened.state, blob: opened.stored, readBlob })
        : null,
    [opened.state, opened.stored, readBlob],
  );

  // What Show changes draws on the version shown, and what the panel says of it: the deletions counted, or that a
  // version which opened a stored file shows none.
  const drawing = useMemo<PdfVersionChangesDrawing | null>(
    () => (shown?.changes && showChanges ? { shown: shown.changes, onStep } : null),
    [shown, showChanges, onStep],
  );
  const changesNote =
    !shown || !showChanges
      ? null
      : shown.changes === null
        ? NO_CHANGES_SHOWN
        : shown.changes.deleted.map(pdfVersionDeletionsLine).join('. ') || null;

  // Drawn outside the surface, so the surface's shortcut layer never hears the keys pressed in it.
  const history = open
    ? createPortal(
        <OfficeVersionHistory
          versions={versions}
          failed={opened.failed}
          selected={selected}
          now={now()}
          status={status}
          onSelect={select}
          onRetry={() => load()}
          onClose={close}
          writes={opened.state ? versionWrites.writes : null}
          onCompare={onCompare && opened.state ? compare : null}
          changes={changeKeys}
          said={said}
          note={changesNote}
          showChanges={
            selected === CURRENT_VERSION ? null : { checked: showChanges, onChange: setShowChanges }
          }
        >
          {shown
            ? renderVersion(shown.version, shown.id, drawing)
            : current
              ? renderVersion(current, CURRENT_VERSION, null)
              : null}
        </OfficeVersionHistory>,
        document.body,
      )
    : null;
  const saveDetails = useMemo(
    () =>
      local
        ? undefined
        : (closeDetails: () => void) => (
            <OfficeLastEdit
              read={() => apiListPdfVersions(where).then((list) => list.lastEdit)}
              onOpen={() => {
                closeDetails();
                openHistory('current');
              }}
            />
          ),
    [local, openHistory, where],
  );
  const openVersion = useCallback((id: string) => openHistory({ id }), [openHistory]);
  return {
    actions,
    open,
    openVersion,
    saveDetails,
    mode: (
      <>
        {history}
        {versionWrites.dialogs}
      </>
    ),
  };
}
