// docs/specs/035-pdf-documents/editing-modes.md "Switching", "Share roles"; reading-surface.md "Menus", "The
// toolbar"; keyboard-shortcuts.md: a PDF document's modes, menus, toolbar and shortcuts as the office shell's data.
import { describe, expect, it } from 'vitest';
import { TURN_ITEMS } from './pdf-mark-turns';
import { FLIP_ITEMS } from './usePdfObjectActions';
import { ARRANGE_ITEMS } from './usePdfObjectOrder';
import {
  ALIGN_ITEMS as ALIGN_OBJECT_ITEMS,
  CENTRE_ITEMS,
  DISTRIBUTE_ITEMS,
  MATCH_ITEMS,
} from './usePdfObjectAlign';
import { TAB_ORDER_ITEMS } from './usePdfFieldTabOrder';
import { catalogueFaults, catalogueItems, visibleMenus } from '@/lib/office/office-catalogue';
import { levelInMode, modesFor, startingMode } from '@/lib/office/office-mode';
import { visibleToolbar } from '@/lib/office/office-toolbar';
import { SHELL_BOUND_ITEMS } from '@/lib/office/office-catalogue';
import {
  OFFICE_HELP_IMPROVE_ITEM,
  OFFICE_HELP_ITEMS,
  OFFICE_REPORT_ABUSE_ITEM,
} from '@/lib/office/office-help-pages';
import {
  COPY,
  CUT,
  PASTE,
  DUPLICATE,
  DARK_PAGES,
  DELETE_MARKS,
  DOWNLOAD_PDF,
  DOWNLOAD_PDF_FLATTENED,
  DOWNLOAD_PDF_PAGES,
  DOWNLOAD_PDF_WITHOUT_COMMENTS,
  DOWNLOAD_PICTURES,
  DOWNLOAD_TEXT,
  OPEN_AS_TEXT_DOCUMENT,
  NAME_CURRENT_VERSION,
  SEE_VERSION_HISTORY,
  PREVIOUS_VERSIONS,
  FLATTEN_BOTH,
  FLATTEN_FIELDS,
  FLATTEN_MARKS,
  REDUCE_FILE_SIZE,
  INCLUDE_RECOGNISED_TEXT,
  REVIEW_RECOGNISED_TEXT,
  PROTECT_REMOVE_HIDDEN,
  PROTECT_REMOVE_PROTECTION,
  PROTECT_SET_PASSWORDS,
  REPLACE_FILE,
  COMPARE,
  RECOGNISE_TEXT,
  DOWNLOAD_SUMMARY_PDF,
  DOWNLOAD_SUMMARY_TEXT,
  GROUP_MARKS,
  MARK_PROPERTIES,
  UNGROUP_MARKS,
  FORMAT_COLOUR,
  FORMAT_FILL_COLOUR,
  FILL_IN_HIGHLIGHT_FIELDS,
  FILL_IN_NEXT_FIELD,
  FILL_IN_CLEAR_ALL_FIELDS,
  PAGES_CROP,
  PAGES_DELETE,
  PAGES_REPLACE,
  PAGES_RESIZE,
  PAGES_LABELS,
  DOCUMENT_PROPERTIES,
  INSERT_BOOKMARK,
  INSERT_BOOKMARKS_FROM_HEADINGS,
  INSERT_HEADER_FOOTER_ADD,
  INSERT_HEADER_FOOTER_REMOVE,
  INSERT_HEADER_FOOTER_UPDATE,
  INSERT_PAGE_NUMBERS,
  INSERT_WATERMARK_ADD,
  INSERT_WATERMARK_REMOVE,
  INSERT_WATERMARK_UPDATE,
  INSERT_BACKGROUND_ADD,
  INSERT_EMBEDDED_FILE,
  INSERT_FIELD,
  PREPARE_FIELDS,
  PREVIEW_FIELDS,
  FIELD_PROPERTIES,
  CREATE_FIELD_COPIES,
  DUPLICATE_FIELDS_ACROSS,
  SHOW_TAB_ORDER,
  INSERT_BACKGROUND_REMOVE,
  INSERT_BACKGROUND_UPDATE,
  PAGES_EXTRACT,
  PAGES_SPLIT,
  COMBINE_FILES,
  PAGES_DUPLICATE,
  PAGES_INSERT_BLANK,
  PAGES_INSERT_PDF,
  PAGES_INSERT_DOCUMENT,
  PAGES_INSERT_CLIPBOARD,
  PAGES_REVERSE,
  ORGANISE_PAGES,
  PAGES_MOVE,
  FILL_IN_IMPORT_FIELD_DATA,
  FILL_IN_EXPORT_FIELD_DATA,
  DOWNLOAD_FIELD_DATA,
  FIND,
  FIND_AND_REPLACE,
  GO_TO_FIRST_PAGE,
  GO_TO_LAST_PAGE,
  GO_TO_NEXT_PAGE,
  GO_TO_NEXT_VIEW,
  GO_TO_PAGE,
  GO_TO_PREVIOUS_PAGE,
  GO_TO_PREVIOUS_VIEW,
  PAGE_DISPLAY_CONTINUOUS,
  PAGE_DISPLAY_COVER,
  PAGE_DISPLAY_SINGLE,
  PAGE_DISPLAY_TWO,
  PAGE_DISPLAY_TWO_CONTINUOUS,
  INSERT_COMMENT,
  INSERT_TEXT_BOX,
  INSERT_LINK,
  REMOVE_ALL_LINKS,
  CREATE_ADDRESS_LINKS,
  LINK_PROPERTIES,
  EDIT_OBJECTS,
  EDIT_TEXT,
  INSERT_PICTURE,
  REPLACE_PICTURE,
  CROP_PICTURE,
  PICTURE_ALT_TEXT,
  SAVE_PICTURE,
  PDF_MENUS,
  PDF_ZOOM_MENU_PERCENTS,
  PRINT,
  READ_MODE,
  FULL_SCREEN,
  REDO,
  ROTATE_VIEW_CLOCKWISE,
  ROTATE_VIEW_COUNTERCLOCKWISE,
  SELECT_ALL,
  STAMP_CUSTOM,
  STAMP_DYNAMIC,
  STAMP_MANAGE,
  STAMP_STANDARD,
  SIGN_CERTIFICATE_SIGNATURE,
  SIGN_TIME_STAMP,
  SIGN_DRAWN_SIGNATURE,
  SIGN_INITIALS,
  TOOL_ARROW,
  TOOL_CALLOUT,
  TOOL_NOTE,
  TOOL_INSERT_TEXT,
  REPLACE_TEXT,
  TOOL_PINNED_FILE,
  REDACT_MARK,
  REDACT_MARK_PAGES,
  REDACT_FIND,
  REDACT_APPLY,
  LOCK_MARKS,
  TOOL_DRAWING,
  TOOL_ERASE,
  TOOL_ELLIPSE,
  TOOL_POLYGON,
  TOOL_CLOUD,
  TOOL_CONNECTED_LINES,
  TOOL_LINE,
  TOOL_RECTANGLE,
  TOOL_HIGHLIGHT,
  TOOL_TICK,
  TOOL_CROSS,
  TOOL_DOT,
  TOOL_CIRCLE,
  TOOL_FILL_LINE,
  TOOL_FILL_TEXT,
  TOOL_HAND,
  TOOL_ZOOM,
  ZOOM_TO_SELECTION,
  TAKE_A_SNAPSHOT,
  TOOL_SELECT,
  SHOW_MARKS,
  TOOL_SQUIGGLY,
  TOOL_STRIKETHROUGH,
  TOOL_TEXT,
  TOOL_UNDERLINE,
  UNDO,
  ZOOM_ACTUAL_SIZE,
  ZOOM_FIT_PAGE,
  ZOOM_FIT_WIDTH,
  ZOOM_IN,
  ZOOM_OUT,
  zoomPercentId,
} from './pdf-menus';
import {
  PANEL_COMMENTS,
  PANEL_EMBEDDED_FILES,
  PANEL_FIELDS,
  PANEL_LAYERS,
  PANEL_OUTLINE,
  PANEL_SIGNATURES,
  PANEL_THUMBNAILS,
} from './pdf-panel-specs';
import { PDF_MODES, type PdfMode } from './pdf-modes';
import { PDF_PAGE_TURN_ITEMS } from './pdf-page-turn';
import { PDF_SHORTCUTS, PDF_TOOL_KEYS } from './pdf-shortcuts';
import {
  TEXT_BOLD,
  TEXT_ITALIC,
  TEXT_SIZE_DOWN,
  TEXT_SPACING,
  TEXT_SPLIT_BOX,
  TEXT_JOIN_BOXES,
  TEXT_LIST_ITEMS,
  TEXT_SIZE_UP,
  TEXT_STRIKETHROUGH,
  TEXT_SUBSCRIPT,
  TEXT_SUPERSCRIPT,
  TEXT_UNDERLINE,
} from './pdf-menus';
import {
  ALIGN_ITEMS,
  COMB_ITEM,
  END_ITEMS,
  OPACITY_ITEMS,
  STYLE_ITEMS,
  WIDTH_ITEMS,
} from './pdf-mark-restyle';
import {
  PAGE_DISPLAY_CONTROL,
  pdfToolbar,
  SHAPE_TOOLS,
  DRAWING_TOOLS,
  TEXT_MARK_TOOLS,
  STAMP_TOOLS,
  TYPED_TOOLS,
  FILL_TOOLS,
  SIGN_TOOLS,
} from './pdf-toolbar';

// The toolbar lists the surface binds (pdf-view-actions.ts).
const CHOICES = [PAGE_DISPLAY_CONTROL];

describe("a PDF document's editing modes", () => {
  it('declares Reviewing, Editing and Viewing, in that order', () => {
    expect(PDF_MODES.map((m) => [m.label, m.description, m.level, m.drawnAt])).toEqual([
      ['Reviewing', 'Mark text, comment, fill in and sign', 'participate', 'participate'],
      ['Editing', 'Change the pages themselves', 'edit', 'edit'],
      ['Viewing', 'Read or print the PDF', 'view', 'view'],
    ]);
  });

  // "Share roles": Editor: all three; Participant: Viewing and Reviewing; Viewer: Viewing.
  it('lists the modes each level reaches', () => {
    const ids = (level: 'edit' | 'participate' | 'view') =>
      modesFor(PDF_MODES, level).map((m) => m.mode);
    expect(ids('edit')).toEqual(['reviewing', 'editing', 'viewing']);
    expect(ids('participate')).toEqual(['reviewing', 'viewing']);
    expect(ids('view')).toEqual(['viewing']);
  });

  // "A person starts in Reviewing, or in Viewing when their level allows no more"; an Editor starts in Reviewing too.
  it('starts a person in Reviewing, a Viewer in Viewing', () => {
    expect(startingMode(PDF_MODES, 'edit')).toBe('reviewing');
    expect(startingMode(PDF_MODES, 'participate')).toBe('reviewing');
    expect(startingMode(PDF_MODES, 'view')).toBe('viewing');
  });

  it('never draws the menus for more than the mode or the level', () => {
    expect(levelInMode(PDF_MODES, 'edit', 'reviewing')).toBe('participate');
    expect(levelInMode(PDF_MODES, 'edit', 'viewing')).toBe('view');
    expect(levelInMode(PDF_MODES, 'view', 'reviewing')).toBe('view');
  });
});

describe("a PDF document's menus and toolbar", () => {
  const BOUND = [
    ...SHELL_BOUND_ITEMS,
    // usePdfDownloads.ts: File > Download (files-print-and-sync.md "Downloading").
    DOWNLOAD_PDF,
    DOWNLOAD_PDF_FLATTENED,
    DOWNLOAD_PDF_WITHOUT_COMMENTS,
    DOWNLOAD_PDF_PAGES,
    DOWNLOAD_PICTURES,
    DOWNLOAD_TEXT,
    OPEN_AS_TEXT_DOCUMENT,
    // usePdfVersionHistory.tsx: File > Version history (version-history.md "The mode").
    NAME_CURRENT_VERSION,
    SEE_VERSION_HISTORY,
    PREVIOUS_VERSIONS,
    // usePdfFlatten.ts: Tools > Flatten (document-tools.md "Flattening").
    FLATTEN_MARKS,
    FLATTEN_FIELDS,
    FLATTEN_BOTH,
    // usePdfReduce.ts: Tools > Reduce file size (document-tools.md "Reducing file size").
    REDUCE_FILE_SIZE,
    // usePdfIncludeRecognised.ts: Tools > Include recognised text (scans.md "Writing it into the file").
    INCLUDE_RECOGNISED_TEXT,
    // usePdfProtect.ts: Tools > Protect (redaction-and-protection.md "Protection").
    PROTECT_SET_PASSWORDS,
    PROTECT_REMOVE_PROTECTION,
    // usePdfHiddenInformation.ts: Tools > Protect > Remove hidden information.
    PROTECT_REMOVE_HIDDEN,
    // usePdfReplaceFile.ts: File > Replace file (files-print-and-sync.md "Replacing").
    REPLACE_FILE,
    // usePdfCompare.ts: Tools > Compare (document-tools.md "Comparing").
    COMPARE,
    // usePdfRecognition.ts: Tools > Recognise text (scans.md "Recognising").
    RECOGNISE_TEXT,
    // usePdfRecognisedReview.ts: Tools > Review recognised text (scans.md "Reviewing recognised text").
    REVIEW_RECOGNISED_TEXT,
    // usePdfCommentsSummary.ts: File > Download > Comments summary (comments.md "Summary").
    DOWNLOAD_SUMMARY_PDF,
    DOWNLOAD_SUMMARY_TEXT,
    PRINT,
    UNDO,
    REDO,
    TOOL_SELECT,
    // usePdfMarkTools.ts: Tools > Hand and Zoom (reading-surface.md "The toolbar").
    TOOL_HAND,
    TOOL_ZOOM,
    // usePdfZoomArea.ts: View > Zoom > Zoom to selection.
    ZOOM_TO_SELECTION,
    // usePdfSnapshot.ts: Edit > Take a snapshot (reading-surface.md "Edit").
    TAKE_A_SNAPSHOT,
    // usePdfMarkSelection.ts: Edit > Delete, Format > Group and Ungroup (marks.md "Changing a mark").
    DELETE_MARKS,
    GROUP_MARKS,
    UNGROUP_MARKS,
    // usePdfMarkProperties.ts: Format > Properties.
    MARK_PROPERTIES,
    // usePdfMarkTurns.ts: Format > Rotate, the selected marks that turn.
    ...Object.keys(TURN_ITEMS),
    // usePdfMarkRestyle.ts: Format > Opacity, Line width, Line style, Line ends and Align text, of the selected marks.
    ...Object.keys(OPACITY_ITEMS),
    ...Object.keys(ALIGN_ITEMS),
    COMB_ITEM,
    ...Object.keys(WIDTH_ITEMS),
    ...Object.keys(STYLE_ITEMS),
    ...Object.keys(END_ITEMS),
    // pdf-look-controls.ts: Format > Colour and Fill colour open the toolbar's.
    FORMAT_COLOUR,
    FORMAT_FILL_COLOUR,
    // usePdfMarkTools.ts: the text tools (marks.md "Making a mark").
    TOOL_HIGHLIGHT,
    TOOL_UNDERLINE,
    TOOL_STRIKETHROUGH,
    TOOL_SQUIGGLY,
    TOOL_DRAWING,
    TOOL_ERASE,
    TOOL_TEXT,
    TOOL_CALLOUT,
    TOOL_NOTE,
    TOOL_INSERT_TEXT,
    REPLACE_TEXT,
    TOOL_PINNED_FILE,
    // usePdfRedactionTool.ts: Tools > Redact > Mark for redaction (redaction-and-protection.md "Marking").
    REDACT_MARK,
    // usePdfRedactPages.ts: Tools > Redact > Mark pages… (redaction-and-protection.md "A redaction mark").
    REDACT_MARK_PAGES,
    // usePdfRedactFind.ts: Tools > Redact > Find text to redact ("Finding text to redact").
    REDACT_FIND,
    REDACT_APPLY,
    LOCK_MARKS,
    // usePdfToolControl.ts: the shape tools.
    TOOL_LINE,
    TOOL_ARROW,
    TOOL_RECTANGLE,
    TOOL_ELLIPSE,
    TOOL_POLYGON,
    TOOL_CLOUD,
    TOOL_CONNECTED_LINES,
    // usePdfToolControl.ts: the fill marks' tools (fields.md "Placing a fill mark").
    TOOL_TICK,
    TOOL_CROSS,
    TOOL_DOT,
    TOOL_CIRCLE,
    TOOL_FILL_LINE,
    TOOL_FILL_TEXT,
    // usePdfStampTool.ts: Insert > Stamp's categories built (marks.md "Stamps").
    STAMP_STANDARD,
    STAMP_DYNAMIC,
    STAMP_CUSTOM,
    STAMP_MANAGE,
    // usePdfSignTool.ts: Insert > Signature's drawn signatures (signing.md "Drawn signatures").
    SIGN_DRAWN_SIGNATURE,
    SIGN_INITIALS,
    // usePdfCertificateSigning.ts: signing with a certificate (signing.md "Certificate signatures").
    SIGN_CERTIFICATE_SIGNATURE,
    // usePdfTimeStamping.ts: a time stamp alone (signing.md "A time stamp alone").
    SIGN_TIME_STAMP,
    // usePdfFieldHighlight.ts, usePdfFieldTabbing.ts: Tools > Fill in (fields.md "Filling").
    FILL_IN_HIGHLIGHT_FIELDS,
    FILL_IN_NEXT_FIELD,
    FILL_IN_CLEAR_ALL_FIELDS,
    // usePdfFieldData.ts: field data, exported from Tools > Fill in and File > Download, imported (fields.md "Field data").
    FILL_IN_IMPORT_FIELD_DATA,
    FILL_IN_EXPORT_FIELD_DATA,
    DOWNLOAD_FIELD_DATA,
    // usePdfPageMoves.ts: Pages > Move to… (organising-pages.md "Keyboard and accessibility").
    PAGES_MOVE,
    // usePdfPageDeletes.ts: Pages > Delete and ⌘⇧D (organising-pages.md "Deleting, extracting and replacing").
    PAGES_DELETE,
    // usePdfPageTurns.ts: Pages > Rotate (organising-pages.md "Rotating, cropping and resizing").
    ...Object.keys(PDF_PAGE_TURN_ITEMS),
    // usePdfPageInserts.ts: Pages > Duplicate, Insert > Blank page and Reverse order (organising-pages.md "Moving and
    // duplicating", "Inserting").
    PAGES_DUPLICATE,
    PAGES_INSERT_BLANK,
    PAGES_REVERSE,
    // usePdfInsertFromPdf.ts: Pages > Insert > From a PDF… and From a LiveDoc document… (organising-pages.md
    // "Inserting").
    PAGES_INSERT_PDF,
    PAGES_INSERT_DOCUMENT,
    // usePdfInsertFromClipboard.ts: Pages > Insert > From the clipboard (organising-pages.md "Inserting").
    PAGES_INSERT_CLIPBOARD,
    // usePdfPageCrops.ts: Pages > Crop… (organising-pages.md "Rotating, cropping and resizing").
    PAGES_CROP,
    // usePdfPageResizes.ts: Pages > Resize… (organising-pages.md "Rotating, cropping and resizing").
    PAGES_RESIZE,
    // usePdfPageReplace.ts: Pages > Replace… (organising-pages.md "Deleting, extracting and replacing").
    PAGES_REPLACE,
    // usePdfPageLabels.ts: Pages > Page labels… (organising-pages.md "Page labels").
    PAGES_LABELS,
    // usePdfDocumentProperties.ts: File > Properties (document-tools.md "Properties").
    DOCUMENT_PROPERTIES,
    // usePdfBookmarkChanging.ts: Insert > Bookmark (document-tools.md "Changing bookmarks").
    INSERT_BOOKMARK,
    // usePdfBookmarksFromHeadings.ts: Insert > Bookmarks from headings (document-tools.md).
    INSERT_BOOKMARKS_FROM_HEADINGS,
    // usePdfHeaderFooters.ts: Insert > Header and footer (document-tools.md "Headers and footers").
    INSERT_HEADER_FOOTER_ADD,
    INSERT_HEADER_FOOTER_UPDATE,
    INSERT_HEADER_FOOTER_REMOVE,
    INSERT_PAGE_NUMBERS,
    // usePdfWatermarks.ts: Insert > Watermark (document-tools.md "Watermarks").
    INSERT_WATERMARK_ADD,
    INSERT_WATERMARK_UPDATE,
    INSERT_WATERMARK_REMOVE,
    // usePdfBackgrounds.ts: Insert > Background (document-tools.md "Backgrounds").
    INSERT_BACKGROUND_ADD,
    INSERT_BACKGROUND_UPDATE,
    INSERT_BACKGROUND_REMOVE,
    // usePdfEmbeddedFiles.ts: Insert > Embedded file (document-tools.md "Changing embedded files").
    INSERT_EMBEDDED_FILE,
    // usePdfFieldBuilding.ts: Insert > Field ▸ and Tools > Prepare fields (building-fields.md "The field tools").
    ...Object.values(INSERT_FIELD),
    PREPARE_FIELDS,
    // usePdfFieldPreview.ts: Tools > Preview fields (building-fields.md "The field tools": Preview).
    PREVIEW_FIELDS,
    // usePdfFieldProperties.ts: Format > Field properties (building-fields.md "Properties").
    FIELD_PROPERTIES,
    // usePdfPageExtracts.ts: Pages > Extract… (organising-pages.md "Deleting, extracting and replacing").
    PAGES_EXTRACT,
    // usePdfPageSplits.ts: Pages > Split… (organising-pages.md "Splitting").
    PAGES_SPLIT,
    // usePdfCombineFiles.ts: Pages > Combine files… (organising-pages.md "Combining files").
    COMBINE_FILES,
    // usePdfOrganiseView.ts: Pages > Organise pages and its toolbar button (organising-pages.md "The organise view").
    ORGANISE_PAGES,
    COPY,
    SELECT_ALL,
    FIND,
    // usePdfFind.ts: Edit > Find and replace, in Editing (editing-text.md "Find and replace").
    FIND_AND_REPLACE,
    // useOfficeMode.ts: View > Mode, one item a mode (editing-modes.md "Switching").
    'mode-reviewing',
    'mode-editing',
    'mode-viewing',
    // usePdfMarksShown.ts: View > Marks.
    SHOW_MARKS,
    // pdf-view-actions.ts: View > Page display, Zoom and Go to.
    PAGE_DISPLAY_SINGLE,
    PAGE_DISPLAY_CONTINUOUS,
    PAGE_DISPLAY_TWO,
    PAGE_DISPLAY_TWO_CONTINUOUS,
    PAGE_DISPLAY_COVER,
    ZOOM_IN,
    ZOOM_OUT,
    ZOOM_FIT_WIDTH,
    ZOOM_FIT_PAGE,
    ZOOM_ACTUAL_SIZE,
    ...PDF_ZOOM_MENU_PERCENTS.map(zoomPercentId),
    GO_TO_FIRST_PAGE,
    GO_TO_LAST_PAGE,
    GO_TO_PREVIOUS_PAGE,
    GO_TO_NEXT_PAGE,
    GO_TO_PAGE,
    // usePdfViewHistory.ts: Previous view and Next view.
    GO_TO_PREVIOUS_VIEW,
    GO_TO_NEXT_VIEW,
    ROTATE_VIEW_CLOCKWISE,
    ROTATE_VIEW_COUNTERCLOCKWISE,
    // pdf-panels.ts: the left panels built (reading-surface.md "The left panel").
    PANEL_THUMBNAILS,
    PANEL_OUTLINE,
    PANEL_EMBEDDED_FILES,
    PANEL_LAYERS,
    PANEL_SIGNATURES,
    PANEL_FIELDS,
    // pdf-panels.ts, usePdfThreads.ts: the comments panel and Comment on the selection (comments.md).
    PANEL_COMMENTS,
    INSERT_COMMENT,
    // usePdfReadMode.ts, usePdfFullScreen.ts: one person's room for the pages.
    READ_MODE,
    FULL_SCREEN,
    // usePdfDarkPages.ts: bound in the dark scheme.
    DARK_PAGES,
    // usePdfTextFormat.ts: the caret's text box's formats (editing-text.md "Formatting").
    TEXT_BOLD,
    TEXT_ITALIC,
    TEXT_UNDERLINE,
    TEXT_STRIKETHROUGH,
    TEXT_SUPERSCRIPT,
    TEXT_SUBSCRIPT,
    TEXT_SIZE_UP,
    TEXT_SIZE_DOWN,
    // usePdfTextSpacing.ts: Format > Spacing, the caret's box's spacing in the side panel.
    TEXT_SPACING,
    TEXT_SPLIT_BOX,
    TEXT_JOIN_BOXES,
    ...Object.values(TEXT_LIST_ITEMS),
    // usePdfTextBoxToolAction.ts: the Text box tool (editing-text.md "Boxes as objects").
    INSERT_TEXT_BOX,
    // usePdfLinkTool.tsx: the Link tool (objects.md "Links").
    INSERT_LINK,
    // usePdfRemoveAllLinks.tsx: Edit > Remove all links (objects.md "Links").
    REMOVE_ALL_LINKS,
    // usePdfAddressLinks.tsx: Edit > Create links from addresses (objects.md "Links").
    CREATE_ADDRESS_LINKS,
    // usePdfLinkProperties.ts: Format > Link properties (objects.md "Links": Link properties).
    LINK_PROPERTIES,
    // usePdfObjectActions.ts: the Object tool and Format > Flip (objects.md "Selecting", "Placing").
    EDIT_OBJECTS,
    // pdf-edit-text.ts: Edit > Edit text, the toolbar's Edit text (reading-surface.md "Edit").
    EDIT_TEXT,
    ...Object.keys(FLIP_ITEMS),
    // usePdfObjectClipboard.ts: Edit > Cut, Paste and Duplicate of the objects selected (objects.md "Arranging").
    CUT,
    PASTE,
    DUPLICATE,
    // usePdfObjectOrder.ts: Format > Arrange on the object selected (objects.md "Arranging").
    ...Object.keys(ARRANGE_ITEMS),
    // usePdfObjectAlign.ts and usePdfFieldArrange.ts: Format > Align objects, Distribute, Match size, Centre on page.
    ...Object.keys(ALIGN_OBJECT_ITEMS),
    ...Object.keys(CENTRE_ITEMS),
    // usePdfFieldCopies.ts: Format > Create multiple copies… (building-fields.md "The copies' grid").
    CREATE_FIELD_COPIES,
    // usePdfFieldsAcrossPages.ts: Format > Duplicate across pages… (building-fields.md "Across pages").
    DUPLICATE_FIELDS_ACROSS,
    // usePdfFieldTabOrder.ts: Format > Tab order ▸ (building-fields.md "Tab order and calculation order").
    ...Object.keys(TAB_ORDER_ITEMS),
    SHOW_TAB_ORDER,
    ...Object.keys(DISTRIBUTE_ITEMS),
    ...Object.keys(MATCH_ITEMS),
    // Format > Crop puts the picture selected into cropping (objects.md "Pictures": Crop).
    CROP_PICTURE,
    // usePdfPictures.ts: Insert > Picture and Format's Replace picture, Alt text and Save picture (objects.md
    // "Pictures").
    INSERT_PICTURE,
    REPLACE_PICTURE,
    PICTURE_ALT_TEXT,
    SAVE_PICTURE,
  ];

  it('has no built item nothing runs, no shortcut its registry lacks, no id twice', () => {
    expect(
      catalogueFaults(PDF_MENUS, { bound: BOUND, shortcuts: PDF_SHORTCUTS.map((row) => row.id) }),
    ).toEqual([]);
  });

  // office-shell.md "Menus as data": what is not built is `comingSoon`, so what is built is exactly what runs.
  it('calls built what the surface or the shell runs, and nothing else', () => {
    const built = catalogueItems(PDF_MENUS)
      .filter(({ item }) => item.status === 'built')
      .map(({ item }) => item.id);
    // File > Open is the shell's, handed a PDF's opening (usePdfOpening.ts); so are Move to trash, Help, Report a bug
    // (the shell's help-improve) and Report abuse. File > Make a copy is the shell's, a PDF's asking first
    // (live-editing-and-storage.md "Copies, the Trash and versions"). Help's other pages are a text document's alone.
    const waiting = new Set([
      ...OFFICE_HELP_ITEMS.filter(
        (id) => !['help', OFFICE_HELP_IMPROVE_ITEM, OFFICE_REPORT_ABUSE_ITEM].includes(id),
      ),
    ]);
    expect(built.toSorted()).toEqual(BOUND.filter((id) => !waiting.has(id)).toSorted());
  });

  // office-shell.md "Toolbar": a control that runs a menu item shares the item's id, so one binding serves both.
  it('builds a control as far as the menu item it runs, for the same levels', () => {
    const items = new Map(catalogueItems(PDF_MENUS).map(({ item }) => [item.id, item]));
    const shared = PDF_MODES.flatMap((mode) => pdfToolbar(mode.mode))
      .flatMap((group) => group.controls)
      .filter((control) => items.has(control.id));
    expect(shared.length).toBeGreaterThan(15);
    for (const control of shared) {
      const item = items.get(control.id)!;
      expect([control.id, control.status, control.level]).toEqual([
        item.id,
        item.status,
        item.level,
      ]);
    }
  });

  it('gives no two controls of a toolbar one id', () => {
    for (const mode of PDF_MODES) {
      const ids = pdfToolbar(mode.mode).flatMap((group) => group.controls.map((c) => c.id));
      expect(new Set(ids).size, mode.label).toBe(ids.length);
    }
  });

  it('binds each built mode’s menu item to its mode', () => {
    const items = catalogueItems(PDF_MENUS).map(({ item }) => item.id);
    for (const mode of PDF_MODES) expect(items).toContain(mode.item);
  });

  // reading-surface.md "Share roles": an item above the session's level is not drawn.
  it('shows a Viewer the download and no tool that marks', () => {
    const actions = Object.fromEntries(
      [
        ...BOUND,
        TEXT_MARK_TOOLS,
        TYPED_TOOLS,
        DRAWING_TOOLS,
        SHAPE_TOOLS,
        STAMP_TOOLS,
        FILL_TOOLS,
        SIGN_TOOLS,
      ].map((id) => [id, { run: () => {} }]),
    );
    const seen = (level: 'view' | 'participate') =>
      catalogueItems(visibleMenus(PDF_MENUS, level, actions)).map(({ item }) => item.id);
    expect(seen('view')).toContain(DOWNLOAD_PDF);
    expect(seen('view')).not.toContain(TOOL_HIGHLIGHT);
    expect(seen('participate')).toContain(TOOL_HIGHLIGHT);
    // Undo and Redo are the person's own changes: hidden from who can make none ("The toolbar": hidden in Viewing).
    expect(seen('view')).not.toContain(UNDO);
    expect(seen('participate')).toEqual(expect.arrayContaining([UNDO, REDO]));
    const fields = { zoom: false, fontSize: false, font: false, colour: false, choice: false };
    // What runs today; the controls beside them are drawn dimmed until their phases land.
    const controls = (mode: PdfMode, level: 'view' | 'participate') =>
      visibleToolbar(pdfToolbar(mode), level, actions, fields, CHOICES)
        .flatMap((group) => group.controls)
        .filter((control) => control.status === 'built')
        .map((control) => control.id);
    // The zoom is the page bar's, never the toolbar's ("The page bar").
    expect(controls('viewing', 'view')).toEqual([
      PRINT,
      FIND,
      TOOL_SELECT,
      TOOL_HAND,
      PAGE_DISPLAY_CONTROL,
      ROTATE_VIEW_CLOCKWISE,
      DARK_PAGES,
    ]);
    expect(controls('reviewing', 'participate')).toEqual([
      UNDO,
      REDO,
      PRINT,
      FIND,
      TOOL_SELECT,
      TOOL_HAND,
      INSERT_COMMENT,
      TEXT_MARK_TOOLS,
      TYPED_TOOLS,
      DRAWING_TOOLS,
      SHAPE_TOOLS,
      STAMP_TOOLS,
      FILL_TOOLS,
      SIGN_TOOLS,
    ]);
    // "The toolbar": a mode's own tools are not another mode's.
    const labels = (mode: PdfMode) =>
      visibleToolbar(pdfToolbar(mode), 'edit', actions, fields, CHOICES).flatMap((group) =>
        group.controls.map((control) => control.label),
      );
    expect(labels('viewing')).toContain('Page display');
    expect(labels('viewing')).not.toContain('Highlight');
    expect(labels('reviewing')).not.toContain('Page display');
    expect(labels('editing')).toEqual(expect.arrayContaining(['Edit text', 'Organise pages']));
    expect(labels('editing')).not.toContain('Highlight');
  });

  // keyboard-shortcuts.md "Tools": Select V, Highlight U, Drawing D, Text X, Stamp K, Sign G, Cloud Q, Note S; "Fields": Highlight fields ⇧L; Mark for redaction ⇧Y; the modes' keys are a text document's.
  it('keeps the tools’ own keys and the modes’ shared ones', () => {
    expect(PDF_TOOL_KEYS).toEqual({
      select: 'v',
      hand: 'h',
      zoom: 'z',
      highlight: 'u',
      drawing: 'd',
      text: 'x',
      stamp: 'k',
      sign: 'g',
      cloud: 'q',
      note: 's',
      highlightFields: 'l',
      redact: 'y',
    });
    const keys = Object.fromEntries(PDF_SHORTCUTS.map((row) => [row.id, row.keys.pc]));
    expect(keys['switch-to-reviewing']).toBe('Ctrl+Alt+Shift+X');
    expect(keys['switch-to-editing']).toBe('Ctrl+Alt+Shift+Z');
    expect(keys['switch-to-viewing']).toBe('Ctrl+Alt+Shift+C');
    // keyboard-shortcuts.md "Panels": See version history, a text document's ⌘⌥⇧H (version-history.md).
    expect(keys['open-revision-history']).toBe('Ctrl+Alt+Shift+H');
    // keyboard-shortcuts.md "Marks and comments": Undo and redo, a text document's keys.
    expect([keys['undo'], keys['redo']]).toEqual(['Ctrl+Z', 'Ctrl+Shift+Z']);
    // keyboard-shortcuts.md "Tools": Delete pages ⌘⇧D.
    expect(keys[PAGES_DELETE]).toBe('Ctrl+Shift+D');
    // keyboard-shortcuts.md "Tools": Insert blank page ⌘⌥B, the browser keeping ⌘⇧T.
    expect(keys[PAGES_INSERT_BLANK]).toBe('Ctrl+Alt+B');
    expect(new Set(PDF_SHORTCUTS.map((row) => row.id)).size).toBe(PDF_SHORTCUTS.length);
  });
});
