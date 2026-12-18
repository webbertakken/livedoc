'use client';

// Organising pages on a PDF's surface (docs/specs/035-pdf-documents/organising-pages.md): moving, deleting, turning,
// inserting and duplicating, cut, copy and paste, each an Editor's in Editing, composed into the Pages menu's actions
// and what the thumbnails do.
import { useMemo } from 'react';
import type { NamedPlace, PageName } from '@livedoc/pdf-documents';
import type { PdfThumbnailActions } from '@/components/pdf-document/PdfThumbnails';
import type { OfficeActions } from '@/lib/office/office-catalogue';
import { usePdfPageClipboard } from './usePdfPageClipboard';
import { usePdfPageDeletes, type PdfPageDeletes } from './usePdfPageDeletes';
import { usePdfPageInserts, type PdfPageInserts } from './usePdfPageInserts';
import { usePdfPageMoves, type PdfPageMoves } from './usePdfPageMoves';
import { usePdfPageTurns, type PdfPageTurns } from './usePdfPageTurns';
import type { PdfDocumentOpen } from './usePdfDocument';

type Ready = Extract<PdfDocumentOpen, { phase: 'ready' }>;

export type PdfPageOrganising = {
  readonly moves: PdfPageMoves;
  readonly deletes: PdfPageDeletes;
  readonly turns: PdfPageTurns;
  readonly inserts: PdfPageInserts;
  /** The Pages menu's actions. */
  readonly actions: OfficeActions;
  /** What the thumbnails do to pages. */
  readonly thumbnails: PdfThumbnailActions;
};

export function usePdfPageOrganising({
  ready,
  editing,
  page,
  author,
  places,
  onLanded,
}: {
  ready: Ready | null;
  // An Editor in Editing.
  editing: boolean;
  // The page in view, by its index.
  page: number;
  // The display name a delete is made by.
  author: string;
  // The named places, for a link to a place on a page deleted.
  places: readonly Pick<NamedPlace, 'id' | 'page'>[];
  // Keeps the view on a page, by name, wherever it lands.
  onLanded: (name: PageName) => void;
}): PdfPageOrganising {
  const moves = usePdfPageMoves({ ready, editing, page, onLanded });
  const deletes = usePdfPageDeletes({ ready, editing, page, author, places, onLanded });
  const turns = usePdfPageTurns({ ready, editing, page });
  const inserts = usePdfPageInserts({ ready, editing, page, onLanded });
  const move = moves.canMove ? moves.move : null;
  const duplicate = inserts.canInsert ? inserts.duplicate : null;
  const clipboard = usePdfPageClipboard({ pages: ready?.pages ?? null, move, duplicate });
  const actions = useMemo(
    () => ({ ...moves.actions, ...deletes.actions, ...turns.actions, ...inserts.actions }),
    [moves.actions, deletes.actions, turns.actions, inserts.actions],
  );
  const thumbnails = useMemo(
    (): PdfThumbnailActions => ({
      ...(move ? { onMove: move } : {}),
      ...(duplicate ? { onDuplicate: duplicate } : {}),
      ...(deletes.canDelete ? { onDelete: deletes.remove } : {}),
      ...(inserts.canInsert ? { onHold: clipboard.hold, onPaste: clipboard.paste } : {}),
    }),
    [move, duplicate, deletes.canDelete, deletes.remove, inserts.canInsert, clipboard],
  );
  return { moves, deletes, turns, inserts, actions, thumbnails };
}
