'use client';

// Naming and restoring a PDF document's versions (docs/specs/035-pdf-documents/version-history.md "The mode",
// "Restoring a version"): an Editor's. A name is given in place on a row or from File > Version history > Name current
// version, removed with an empty one (never from a signed version, whose name is kept); Restore this version is asked
// once, then the room restores it: in its term by one change, in an earlier one by bringing its file back, which every
// surface hears as any replacement. Refusals are said, nothing changed: in the panel, or in the dialog that asked.
import { useCallback, useMemo, useState, type ReactNode } from 'react';
import { PDF_VERSION_NAME_MAX_CHARS } from '@livedoc/pdf-documents';
import { lazyPart } from '@/lib/lazy-part';
import type { OfficeActions } from '@/lib/office/office-catalogue';
import type { OfficeVersionWrites } from '@/components/office/review/OfficeVersionHistory';
import {
  CURRENT_VERSION,
  NAMED_VERSIONS_FULL,
  VERSION_FAILED,
  versionTime,
} from '@/lib/office/office-version-list';
import { ApiError } from '@/lib/api/core';
import type { PdfDocumentScope } from '@/lib/api/pdf-documents';
import {
  apiNameCurrentPdfVersion,
  apiNamePdfVersion,
  apiRestorePdfVersion,
} from '@/lib/api/pdf-versions';
import type { VersionAuthorLabel } from '@/lib/api/text-document-versions';
import { debugLog } from '@/lib/debug-log';
import { NAME_CURRENT_VERSION } from '@/lib/pdf-document/pdf-menus';
import { PDF_VERSION_COPY } from '@/lib/pdf-document/pdf-version-list';
import { track } from '@/lib/telemetry';

// Drawn only when asked for: loaded on first use (performance.md "Loaded on first use").
const NameCurrentVersionDialog = lazyPart('NameCurrentVersionDialog', () =>
  import('@/components/office/review/OfficeVersionDialogs').then((m) => m.NameCurrentVersionDialog),
);
const RestoreVersionDialog = lazyPart('RestoreVersionDialog', () =>
  import('@/components/office/review/OfficeVersionDialogs').then((m) => m.RestoreVersionDialog),
);

/** A refusal as the person is told it. */
export function pdfVersionRefusal(error: unknown): string {
  const code = error instanceof ApiError ? error.code : null;
  if (code === 'named_versions_full') return NAMED_VERSIONS_FULL;
  if (code === 'blob_missing') return PDF_VERSION_COPY.fileGone;
  if (code === 'version_not_found') return PDF_VERSION_COPY.versionGone;
  return VERSION_FAILED;
}

export function usePdfVersionWrites({
  scope,
  local,
  canWrite,
  author,
  say,
  onNamed,
  onRestored,
  termOf,
  now = () => Date.now(),
}: {
  scope: PdfDocumentScope;
  /** A PDF in This Browser: no versions, the item dimmed with why. */
  local: { readonly note: string; readonly hint: string } | null;
  /** An Editor: only they name and restore. */
  canWrite: boolean;
  author?: VersionAuthorLabel;
  /** Says a refusal in the panel. */
  say: (status: string | null) => void;
  /** A name was given or removed: the list is read again. */
  onNamed: () => void;
  /** The PDF was restored: the mode closes. */
  onRestored: () => void;
  /** Whether a version is of an earlier term than now's: its restore brings its file back. */
  termOf: (id: string) => 'same' | 'earlier';
  now?: () => number;
}): { writes: OfficeVersionWrites | null; actions: OfficeActions; dialogs: ReactNode } {
  const [naming, setNaming] = useState<{ error: string | null; busy: boolean } | null>(null);
  const [restoring, setRestoring] = useState<{ id: string; busy: boolean } | null>(null);

  const write = useCallback(
    async (id: string, name: string) => {
      const started = performance.now();
      if (id === CURRENT_VERSION) await apiNameCurrentPdfVersion(scope, name, author);
      else await apiNamePdfVersion(scope, id, name, author);
      if (name) track('Pdf', 'Changed', 'VersionNamed');
      debugLog(
        `[pdf] version-named named=${name !== ''} ms=${Math.round(performance.now() - started)}`,
      );
      onNamed();
    },
    [scope, author, onNamed],
  );

  const name = useCallback(
    (id: string, given: string) => {
      say(null);
      write(id, given).catch((error: unknown) => {
        say(pdfVersionRefusal(error));
        debugLog(`[pdf] version-write-failed reason=name error=${String(error)}`);
      });
    },
    [write, say],
  );

  const restore = useCallback(
    async (id: string) => {
      setRestoring({ id, busy: true });
      const started = performance.now();
      const earlier = termOf(id) === 'earlier';
      try {
        await apiRestorePdfVersion(scope, id, author);
        if (earlier) track('Pdf', 'Changed', 'VersionRestored.Earlier');
        else track('Pdf', 'Changed', 'VersionRestored.Same');
        debugLog(
          `[pdf] version-restored earlier=${earlier} ms=${Math.round(performance.now() - started)}`,
        );
        setRestoring(null);
        onRestored();
      } catch (error: unknown) {
        setRestoring(null);
        say(pdfVersionRefusal(error));
        debugLog(`[pdf] version-write-failed reason=restore error=${String(error)}`);
      }
    },
    [scope, author, termOf, onRestored, say],
  );

  const nameCurrent = useCallback(
    async (given: string) => {
      setNaming({ error: null, busy: true });
      try {
        await write(CURRENT_VERSION, given);
        setNaming(null);
      } catch (error: unknown) {
        setNaming({ error: pdfVersionRefusal(error), busy: false });
        debugLog(`[pdf] version-write-failed reason=name-current error=${String(error)}`);
      }
    },
    [write],
  );

  const writes = useMemo<OfficeVersionWrites | null>(
    () =>
      canWrite
        ? {
            name,
            restore: (id: string) => setRestoring({ id, busy: false }),
            nameMax: PDF_VERSION_NAME_MAX_CHARS,
          }
        : null,
    [canWrite, name],
  );

  const actions = useMemo<OfficeActions>(
    () => ({
      [NAME_CURRENT_VERSION]: local
        ? { run: () => {}, disabled: true, note: local.note, hint: local.hint }
        : canWrite
          ? { run: () => setNaming({ error: null, busy: false }) }
          : { run: () => {}, disabled: true, hint: PDF_VERSION_COPY.editorsName },
    }),
    [local, canWrite],
  );

  const dialogs = (
    <>
      {naming ? (
        <NameCurrentVersionDialog
          placeholder={versionTime(now())}
          maxLength={PDF_VERSION_NAME_MAX_CHARS}
          error={naming.error}
          busy={naming.busy}
          onSave={(given) => void nameCurrent(given)}
          onClose={() => setNaming(null)}
        />
      ) : null}
      {restoring ? (
        <RestoreVersionDialog
          text={PDF_VERSION_COPY.restoreText}
          busy={restoring.busy}
          onRestore={() => void restore(restoring.id)}
          onClose={() => setRestoring(null)}
        />
      ) : null}
    </>
  );
  return { writes, actions, dialogs };
}
