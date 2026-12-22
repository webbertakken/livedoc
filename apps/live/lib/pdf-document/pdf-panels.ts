// A PDF document's rail (docs/specs/035-pdf-documents/reading-surface.md "The left panel"): its left panels
// (pdf-panel-specs.ts), each with its glyph.
import {
  lucideBookmark,
  lucideGalleryVertical,
  lucideLayers,
  lucidePaperclip,
  lucideSignature,
  lucideTextCursorInput,
} from '@livedoc/icons/lucide';
import type { OfficeRailPanel } from '@/components/office/OfficePanelRail';
import {
  EMBEDDED_FILES_PANEL,
  FIELDS_PANEL,
  LAYERS_PANEL,
  OUTLINE_PANEL,
  SIGNATURES_PANEL,
  THUMBNAILS_PANEL,
} from './pdf-panel-specs';

/** The rail's panels, in the spec's order. */
export const PDF_RAIL: readonly OfficeRailPanel[] = [
  { spec: THUMBNAILS_PANEL, icon: lucideGalleryVertical },
  { spec: OUTLINE_PANEL, icon: lucideBookmark },
  { spec: EMBEDDED_FILES_PANEL, icon: lucidePaperclip },
  { spec: LAYERS_PANEL, icon: lucideLayers },
  { spec: SIGNATURES_PANEL, icon: lucideSignature },
  { spec: FIELDS_PANEL, icon: lucideTextCursorInput },
];
