// A PDF document's left panels (docs/specs/035-pdf-documents/reading-surface.md "The left panel"), as the office
// shell's panels (office-shell.md "Side panels"), each with its glyph on the rail. Only built panels are declared:
// the rest of View's panel items are drawn dimmed, "Coming soon", and have no button on the rail.
import {
  lucideBookmark,
  lucideGalleryVertical,
  lucideLayers,
  lucidePaperclip,
  lucideSignature,
  lucideTextCursorInput,
} from '@livedoc/icons/lucide';
import type { OfficeRailPanel } from '@/components/office/OfficePanelRail';
import type { OfficePanelSpec } from '@/lib/office/office-panels';
import {
  PANEL_COMMENTS,
  PANEL_EMBEDDED_FILES,
  PANEL_FIELDS,
  PANEL_LAYERS,
  PANEL_OUTLINE,
  PANEL_SIGNATURES,
  PANEL_THUMBNAILS,
} from './pdf-menus';

export const THUMBNAILS_PANEL: OfficePanelSpec = {
  id: 'thumbnails',
  title: 'Thumbnails',
  side: 'left',
  item: PANEL_THUMBNAILS,
};

export const OUTLINE_PANEL: OfficePanelSpec = {
  id: 'outline',
  title: 'Outline',
  side: 'left',
  item: PANEL_OUTLINE,
};

export const EMBEDDED_FILES_PANEL: OfficePanelSpec = {
  id: 'embedded-files',
  title: 'Embedded files',
  side: 'left',
  item: PANEL_EMBEDDED_FILES,
};

export const LAYERS_PANEL: OfficePanelSpec = {
  id: 'layers',
  title: 'Layers',
  side: 'left',
  item: PANEL_LAYERS,
};

/** The Signatures panel (signing.md "The signatures panel"): every certificate signature, checked, in every mode. */
export const SIGNATURES_PANEL: OfficePanelSpec = {
  id: 'signatures',
  title: 'Signatures',
  side: 'left',
  item: PANEL_SIGNATURES,
};

/** The Fields panel (fields.md "The Fields panel"): every field in tab order, in every mode. */
export const FIELDS_PANEL: OfficePanelSpec = {
  id: 'fields',
  title: 'Fields',
  side: 'left',
  item: PANEL_FIELDS,
};

/** The comments panel (comments.md "The comments panel"), on the right: everyone's who reads the PDF. */
export const COMMENTS_PANEL: OfficePanelSpec = {
  id: 'comments',
  title: 'Comments',
  side: 'right',
  item: PANEL_COMMENTS,
};

/** The rail's panels, in the spec's order. */
export const PDF_RAIL: readonly OfficeRailPanel[] = [
  { spec: THUMBNAILS_PANEL, icon: lucideGalleryVertical },
  { spec: OUTLINE_PANEL, icon: lucideBookmark },
  { spec: EMBEDDED_FILES_PANEL, icon: lucidePaperclip },
  { spec: LAYERS_PANEL, icon: lucideLayers },
  { spec: SIGNATURES_PANEL, icon: lucideSignature },
  { spec: FIELDS_PANEL, icon: lucideTextCursorInput },
];

export const PDF_PANELS: readonly OfficePanelSpec[] = [
  ...PDF_RAIL.map((panel) => panel.spec),
  COMMENTS_PANEL,
];
