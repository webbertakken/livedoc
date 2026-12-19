'use client';

// The organise view (docs/specs/035-pdf-documents/organising-pages.md "The organise view"): over the pages' place, its
// toolbar for the selection and the grid of thumbnails. The reading view stays where it was underneath, so leaving
// finds it on the page it was on.
import type { PageInfo } from '@livedoc/pdf-documents';
import type { OfficeActions } from '@/lib/office/office-catalogue';
import type { PdfMarksStore } from '@/lib/pdf-document/pdf-marks-store';
import type { PdfPageDrawer } from '@/lib/pdf-document/pdf-page-drawer';
import {
  PdfOrganiseViewCopy,
  type PdfOrganiseView as Organise,
} from '@/lib/pdf-document/usePdfOrganiseView';
import { PdfOrganiseGrid } from './PdfOrganiseGrid';
import { PdfOrganiseToolbar } from './PdfOrganiseToolbar';
import type { PdfThumbnailActions } from './PdfThumbnails';

export function PdfOrganiseView({
  tabId,
  pages,
  drawer,
  drawings,
  marks,
  organise,
  actions,
  pageActions,
}: {
  tabId: string;
  pages: readonly PageInfo[];
  drawer: PdfPageDrawer;
  drawings?: ReadonlyMap<number, number>;
  marks: PdfMarksStore;
  organise: Organise;
  /** The Pages menu's actions, taking the selection. */
  actions: OfficeActions;
  /** What the grid does to pages. */
  pageActions: PdfThumbnailActions;
}) {
  return (
    <section
      aria-label={PdfOrganiseViewCopy.name}
      data-pdf-organise-view=""
      className="absolute inset-0 z-30 flex min-h-0 flex-col bg-(--office-ground)"
    >
      <PdfOrganiseToolbar organise={organise} count={pages.length} actions={actions} />
      <PdfOrganiseGrid
        tabId={tabId}
        pages={pages}
        drawer={drawer}
        drawings={drawings}
        marks={marks}
        organise={organise}
        {...pageActions}
      />
    </section>
  );
}
