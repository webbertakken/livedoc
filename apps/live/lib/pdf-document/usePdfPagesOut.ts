'use client';

// Pages leaving a PDF as new PDF documents, on its surface (docs/specs/035-pdf-documents/organising-pages.md
// "Deleting, extracting and replacing": Extract; "Splitting"; "Combining files"): offered to an Editor or a
// Participant where they may copy out and the file lets its pages be organised, never on a version shown; composed
// with the Pages menu's other actions, which Extract, Split and Combine files join.
import { useMemo } from 'react';
import type { OfficeActions } from '@/lib/office/office-catalogue';
import type { ReadPicture } from './download-pdf';
import type { PdfHome } from './pdf-home';
import type { PdfPageOrganising } from './usePdfPageOrganising';
import type { PdfDocumentOpen } from './usePdfDocument';
import { usePdfPageExtracts, type PdfPageExtracts } from './usePdfPageExtracts';
import { usePdfPageSplits, type PdfPageSplits } from './usePdfPageSplits';
import { usePdfCombineFiles, type PdfCombineFiles } from './usePdfCombineFiles';

export function usePdfPagesOut({
  ready,
  mayCopyOut,
  organising,
  page,
  documentName,
  readStored,
  readPicture,
  place,
  onProblem,
}: {
  ready: Extract<PdfDocumentOpen, { phase: 'ready' }> | null;
  // An Editor or a Participant, where the sharing lets them copy out, on the document itself (not a version).
  mayCopyOut: boolean;
  organising: PdfPageOrganising;
  // The page in view, by its index.
  page: number;
  documentName: string;
  readStored: (() => Promise<Uint8Array<ArrayBuffer>>) | null;
  readPicture: ReadPicture;
  place: { readonly ownerId: string; readonly home: PdfHome; readonly documentId: string };
  onProblem: (problem: string) => void;
}): {
  extracts: PdfPageExtracts;
  splits: PdfPageSplits;
  combines: PdfCombineFiles;
  actions: OfficeActions;
} {
  const offered = mayCopyOut && ready?.permissions.organise === true;
  const shared = { ready, documentName, readStored, readPicture, place, onProblem };
  const extracts = usePdfPageExtracts({
    ...shared,
    canExtract: offered,
    editing: organising.deletes.canDelete,
    page,
    chosen: organising.organise.chosen,
    remove: organising.deletes.remove,
  });
  const splits = usePdfPageSplits({
    ...shared,
    canSplit: offered,
    chosen: organising.organise.chosen,
  });
  const combines = usePdfCombineFiles({
    ready,
    canCombine: offered,
    ...{ documentName, readStored, readPicture, place },
  });
  const actions = useMemo(
    () => ({ ...organising.actions, ...extracts.actions, ...splits.actions, ...combines.actions }),
    [organising.actions, extracts.actions, splits.actions, combines.actions],
  );
  return { extracts, splits, combines, actions };
}
