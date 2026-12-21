'use client';

// Edit > Remove all links (docs/specs/035-pdf-documents/objects.md "Links": Edit): every link of the pages, the file's
// own and those added, counted first and asked about; confirmed, all are deleted as one step of undo. Where the pages
// hold none, it says so. An Editor's, in Editing.
import { useCallback, useMemo, useState, type ReactNode } from 'react';
import type * as Y from 'yjs';
import {
  PdfChange,
  PdfChangeset,
  PdfLiveChanges,
  type PageInfo,
  type PdfEngine,
} from '@livedoc/pdf-documents';
import { ConfirmDialog } from '@/components/dialogs/ConfirmDialog';
import { debugLog } from '@/lib/debug-log';
import type { OfficeActions } from '@/lib/office/office-catalogue';
import { track } from '@/lib/telemetry';
import { REMOVE_ALL_LINKS } from './pdf-menus';
import { PDF_LOCAL_ORIGIN, type PdfUndo } from './pdf-undo';

/** Said where the pages hold no link (objects.md "Links": Edit). */
export const NO_LINKS = 'This PDF has no links.';
export const REMOVE_ALL_LINKS_CONFIRM = 'Remove all';

/** What the links are read from and deleted in: the open file's engine, live changes, pages and undo. */
export type PdfRemoveAllLinksLive = {
  readonly engine: Pick<PdfEngine, 'links'>;
  readonly binding: { readonly doc: Y.Doc };
  readonly pages: readonly Pick<PageInfo, 'name'>[];
  readonly undo: Pick<PdfUndo, 'step'> | null;
};

/** Every link of the pages as changes that delete it: the file's own not yet deleted, then those added. */
export async function removalsOfAllLinks(live: PdfRemoveAllLinksLive): Promise<PdfChange[]> {
  const { doc } = live.binding;
  const removed = PdfLiveChanges.removed(doc);
  const read = await Promise.all(live.pages.map((_page, index) => live.engine.links(index)));
  const ids = new Set(
    read.flat().flatMap(({ id }) => (id !== null && !removed.has(id) ? [id] : [])),
  );
  return [
    ...[...ids].map((id) => PdfChange.removeFromFile(id, 'link')),
    ...PdfLiveChanges.addedLinks(doc).map(({ page, name }) =>
      PdfChange.removeAddedObject(page, name),
    ),
  ];
}

export function usePdfRemoveAllLinks(
  live: PdfRemoveAllLinksLive | null,
  offered: boolean,
  onProblem: (problem: string) => void,
): { actions: OfficeActions; dialog: ReactNode } {
  const [asking, setAsking] = useState<readonly PdfChange[] | null>(null);

  const ask = useCallback(() => {
    if (!live) return;
    removalsOfAllLinks(live).then(
      (changes) => {
        if (changes.length === 0) onProblem(NO_LINKS);
        else setAsking(changes);
      },
      (error: unknown) => debugLog('[pdf] links-removed-failed', error),
    );
  }, [live, onProblem]);

  const confirm = useCallback(() => {
    const changes = asking;
    setAsking(null);
    const first = live?.pages[0]?.name;
    if (!live || !changes || !first) return;
    const apply = () => {
      const result = PdfChangeset.apply(live.binding.doc, changes, PDF_LOCAL_ORIGIN);
      return result.ok ? null : result.refusal;
    };
    const refusal = live.undo ? live.undo.step({ page: first }, apply) : apply();
    if (refusal) {
      debugLog(`[pdf] links-removed-failed reason=${refusal}`);
      return;
    }
    track('Pdf', 'Deleted', 'AllLinks');
    debugLog(`[pdf] links-removed count=${changes.length}`);
  }, [asking, live]);

  const actions = useMemo(
    (): OfficeActions => (offered && live ? { [REMOVE_ALL_LINKS]: { run: ask } } : {}),
    [offered, live, ask],
  );
  const count = asking?.length ?? 0;
  const dialog = (
    <ConfirmDialog
      open={offered && asking !== null}
      title="Remove all links"
      message={`Remove all ${count} ${count === 1 ? 'link' : 'links'} from this PDF?`}
      confirmLabel={REMOVE_ALL_LINKS_CONFIRM}
      onConfirm={confirm}
      onCancel={() => setAsking(null)}
    />
  );
  return { actions, dialog };
}
