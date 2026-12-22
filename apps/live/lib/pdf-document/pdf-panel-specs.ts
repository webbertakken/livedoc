// A PDF document's side panels (docs/specs/035-pdf-documents/reading-surface.md "The left panel"; comments.md "The
// comments panel"), as the office shell's panels (office-shell.md "Side panels"), and the menu items that open them.
// Only built panels are declared: the rest of View's panel items are drawn dimmed, "Coming soon". Apart from the
// menus and the rail's glyphs, so the first pages keep an open panel's place without them.
import type { OfficePanelSpec } from '@/lib/office/office-panels';

/** View > Thumbnails: the left panel's (reading-surface.md "The left panel"). */
export const PANEL_THUMBNAILS = 'panel-thumbnails';
/** View > Outline: the file's bookmarks (reading-surface.md "Outline"). */
export const PANEL_OUTLINE = 'panel-outline';
/** View > Embedded files: the files the PDF carries (reading-surface.md "Embedded files"). */
export const PANEL_EMBEDDED_FILES = 'panel-embedded-files';
/** View > Layers: the file's PDF layers, shown or hidden for one person (reading-surface.md "Layers"). */
export const PANEL_LAYERS = 'panel-layers';
/** View > Signatures: the file's certificate signatures, each checked (signing.md "The signatures panel"). */
export const PANEL_SIGNATURES = 'panel-signatures';
export const PANEL_FIELDS = 'panel-fields';
/** View > Comments: every thread of the PDF (comments.md "The comments panel"). */
export const PANEL_COMMENTS = 'panel-comments';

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

export const PDF_PANELS: readonly OfficePanelSpec[] = [
  THUMBNAILS_PANEL,
  OUTLINE_PANEL,
  EMBEDDED_FILES_PANEL,
  LAYERS_PANEL,
  SIGNATURES_PANEL,
  FIELDS_PANEL,
  COMMENTS_PANEL,
];
