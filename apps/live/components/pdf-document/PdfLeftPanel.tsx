'use client';

// A PDF document's left side (docs/specs/035-pdf-documents/reading-surface.md "The left panel"): the rail of left
// panels and the one panel open, in the shell's frame, its body the panel's own.
import {
  PDF_MAX_LAYERS,
  type FileSignature,
  type LinkTarget,
  type PageInfo,
  type PdfEngine,
} from '@livedoc/pdf-documents';
import { OfficePanel } from '@/components/office/OfficePanel';
import { OfficePanelRail } from '@/components/office/OfficePanelRail';
import type { OfficePanelsState } from '@/lib/office/useOfficePanels';
import type { PdfMarksStore } from '@/lib/pdf-document/pdf-marks-store';
import type { PdfPageDrawer } from '@/lib/pdf-document/pdf-page-drawer';
import {
  EMBEDDED_FILES_PANEL,
  FIELDS_PANEL,
  LAYERS_PANEL,
  OUTLINE_PANEL,
  SIGNATURES_PANEL,
  THUMBNAILS_PANEL,
} from '@/lib/pdf-document/pdf-panel-specs';
import { PDF_RAIL } from '@/lib/pdf-document/pdf-panels';
import { PdfEmbeddedFilesPanel } from './PdfEmbeddedFilesPanel';
import { PdfFieldsPanel } from './PdfFieldsPanel';
import type { PdfEmbeddedFiles } from '@/lib/pdf-document/usePdfEmbeddedFiles';
import type { PdfFieldsListing } from '@/lib/pdf-document/usePdfFields';
import { PdfLayersPanel } from './PdfLayersPanel';
import { PdfPinnedFilesList } from './PdfPinnedFilesList';
import type { PdfLayerView } from '@/lib/pdf-document/usePdfLayerView';
import { PdfOutlinePanel } from './PdfOutlinePanel';
import type { PdfBookmarkChanging } from './PdfBookmarksList';
import type * as Y from 'yjs';
import type { PdfPlaceEditing } from '@/lib/pdf-document/usePdfPlaceEditing';
import type { PdfPlaces } from '@/lib/pdf-document/usePdfPlaces';
import { PdfDrawnSignaturesList } from './PdfDrawnSignaturesList';
import { PdfSignaturesPanel } from './PdfSignaturesPanel';
import { PdfEarlierSignedVersions, type PdfEarlierSignedSource } from './PdfEarlierSignedVersions';
import type { PdfSignatures } from '@/lib/pdf-document/usePdfSignatures';
import type { PdfVerificationAdding } from '@/lib/pdf-document/usePdfVerificationAdding';
import { PdfThumbnailCopy } from '@/lib/pdf-document/pdf-thumbnails';
import { PdfThumbnails, type PdfThumbnailActions } from './PdfThumbnails';

export function PdfLeftPanel({
  panels,
  tabId,
  pages,
  page,
  engine,
  drawer,
  drawings,
  marks,
  onGoTo,
  onFollow,
  onOpenPdf,
  embeddedFiles,
  layerView,
  fields,
  signatures,
  verificationAdding,
  onViewVersion,
  onCompareVersion = null,
  earlierSigned = null,
  places,
  placeEditing,
  liveChanges,
  bookmarkChanging,
  pageActions,
  onWiden = null,
}: {
  panels: OfficePanelsState;
  tabId: string;
  pages: readonly PageInfo[];
  /** The page in view, by its index. */
  page: number;
  engine: Pick<PdfEngine, 'outline' | 'layers' | 'signatureCertificate'>;
  /** This person's layers (reading-surface.md "Layers"). */
  layerView: Pick<PdfLayerView, 'hidden' | 'setLayer'>;
  drawer: PdfPageDrawer;
  /** How many times each page was drawn again for its text edits (editing-text.md "Together"). */
  drawings?: ReadonlyMap<number, number>;
  marks: PdfMarksStore;
  onGoTo: (index: number) => void;
  /** A bookmark pressed: where it leads. */
  onFollow: (target: LinkTarget | null) => void;
  /** An embedded PDF opened as a new PDF document; answers what to say where it could not be. */
  onOpenPdf: (file: { name: string; bytes: Uint8Array<ArrayBuffer> }) => Promise<string | null>;
  /** The embedded files standing, and changing them in Editing (document-tools.md "Changing embedded files"). */
  embeddedFiles: PdfEmbeddedFiles;
  /** What the Fields panel lists (fields.md "The Fields panel"). */
  fields: PdfFieldsListing;
  /** The file's certificate signatures, read and checked once a stored file (signing.md "The signatures panel"). */
  signatures: PdfSignatures;
  /** A signature row's Add verification information (signing.md "Its button"). */
  verificationAdding: PdfVerificationAdding;
  /** A signature row's View signed version; null where it is not offered. */
  onViewVersion: ((signature: FileSignature) => void) | null;
  /** A signature row's Compare with now; null where it is not offered. */
  onCompareVersion?: ((signature: FileSignature) => void) | null;
  /** The signed versions a rewrite left behind (signing.md "Changes after a signature"); null where none are kept. */
  earlierSigned?: PdfEarlierSignedSource | null;
  /** The named places, for the Outline's Places tab (objects.md "Named places"). */
  places: PdfPlaces;
  /** Adding, renaming and deleting places, in Editing; null elsewhere. */
  placeEditing: PdfPlaceEditing | null;
  /** The live changes: bookmarks changed here, shown over the file's. */
  liveChanges: Y.Doc | null;
  /** Changing bookmarks, in Editing for a session that may; null elsewhere. */
  bookmarkChanging: PdfBookmarkChanging | null;
  /** What the thumbnails do to pages (organising-pages.md); none where pages may not be organised here. */
  pageActions: PdfThumbnailActions;
  /** Opens the organise view from the Thumbnails panel's widening edge; null where it is not offered. */
  onWiden?: (() => void) | null;
}) {
  const open = PDF_RAIL.find(({ spec }) => spec.id === panels.open.left)?.spec ?? null;
  return (
    <>
      <OfficePanelRail panels={PDF_RAIL} actions={panels.actions} />
      {open ? (
        <OfficePanel
          spec={open}
          onClose={() => panels.close('left')}
          focusNonce={panels.focusNonce}
          widen={
            open.id === THUMBNAILS_PANEL.id && onWiden
              ? { label: PdfThumbnailCopy.widen, onWiden }
              : null
          }
        >
          {open.id === THUMBNAILS_PANEL.id ? (
            <PdfThumbnails
              tabId={tabId}
              pages={pages}
              page={page}
              onGoTo={onGoTo}
              drawer={drawer}
              drawings={drawings}
              marks={marks}
              {...pageActions}
            />
          ) : null}
          {open.id === OUTLINE_PANEL.id ? (
            <PdfOutlinePanel
              engine={engine}
              pages={pages}
              page={page}
              places={places}
              placeEditing={placeEditing}
              liveChanges={liveChanges}
              bookmarkChanging={bookmarkChanging}
              onFollow={onFollow}
            />
          ) : null}
          {open.id === EMBEDDED_FILES_PANEL.id ? (
            <>
              <PdfEmbeddedFilesPanel files={embeddedFiles} onOpenPdf={onOpenPdf} />
              <PdfPinnedFilesList marks={marks} pages={pages} />
            </>
          ) : null}
          {open.id === LAYERS_PANEL.id ? (
            <PdfLayersPanel
              engine={engine}
              hidden={layerView.hidden}
              onSet={layerView.setLayer}
              most={PDF_MAX_LAYERS}
            />
          ) : null}
          {open.id === SIGNATURES_PANEL.id ? (
            <>
              <PdfSignaturesPanel
                signatures={signatures}
                engine={engine}
                verificationAdding={verificationAdding}
                onViewVersion={onViewVersion}
                onCompareVersion={onCompareVersion}
              />
              {earlierSigned ? <PdfEarlierSignedVersions {...earlierSigned} /> : null}
              <PdfDrawnSignaturesList marks={marks} pages={pages} onGoTo={onGoTo} />
            </>
          ) : null}
          {open.id === FIELDS_PANEL.id ? (
            <PdfFieldsPanel
              read={fields.read}
              filled={fields.filled}
              onGo={fields.onGo}
              reorder={fields.reorder}
              calculation={fields.calculation}
              detection={fields.detection}
              onGoToPage={fields.onGoToPage}
            />
          ) : null}
        </OfficePanel>
      ) : null}
    </>
  );
}
