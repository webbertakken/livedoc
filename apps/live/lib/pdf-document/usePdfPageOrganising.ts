'use client';

// Organising pages on a PDF's surface (docs/specs/035-pdf-documents/organising-pages.md): moving, deleting, turning,
// cropping, resizing, replacing, labelling, inserting and duplicating, cut, copy and paste, each an Editor's in Editing, composed
// into the Pages menu's actions and what the thumbnails do; and the organise view, whose selection the Pages menu
// takes while it is open.
import { useMemo } from 'react';
import type { NamedPlace, PageName } from '@livedoc/pdf-documents';
import type { PdfThumbnailActions } from '@/components/pdf-document/PdfThumbnails';
import type { OfficeActions } from '@/lib/office/office-catalogue';
import { usePdfOrganiseView, type PdfOrganiseView } from './usePdfOrganiseView';
import { usePdfPageClipboard, type PdfPagesHere } from './usePdfPageClipboard';
import { browserPagesHeld } from './pdf-pages-held';
import { usePdfPagesBetween } from './usePdfPagesBetween';
import { usePdfPageCrops, type PdfPageCrops } from './usePdfPageCrops';
import { usePdfPageResizes, type PdfPageResizes } from './usePdfPageResizes';
import type { PdfScaleDeps } from './pdf-scale-pages';
import { usePdfPageReplace, type PdfPageReplace } from './usePdfPageReplace';
import { usePdfPageLabels, type PdfPageLabels } from './usePdfPageLabels';
import { usePdfPageDeletes, type PdfPageDeletes } from './usePdfPageDeletes';
import { usePdfPageInserts, type PdfPageInserts } from './usePdfPageInserts';
import { usePdfInsertFromPdf, type PdfInsertFromPdf } from './usePdfInsertFromPdf';
import {
  usePdfInsertFromClipboard,
  type PdfInsertFromClipboard,
} from './usePdfInsertFromClipboard';
import type { FieldPictureSend } from './pdf-field-picture';
import { usePdfPageMoves, type PdfPageMoves } from './usePdfPageMoves';
import { usePdfPageTurns, type PdfPageTurns } from './usePdfPageTurns';
import type { PdfDocumentOpen } from './usePdfDocument';

type Ready = Extract<PdfDocumentOpen, { phase: 'ready' }>;

export type PdfPageOrganising = {
  readonly moves: PdfPageMoves;
  readonly deletes: PdfPageDeletes;
  readonly turns: PdfPageTurns;
  readonly crops: PdfPageCrops;
  readonly resizes: PdfPageResizes;
  readonly replace: PdfPageReplace;
  readonly labels: PdfPageLabels;
  readonly inserts: PdfPageInserts;
  readonly fromPdf: PdfInsertFromPdf;
  readonly fromClipboard: PdfInsertFromClipboard;
  readonly organise: PdfOrganiseView;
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
  onOpenPage,
  sendFile = null,
  place = null,
  here,
  scaling = null,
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
  // Takes the reading view to a page, by index: the page the organise view opens.
  onOpenPage: (index: number) => void;
  // Keeps a file as a blob of the document, for Insert from a PDF and Replace; null where the deployment keeps no files.
  sendFile?: FieldPictureSend | null;
  // This document and its owner, for a LiveDoc document inserted or replacing pages; null where it is not offered.
  place?: { readonly ownerId: string; readonly documentId: string } | null;
  // This PDF document, as pages cut or copied here name where they came from.
  here?: PdfPagesHere;
  // How the stored file is rewritten, for a page's content scaled; null where it may not be.
  scaling?: PdfScaleDeps | null;
}): PdfPageOrganising {
  const organise = usePdfOrganiseView({ pages: ready?.pages ?? null, editing, page, onOpenPage });
  const { chosen } = organise;
  const moves = usePdfPageMoves({ ready, editing, page, onLanded, chosen });
  const deletes = usePdfPageDeletes({ ready, editing, page, author, places, onLanded, chosen });
  const turns = usePdfPageTurns({ ready, editing, page, chosen });
  const crops = usePdfPageCrops({ ready, editing, page, chosen });
  const resizes = usePdfPageResizes({ ready, editing, page, chosen, scaling });
  const replace = usePdfPageReplace({ ready, editing, page, chosen, send: sendFile, place });
  const labels = usePdfPageLabels({ ready, editing, page, chosen });
  const inserts = usePdfPageInserts({ ready, editing, page, onLanded, chosen });
  const fromPdf = usePdfInsertFromPdf({
    ready,
    inserts,
    send: sendFile,
    page,
    chosen,
    place,
  });
  const fromClipboard = usePdfInsertFromClipboard({
    ready,
    inserts,
    send: sendFile,
    page,
    chosen,
  });
  const move = moves.canMove ? moves.move : null;
  const duplicate = inserts.canInsert ? inserts.duplicate : null;
  const store = useMemo(() => browserPagesHeld(), []);
  const between = usePdfPagesBetween({ ready, inserts, send: sendFile, store });
  const clipboard = usePdfPageClipboard({
    pages: ready?.pages ?? null,
    move,
    duplicate,
    here,
    between,
    onTaken: deletes.canDelete ? deletes.remove : null,
    store,
  });
  const actions = useMemo(
    () => ({
      ...organise.actions,
      ...moves.actions,
      ...deletes.actions,
      ...turns.actions,
      ...crops.actions,
      ...resizes.actions,
      ...replace.actions,
      ...labels.actions,
      ...inserts.actions,
      ...fromPdf.actions,
      ...fromClipboard.actions,
    }),
    [
      organise.actions,
      moves.actions,
      deletes.actions,
      turns.actions,
      crops.actions,
      resizes.actions,
      replace.actions,
      labels.actions,
      inserts.actions,
      fromPdf.actions,
      fromClipboard.actions,
    ],
  );
  const thumbnails = useMemo(
    (): PdfThumbnailActions => ({
      ...(move ? { onMove: move } : {}),
      ...(duplicate ? { onDuplicate: duplicate } : {}),
      ...(deletes.canDelete ? { onDelete: deletes.remove } : {}),
      ...(inserts.canInsert ? { onHold: clipboard.hold, onPaste: clipboard.paste } : {}),
      ...(move ? { onCarry: clipboard.carry } : {}),
      ...(between ? { onDropPages: clipboard.drop } : {}),
    }),
    [move, duplicate, deletes.canDelete, deletes.remove, inserts.canInsert, clipboard, between],
  );
  return {
    moves,
    deletes,
    turns,
    crops,
    resizes,
    replace,
    labels,
    inserts,
    fromPdf,
    fromClipboard,
    organise,
    actions,
    thumbnails,
  };
}
