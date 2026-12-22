// A PDF document's menus (docs/specs/035-pdf-documents/reading-surface.md "Menus"), as the office shell's catalogue
// (office-shell.md "Menus as data"). The spec's tables are this catalogue's source: every item they name is here, in
// their order, at their level, and pdf-menus-spec.test.ts holds the two together. An item whose phase has not landed
// is `comingSoon`, drawn dimmed; where the separators fall is this file's.
import type { AccessLevel } from '@livedoc/api-schema';
import {
  copiesOut,
  type OfficeCatalogue,
  type OfficeEntry,
  type OfficeItem,
  type OfficeMenu,
} from '@/lib/office/office-catalogue';
import { OFFICE_HELP_IMPROVE_ITEM, officeReportAbuseItem } from '@/lib/office/office-help-pages';

type ItemOptions = Partial<
  Pick<OfficeItem, 'shortcut' | 'keywords' | 'checkable' | 'status' | 'copyOut'>
>;

const item = (
  id: string,
  label: string,
  level: AccessLevel,
  options: ItemOptions = {},
): OfficeItem => ({ kind: 'item', id, label, level, status: 'comingSoon', ...options });

const submenu = (id: string, label: string, entries: OfficeEntry[]): OfficeEntry => ({
  kind: 'submenu',
  id,
  label,
  entries,
});

const slug = (name: string): string =>
  name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');

/** A submenu of names alone: each item's id is the submenu's and its name's (`opacity-75`). */
const choices = (
  id: string,
  label: string,
  level: AccessLevel,
  names: readonly string[],
  options: ItemOptions = {},
): OfficeEntry =>
  submenu(
    id,
    label,
    names.map((name) => item(`${id}-${slug(name)}`, name, level, options)),
  );

const SEPARATOR: OfficeEntry = { kind: 'separator' };

const menu = (id: string, label: string, entries: OfficeEntry[]): OfficeMenu => ({
  id,
  label,
  entries,
});

const BUILT = { status: 'built' } as const;

/** File > Version history (version-history.md "The mode"). */
export const NAME_CURRENT_VERSION = 'version-history-name-current-version';
export const SEE_VERSION_HISTORY = 'version-history-see-version-history';
export const PREVIOUS_VERSIONS = 'version-history-previous-versions';
const CHECK = { checkable: 'checkbox' } as const;
const ONE_OF = { checkable: 'radio' } as const;

/** File > Download > PDF: the bake, every live change in the file (files-print-and-sync.md "Downloading"). */
export const DOWNLOAD_PDF = 'download-pdf';
/** File > Download > PDF, flattened: a copy with marks and fields in the page content (document-tools.md "Flattening"). */
export const DOWNLOAD_PDF_FLATTENED = 'download-pdf-flattened';
/** File > Download > PDF without comments: a copy of the bake with its comments taken out ("PDF without comments"). */
export const DOWNLOAD_PDF_WITHOUT_COMMENTS = 'download-pdf-without-comments';
/** File > Download > PDF, pages…: the pages chosen of the bake as a new PDF ("PDF, pages"). */
export const DOWNLOAD_PDF_PAGES = 'download-pdf-pages';
/** File > Download > Pages as pictures…: PNG or JPEG, zipped past one ("Pages as pictures"). */
export const DOWNLOAD_PICTURES = 'download-pictures';
/** File > Download > Text: every page's text as `.txt` ("Text"). */
export const DOWNLOAD_TEXT = 'download-text';
/** File > Open as a text document: a copy through the text document's import (files-print-and-sync.md). */
export const OPEN_AS_TEXT_DOCUMENT = 'open-as-text-document';
/** Tools > Flatten: marks, fields or both written into the stored file's pages (document-tools.md "Flattening"). */
export const FLATTEN_MARKS = 'flatten-marks';
export const FLATTEN_FIELDS = 'flatten-fields';
export const FLATTEN_BOTH = 'flatten-both';
/** Tools > Reduce file size: the stored file rewritten smaller, shown before it is kept (document-tools.md "Reducing file size"). */
export const REDUCE_FILE_SIZE = 'reduce-file-size';
/** Tools > Include recognised text: the recognised words written into the file (scans.md). */
export const INCLUDE_RECOGNISED_TEXT = 'include-recognised-text';
export const PROTECT_SET_PASSWORDS = 'protect-set-passwords-and-permissions';
export const PROTECT_REMOVE_PROTECTION = 'protect-remove-protection';
export const PROTECT_REMOVE_HIDDEN = 'protect-remove-hidden-information';
/** File > Replace file: another PDF taken as the stored file (files-print-and-sync.md "Replacing"). */
export const REPLACE_FILE = 'replace-file';
/** Tools > Compare: what differs between this PDF now and another, changing neither (document-tools.md "Comparing"). */
export const COMPARE = 'compare';
/** Tools > Recognise text: a scan's words read in the browser, for finding and marking (scans.md "Recognising"). */
export const RECOGNISE_TEXT = 'recognise-text';
/** Tools > Review recognised text: low-confidence words stepped through and corrected (scans.md). */
export const REVIEW_RECOGNISED_TEXT = 'review-recognised-text';
/** File > Download > Comments summary, as a PDF or as text (comments.md "Summary"). */
export const DOWNLOAD_SUMMARY_PDF = 'download-summary-pdf';
export const DOWNLOAD_SUMMARY_TEXT = 'download-summary-text';
export const UNDO = 'undo';
export const REDO = 'redo';
/** Edit > Delete: the selected marks (marks.md "Changing a mark"). */
export const DELETE_MARKS = 'delete';
/** Format > Group and Ungroup: the selected marks made one, or taken apart (marks.md "Changing a mark"). */
export const GROUP_MARKS = 'group';
export const UNGROUP_MARKS = 'ungroup';
/** Format > Lock: locks the chosen marks, or unlocks them where all are (marks.md "Changing a mark"). */
export const LOCK_MARKS = 'lock';
/** Format > Text's items, which the Editing toolbar's Text group shares (editing-text.md "Formatting"). */
export const TEXT_BOLD = 'text-bold';
export const TEXT_ITALIC = 'text-italic';
export const TEXT_UNDERLINE = 'text-underline';
export const TEXT_STRIKETHROUGH = 'text-strikethrough';
export const TEXT_SUPERSCRIPT = 'text-superscript';
export const TEXT_SUBSCRIPT = 'text-subscript';
export const TEXT_SIZE_UP = 'text-size-up';
export const TEXT_SIZE_DOWN = 'text-size-down';
/** Format > Spacing: the caret's box's spacing, in the side panel (editing-text.md "The Spacing panel"). */
export const TEXT_SPACING = 'spacing';
/** Format > Split box and Join boxes: the caret's box parted, the boxes chosen joined (editing-text.md "Split and Join"). */
export const TEXT_SPLIT_BOX = 'split-box';
export const TEXT_JOIN_BOXES = 'join-boxes';
/** Format > List: the paragraphs the selection touches bulleted, numbered or none (editing-text.md "Lists"). */
export const TEXT_LIST_ITEMS = {
  bulleted: 'list-bulleted',
  numbered: 'list-numbered',
  none: 'list-none',
} as const;

/** Insert > Bookmark: one to the view, in the Outline panel (document-tools.md "Changing bookmarks"). */
export const INSERT_BOOKMARK = 'insert-bookmark';
// Insert > Header and footer (document-tools.md "Headers and footers").
export const INSERT_HEADER_FOOTER_ADD = 'insert-header-footer-add';
export const INSERT_HEADER_FOOTER_UPDATE = 'insert-header-footer-update';
export const INSERT_HEADER_FOOTER_REMOVE = 'insert-header-footer-remove';
export const INSERT_PAGE_NUMBERS = 'insert-page-numbers';
// Insert > Watermark (document-tools.md "Watermarks").
export const INSERT_WATERMARK_ADD = 'insert-watermark-add';
export const INSERT_WATERMARK_UPDATE = 'insert-watermark-update';
export const INSERT_WATERMARK_REMOVE = 'insert-watermark-remove';
export const INSERT_BACKGROUND_ADD = 'insert-background-add';
export const INSERT_BACKGROUND_UPDATE = 'insert-background-update';
export const INSERT_BACKGROUND_REMOVE = 'insert-background-remove';
/** Insert > Embedded file: files chosen, added to the PDF (document-tools.md "Changing embedded files"). */
export const INSERT_EMBEDDED_FILE = 'insert-embedded-file';
/** Insert > Bookmarks from headings: the file's headings, ticked, made bookmarks (document-tools.md). */
export const INSERT_BOOKMARKS_FROM_HEADINGS = 'insert-bookmarks-from-headings';
/** File > Properties: the document's own (document-tools.md "Properties"). */
export const DOCUMENT_PROPERTIES = 'properties';
/** Format > Properties: the selected mark's, in the side panel (marks.md "Changing a mark"). */
export const MARK_PROPERTIES = 'mark-properties';
/** Format > Link properties: the selected link's look and lock, in the side panel (objects.md "Links"). */
export const LINK_PROPERTIES = 'link-properties';
/** Format > Field properties: the selected built field's, in the side panel (building-fields.md "Properties"). */
export const FIELD_PROPERTIES = 'field-properties';
export const CREATE_FIELD_COPIES = 'create-field-copies';
/** Format > Duplicate across pages…: copies of the built fields selected on other pages (building-fields.md). */
export const DUPLICATE_FIELDS_ACROSS = 'duplicate-fields-across';
/** Format > Tab order ▸ Show tab order: each field's number in its page's order, while building (building-fields.md). */
export const SHOW_TAB_ORDER = 'show-tab-order';
export const PRINT = 'print';
/** Edit > Copy and Select all: the text selected on the pages (reading-surface.md "The pages"). */
export const COPY = 'copy';
/** Edit > Cut, Paste and Duplicate: the selected objects (objects.md "Arranging"). */
export const CUT = 'cut';
export const PASTE = 'paste';
export const DUPLICATE = 'duplicate';
export const SELECT_ALL = 'select-all';
export const FIND = 'find';
export const FIND_AND_REPLACE = 'find-and-replace';
export const FORMAT_COLOUR = 'format-colour';
export const FORMAT_FILL_COLOUR = 'format-fill-colour';
export const TOOL_SELECT = 'tool-select';
export const TOOL_HAND = 'tool-hand';
/** The Zoom tool: a dragged area zoomed to fill the view, a press a step in (reading-surface.md "The toolbar"). */
export const TOOL_ZOOM = 'tool-zoom';
/** View > Zoom > Zoom to selection: the text selected zoomed to fill the view. */
export const ZOOM_TO_SELECTION = 'zoom-to-selection';
/** Edit > Take a snapshot: a dragged area of a page copied as a picture (reading-surface.md "Edit"). */
export const TAKE_A_SNAPSHOT = 'take-a-snapshot';
export const TOOL_HIGHLIGHT = 'tool-highlight';
export const TOOL_UNDERLINE = 'tool-underline';
export const TOOL_STRIKETHROUGH = 'tool-strikethrough';
export const TOOL_SQUIGGLY = 'tool-squiggly-underline';
export const TOOL_NOTE = 'tool-note';
/** Insert > Insert text: a press between two characters (marks.md "Making a mark"). */
export const TOOL_INSERT_TEXT = 'tool-insert-text';
/** Insert > Replace text: strikes the selected text and inserts after it (marks.md "Making a mark"). */
export const REPLACE_TEXT = 'replace-text';
/** Insert > Pinned file…: a file chosen, then placed by a press (marks.md "Making a mark"). */
export const TOOL_PINNED_FILE = 'tool-pinned-file';
/** Tools > Redact > Mark for redaction (redaction-and-protection.md "Marking"): the tool, ⇧Y. */
export const REDACT_MARK = 'redact-mark-for-redaction';
/** Tools > Redact > Mark pages…: whole pages by range (redaction-and-protection.md "Marking"). */
export const REDACT_MARK_PAGES = 'redact-mark-pages';
/** Tools > Redact > Find text to redact: words, lists and patterns (redaction-and-protection.md "Finding text"). */
export const REDACT_FIND = 'redact-find-text-to-redact';
/** Tools > Redact > Apply redactions: a redacted copy, or this PDF redacted (redaction-and-protection.md "Applying"). */
export const REDACT_APPLY = 'redact-apply-redactions';
export const TOOL_TEXT = 'tool-text';
export const TOOL_CALLOUT = 'tool-callout';
export const TOOL_DRAWING = 'tool-drawing';
/** Insert > Erase: rubs out a Drawing's strokes (marks.md "Changing a mark"). */
export const TOOL_ERASE = 'tool-erase';
/** Insert > Stamp's categories built so far (marks.md "Stamps"): each takes the Stamp tool with a stamp of it. */
export const STAMP_STANDARD = 'stamp-standard-stamps';
export const STAMP_DYNAMIC = 'stamp-dynamic-stamps';
export const STAMP_CUSTOM = 'stamp-custom-stamps';
export const STAMP_MANAGE = 'stamp-manage-stamps';
/** Insert > Signature's drawn signatures (signing.md "Drawn signatures"): each opens its dialog, Add signature or Add
 *  initials. */
export const SIGN_DRAWN_SIGNATURE = 'signature-drawn-signature';
export const SIGN_INITIALS = 'signature-initials';
/** Insert > Signature > Certificate signature: opens Sign with a certificate (signing.md "Certificate signatures"). */
export const SIGN_CERTIFICATE_SIGNATURE = 'signature-certificate-signature';
/** Insert > Signature > Time stamp: opens Add a time stamp, where the host names an authority (signing.md "A time
 *  stamp alone"). */
export const SIGN_TIME_STAMP = 'signature-time-stamp';
/** Insert > Shape's tools (marks.md "Making a mark": The shape tools). */
export const TOOL_LINE = 'shape-line';
export const TOOL_ARROW = 'shape-arrow';
export const TOOL_RECTANGLE = 'shape-rectangle';
export const TOOL_ELLIPSE = 'shape-ellipse';
export const TOOL_POLYGON = 'shape-polygon';
export const TOOL_CLOUD = 'shape-cloud';
export const TOOL_CONNECTED_LINES = 'shape-connected-lines';
/** Insert > Fill marks' tools (fields.md "Placing a fill mark"). */
export const TOOL_TICK = 'tool-tick';
export const TOOL_CROSS = 'tool-cross';
export const TOOL_DOT = 'tool-dot';
export const TOOL_CIRCLE = 'tool-circle';
export const TOOL_FILL_LINE = 'tool-fill-line';
export const TOOL_FILL_TEXT = 'tool-fill-text';
export const INSERT_COMMENT = 'insert-comment';
export const INSERT_TEXT_BOX = 'insert-text-box';
export const INSERT_PICTURE = 'insert-picture';
export const INSERT_LINK = 'insert-link';
/** Insert > Field ▸'s tools, by the field type each makes (building-fields.md "The field tools"). */
export const INSERT_FIELD = {
  text: 'field-text-field',
  date: 'field-date-field',
  'tick-box': 'field-tick-box',
  radio: 'field-radio-button',
  dropdown: 'field-dropdown',
  list: 'field-list',
  picture: 'field-picture-field',
  button: 'field-button',
  signature: 'field-signature-field',
} as const;
/** Tools > Prepare fields: field building on or off (building-fields.md "The field tools"). */
export const PREPARE_FIELDS = 'prepare-fields';
/** Tools > Preview fields: the fields as a person filling meets them, while building (building-fields.md). */
export const PREVIEW_FIELDS = 'preview-fields';
/** Edit > Remove all links (objects.md "Links"). */
export const REMOVE_ALL_LINKS = 'remove-all-links';
/** Edit > Create links from addresses (objects.md "Links"). */
export const CREATE_ADDRESS_LINKS = 'create-address-links';
export const EDIT_TEXT = 'edit-text';
export const EDIT_OBJECTS = 'edit-objects';
/** Format > Replace picture, Alt text and Save picture: the selected picture's (objects.md "Pictures"). */
export const REPLACE_PICTURE = 'replace-picture';
export const PICTURE_ALT_TEXT = 'picture-alt-text';
export const SAVE_PICTURE = 'save-picture';
export const CROP_PICTURE = 'crop-picture';
/** Pages > Organise pages: the organise view, pressed while open (organising-pages.md "The organise view"). */
export const ORGANISE_PAGES = 'organise-pages';
/** Pages > Move to…: the page in view moved to a page number (organising-pages.md "Keyboard and accessibility"). */
export const PAGES_MOVE = 'pages-move';
/** Pages > Delete: the selected pages, or the page in view (organising-pages.md "Deleting, extracting and replacing"). */
export const PAGES_DELETE = 'pages-delete';
/** Pages > Duplicate: the selected pages, or the page in view, copied after them (organising-pages.md "Moving and
 *  duplicating"). */
export const PAGES_DUPLICATE = 'pages-duplicate';
/** Pages > Reverse order: the selected pages, or every page, in reverse order. */
export const PAGES_REVERSE = 'pages-reverse-order';
/** Pages > Crop…: Crop pages, for the selected pages or the page in view (organising-pages.md "Rotating, cropping and
 *  resizing"). */
export const PAGES_CROP = 'pages-crop';
/** Pages > Resize…: Resize pages, for the selected pages or the page in view, the content kept at its size. */
export const PAGES_RESIZE = 'pages-resize';
export const PAGES_REPLACE = 'pages-replace';
/** Pages > Page labels…: a range of pages labelled by a style, a prefix and a start (organising-pages.md "Page labels"). */
export const PAGES_LABELS = 'page-labels';
/** Pages > Extract…: Extract pages, new PDF documents of the pages (organising-pages.md "Deleting, extracting and replacing"). */
export const PAGES_EXTRACT = 'pages-extract';
/** Pages > Split…: Split pages, every page as several PDF documents (organising-pages.md "Splitting"). */
export const PAGES_SPLIT = 'pages-split';
/** Pages > Combine files…: this PDF and other files as one new PDF document (organising-pages.md "Combining files"). */
export const COMBINE_FILES = 'combine-files';
/** Pages > Insert > Blank page: a blank page where asked (organising-pages.md "Inserting"). */
export const PAGES_INSERT_BLANK = 'pages-insert-blank-page';
/** Pages > Insert > From a PDF…: pages of a PDF file where asked (organising-pages.md "Inserting"). */
export const PAGES_INSERT_PDF = 'pages-insert-from-a-pdf';
/** Pages > Insert > From a LiveDoc document…: a document's tab written as PDF (organising-pages.md "Inserting"). */
export const PAGES_INSERT_DOCUMENT = 'pages-insert-from-a-livedoc-document';
/** Pages > Insert > From the clipboard: a copied picture or copied text as pages (organising-pages.md "Inserting"). */
export const PAGES_INSERT_CLIPBOARD = 'pages-insert-from-the-clipboard';
export const ROTATE_VIEW_CLOCKWISE = 'rotate-view-clockwise';
export const ROTATE_VIEW_COUNTERCLOCKWISE = 'rotate-view-counterclockwise';
export const DARK_PAGES = 'dark-pages';
/** View > Marks: every mark shown or hidden, for this person (reading-surface.md "View"). */
export const SHOW_MARKS = 'show-marks';
/** Tools > Fill in (fields.md "Filling"): Highlight fields, Next field and Clear all fields. */
export const FILL_IN_HIGHLIGHT_FIELDS = 'fill-in-highlight-fields';
export const FILL_IN_NEXT_FIELD = 'fill-in-next-field';
export const FILL_IN_CLEAR_ALL_FIELDS = 'fill-in-clear-all-fields';
/** fields.md "Field data": Import field data, and Export field data from Tools > Fill in and from File > Download. */
export const FILL_IN_IMPORT_FIELD_DATA = 'fill-in-import-field-data';
export const FILL_IN_EXPORT_FIELD_DATA = 'fill-in-export-field-data';
export const DOWNLOAD_FIELD_DATA = 'download-field-data';
/** View > Read mode and Full screen: one person's room for the pages (reading-surface.md "Read mode", "Full screen"). */
export const READ_MODE = 'read-mode';
export const FULL_SCREEN = 'full-screen';
/** View > Page display, Zoom and Go to: one person's view (reading-surface.md "The pages", "The page bar"). */
export const PAGE_DISPLAY_SINGLE = 'page-display-single-page';
export const PAGE_DISPLAY_CONTINUOUS = 'page-display-continuous';
export const PAGE_DISPLAY_TWO = 'page-display-two-pages';
export const PAGE_DISPLAY_TWO_CONTINUOUS = 'page-display-two-pages-continuous';
export const PAGE_DISPLAY_COVER = 'page-display-show-cover-page';
export const ZOOM_IN = 'zoom-in';
export const ZOOM_OUT = 'zoom-out';
export const ZOOM_FIT_WIDTH = 'zoom-fit-width';
export const ZOOM_FIT_PAGE = 'zoom-fit-page';
export const ZOOM_ACTUAL_SIZE = 'zoom-actual-size';
/** View > Zoom's item for a percentage. */
export const zoomPercentId = (percent: number): string => `zoom-${percent}`;
export const GO_TO_FIRST_PAGE = 'go-to-first-page';
export const GO_TO_LAST_PAGE = 'go-to-last-page';
export const GO_TO_PREVIOUS_PAGE = 'go-to-previous-page';
export const GO_TO_NEXT_PAGE = 'go-to-next-page';
export const GO_TO_PAGE = 'go-to-page';
export const GO_TO_PREVIOUS_VIEW = 'go-to-previous-view';
export const GO_TO_NEXT_VIEW = 'go-to-next-view';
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

/** View > Zoom's percentages: Acrobat's own levels from 50% ("View"). */
export const PDF_ZOOM_MENU_PERCENTS: readonly number[] = [
  50, 75, 100, 125, 150, 200, 400, 800, 1600, 2400, 3200, 6400,
];

/** View > Page display, also the Viewing toolbar's Page display list ("The toolbar"). */
export const PAGE_DISPLAY_MENU = submenu('page-display', 'Page display', [
  item(PAGE_DISPLAY_SINGLE, 'Single page', 'view', { ...BUILT, ...ONE_OF }),
  item(PAGE_DISPLAY_CONTINUOUS, 'Continuous', 'view', { ...BUILT, ...ONE_OF }),
  item(PAGE_DISPLAY_TWO, 'Two pages', 'view', { ...BUILT, ...ONE_OF }),
  item(PAGE_DISPLAY_TWO_CONTINUOUS, 'Two pages, continuous', 'view', { ...BUILT, ...ONE_OF }),
  SEPARATOR,
  item(PAGE_DISPLAY_COVER, 'Show cover page', 'view', { ...BUILT, ...CHECK }),
]);

/** Format > Line width's steps, which the toolbar's Line width offers too (reading-surface.md "The toolbar"). */
export const LINE_WIDTH_MENU = choices(
  'line-width',
  'Line width',
  'participate',
  ['0.5 pt', '1 pt', '2 pt', '4 pt', '8 pt', '12 pt'],
  { ...ONE_OF, ...BUILT },
);

export const PDF_MENUS: OfficeCatalogue = [
  menu('file', 'File', [
    item('open', 'Open', 'view', BUILT),
    // Copying out (docs/specs/013-workspace/copy-out.md): Make a copy, Email, Download, Open as a text document,
    // Print, Copy.
    copiesOut(item('make-a-copy', 'Make a copy', 'view', BUILT)),
    SEPARATOR,
    submenu('share', 'Share', [
      item('share-with-others', 'Share with others', 'edit', BUILT),
      item('copy-link', 'Copy link', 'edit', BUILT),
    ]),
    copiesOut(submenu('email', 'Email', [item('email-this-file', 'Email this file', 'view')])),
    copiesOut(
      submenu('download', 'Download', [
        item(DOWNLOAD_PDF, 'PDF', 'view', { status: 'built', keywords: ['save', 'export'] }),
        item(DOWNLOAD_PDF_FLATTENED, 'PDF, flattened', 'view', {
          status: 'built',
          keywords: ['flatten'],
        }),
        item(DOWNLOAD_PDF_WITHOUT_COMMENTS, 'PDF without comments', 'view', {
          ...BUILT,
          keywords: ['comments', 'clean'],
        }),
        item(DOWNLOAD_PDF_PAGES, 'PDF, pages…', 'view', {
          ...BUILT,
          keywords: ['range', 'extract'],
        }),
        item(DOWNLOAD_PICTURES, 'Pages as pictures…', 'view', {
          ...BUILT,
          keywords: ['png', 'jpeg', 'image'],
        }),
        item(DOWNLOAD_TEXT, 'Text', 'view', { ...BUILT, keywords: ['txt', 'plain text'] }),
        item(DOWNLOAD_FIELD_DATA, 'Field data', 'view', {
          keywords: ['fdf', 'xfdf', 'form'],
          ...BUILT,
        }),
        item(DOWNLOAD_SUMMARY_PDF, 'Comments summary as PDF', 'view', {
          status: 'built',
          keywords: ['comments', 'report'],
        }),
        item(DOWNLOAD_SUMMARY_TEXT, 'Comments summary as text', 'view', {
          status: 'built',
          keywords: ['comments', 'report', 'txt'],
        }),
      ]),
    ),
    item(REPLACE_FILE, 'Replace file', 'edit', BUILT),
    copiesOut(
      item(OPEN_AS_TEXT_DOCUMENT, 'Open as a text document', 'view', {
        keywords: ['convert', 'word'],
        status: 'built',
      }),
    ),
    SEPARATOR,
    item('rename', 'Rename', 'edit', BUILT),
    item('move', 'Move', 'edit', { keywords: ['folder'], status: 'built' }),
    item('move-to-trash', 'Move to trash', 'edit', { keywords: ['delete'], status: 'built' }),
    SEPARATOR,
    // version-history.md "The mode": a Participant sees them; an Editor names them, whatever the mode.
    submenu('version-history', 'Version history', [
      // Named in any mode by an Editor alone: a Participant's is dimmed (usePdfVersionWrites).
      item(NAME_CURRENT_VERSION, 'Name current version', 'participate', BUILT),
      item(SEE_VERSION_HISTORY, 'See version history', 'participate', {
        shortcut: 'open-revision-history',
        status: 'built',
      }),
      item(PREVIOUS_VERSIONS, 'Previous versions', 'participate', BUILT),
    ]),
    item('make-available-offline', 'Make available offline', 'view', {
      keywords: ['this browser'],
    }),
    SEPARATOR,
    item(DOCUMENT_PROPERTIES, 'Properties', 'view', {
      keywords: ['fonts', 'security', 'size', 'title', 'author', 'metadata'],
      shortcut: DOCUMENT_PROPERTIES,
      status: 'built',
    }),
    copiesOut(item(PRINT, 'Print', 'view', { shortcut: PRINT, status: 'built' })),
  ]),
  menu('edit', 'Edit', [
    item(UNDO, 'Undo', 'participate', { shortcut: 'undo', status: 'built' }),
    item(REDO, 'Redo', 'participate', { shortcut: 'redo', status: 'built' }),
    SEPARATOR,
    item(CUT, 'Cut', 'participate', { status: 'built' }),
    copiesOut(item(COPY, 'Copy', 'view', { shortcut: COPY, status: 'built' })),
    item(PASTE, 'Paste', 'participate', { status: 'built' }),
    item(DELETE_MARKS, 'Delete', 'participate', { status: 'built' }),
    item(DUPLICATE, 'Duplicate', 'participate', { status: 'built' }),
    SEPARATOR,
    item(SELECT_ALL, 'Select all', 'view', { shortcut: SELECT_ALL, status: 'built' }),
    SEPARATOR,
    item(FIND, 'Find', 'view', { keywords: ['search'], shortcut: FIND, status: 'built' }),
    item(FIND_AND_REPLACE, 'Find and replace', 'edit', {
      keywords: ['search', 'replace all'],
      status: 'built',
    }),
    SEPARATOR,
    item(EDIT_TEXT, 'Edit text', 'edit', { ...BUILT, ...CHECK, keywords: ['text tool', 'type'] }),
    item(EDIT_OBJECTS, 'Edit objects', 'edit', { ...BUILT, ...CHECK, keywords: ['object tool'] }),
    item(CREATE_ADDRESS_LINKS, 'Create links from addresses…', 'edit', {
      ...BUILT,
      keywords: ['links', 'urls', 'web addresses', 'email'],
    }),
    item(REMOVE_ALL_LINKS, 'Remove all links', 'edit', { ...BUILT, keywords: ['links'] }),
    SEPARATOR,
    copiesOut(
      item(TAKE_A_SNAPSHOT, 'Take a snapshot', 'view', {
        ...BUILT,
        ...CHECK,
        keywords: ['screenshot', 'picture', 'snapshot tool'],
      }),
    ),
  ]),
  menu('view', 'View', [
    submenu('mode', 'Mode', [
      item('mode-reviewing', 'Reviewing', 'view', {
        shortcut: 'switch-to-reviewing',
        checkable: 'radio',
        status: 'built',
      }),
      item('mode-editing', 'Editing', 'view', {
        shortcut: 'switch-to-editing',
        checkable: 'radio',
        status: 'built',
      }),
      item('mode-viewing', 'Viewing', 'view', {
        shortcut: 'switch-to-viewing',
        checkable: 'radio',
        status: 'built',
      }),
    ]),
    SEPARATOR,
    PAGE_DISPLAY_MENU,
    submenu('zoom', 'Zoom', [
      item(ZOOM_IN, 'Zoom in', 'view', { ...BUILT, shortcut: ZOOM_IN }),
      item(ZOOM_OUT, 'Zoom out', 'view', { ...BUILT, shortcut: ZOOM_OUT }),
      SEPARATOR,
      item(ZOOM_FIT_WIDTH, 'Fit width', 'view', { ...BUILT, ...ONE_OF, shortcut: ZOOM_FIT_WIDTH }),
      item(ZOOM_FIT_PAGE, 'Fit page', 'view', { ...BUILT, ...ONE_OF, shortcut: ZOOM_FIT_PAGE }),
      item(ZOOM_ACTUAL_SIZE, 'Actual size', 'view', {
        ...BUILT,
        ...ONE_OF,
        shortcut: ZOOM_ACTUAL_SIZE,
      }),
      SEPARATOR,
      ...PDF_ZOOM_MENU_PERCENTS.map((percent) =>
        item(zoomPercentId(percent), `${percent}%`, 'view', { ...BUILT, ...ONE_OF }),
      ),
      SEPARATOR,
      item(ZOOM_TO_SELECTION, 'Zoom to selection', 'view', {
        ...BUILT,
        keywords: ['fit selection'],
      }),
    ]),
    submenu('rotate-view', 'Rotate view', [
      item(ROTATE_VIEW_CLOCKWISE, 'Clockwise', 'view', {
        ...BUILT,
        shortcut: ROTATE_VIEW_CLOCKWISE,
      }),
      item(ROTATE_VIEW_COUNTERCLOCKWISE, 'Counterclockwise', 'view', {
        ...BUILT,
        shortcut: ROTATE_VIEW_COUNTERCLOCKWISE,
      }),
    ]),
    SEPARATOR,
    item(PANEL_THUMBNAILS, 'Thumbnails', 'view', { ...BUILT, ...CHECK, keywords: ['pages'] }),
    item(PANEL_OUTLINE, 'Outline', 'view', { ...BUILT, ...CHECK, keywords: ['bookmarks'] }),
    item(PANEL_EMBEDDED_FILES, 'Embedded files', 'view', {
      ...BUILT,
      ...CHECK,
      keywords: ['attachments'],
    }),
    item(PANEL_LAYERS, 'Layers', 'view', { ...BUILT, ...CHECK }),
    item(PANEL_SIGNATURES, 'Signatures', 'view', { ...BUILT, ...CHECK }),
    item(PANEL_FIELDS, 'Fields', 'view', { ...BUILT, ...CHECK, keywords: ['form'] }),
    SEPARATOR,
    item(PANEL_COMMENTS, 'Comments', 'view', { ...BUILT, ...CHECK, shortcut: PANEL_COMMENTS }),
    item(SHOW_MARKS, 'Marks', 'view', {
      ...CHECK,
      ...BUILT,
      shortcut: SHOW_MARKS,
      keywords: ['annotations', 'hide', 'comments'],
    }),
    item(DARK_PAGES, 'Dark pages', 'view', {
      ...BUILT,
      ...CHECK,
      shortcut: DARK_PAGES,
      keywords: ['night', 'invert'],
    }),
    SEPARATOR,
    item(READ_MODE, 'Read mode', 'view', { ...BUILT, ...CHECK, shortcut: READ_MODE }),
    item(FULL_SCREEN, 'Full screen', 'view', {
      ...BUILT,
      ...CHECK,
      shortcut: FULL_SCREEN,
      keywords: ['present'],
    }),
    SEPARATOR,
    submenu('go-to', 'Go to', [
      item(GO_TO_FIRST_PAGE, 'First page', 'view', BUILT),
      item(GO_TO_LAST_PAGE, 'Last page', 'view', BUILT),
      item(GO_TO_PREVIOUS_PAGE, 'Previous page', 'view', BUILT),
      item(GO_TO_NEXT_PAGE, 'Next page', 'view', BUILT),
      item(GO_TO_PAGE, 'Page…', 'view', { ...BUILT, shortcut: GO_TO_PAGE }),
      item(GO_TO_PREVIOUS_VIEW, 'Previous view', 'view', {
        ...BUILT,
        shortcut: GO_TO_PREVIOUS_VIEW,
      }),
      item(GO_TO_NEXT_VIEW, 'Next view', 'view', { ...BUILT, shortcut: GO_TO_NEXT_VIEW }),
    ]),
  ]),
  // A mark's tool is taken in hand by its item and stays there: one of a set with Select and Hand ("The toolbar").
  menu('insert', 'Insert', [
    item(INSERT_COMMENT, 'Comment', 'participate', {
      ...BUILT,
      keywords: ['note'],
      shortcut: INSERT_COMMENT,
    }),
    SEPARATOR,
    item(TOOL_NOTE, 'Note', 'participate', {
      ...ONE_OF,
      ...BUILT,
      keywords: ['sticky note', 'comment'],
    }),
    item(TOOL_INSERT_TEXT, 'Insert text', 'participate', {
      ...ONE_OF,
      ...BUILT,
      keywords: ['caret', 'insert'],
    }),
    item(REPLACE_TEXT, 'Replace text', 'participate', {
      ...BUILT,
      keywords: ['replace', 'cross out and insert'],
    }),
    item(TOOL_PINNED_FILE, 'Pinned file…', 'participate', {
      ...ONE_OF,
      ...BUILT,
      keywords: ['attach', 'attachment', 'paperclip', 'file'],
    }),
    item(TOOL_HIGHLIGHT, 'Highlight', 'participate', {
      checkable: 'radio',
      status: 'built',
      keywords: ['mark', 'marker'],
    }),
    item(TOOL_UNDERLINE, 'Underline', 'participate', { ...ONE_OF, ...BUILT }),
    item(TOOL_STRIKETHROUGH, 'Strikethrough', 'participate', {
      ...ONE_OF,
      ...BUILT,
      keywords: ['strikeout', 'cross out'],
    }),
    item(TOOL_SQUIGGLY, 'Squiggly underline', 'participate', {
      ...ONE_OF,
      ...BUILT,
      keywords: ['wavy'],
    }),
    SEPARATOR,
    item(TOOL_TEXT, 'Text', 'participate', {
      ...ONE_OF,
      ...BUILT,
      keywords: ['typewriter', 'text box'],
    }),
    item(TOOL_CALLOUT, 'Callout', 'participate', { ...ONE_OF, ...BUILT }),
    item(TOOL_DRAWING, 'Drawing', 'participate', {
      ...ONE_OF,
      ...BUILT,
      keywords: ['freehand', 'pen'],
    }),
    item(TOOL_ERASE, 'Erase', 'participate', {
      ...ONE_OF,
      ...BUILT,
      keywords: ['eraser', 'rub out'],
    }),
    submenu('shape', 'Shape', [
      item(TOOL_LINE, 'Line', 'participate', { ...ONE_OF, ...BUILT }),
      item(TOOL_ARROW, 'Arrow', 'participate', { ...ONE_OF, ...BUILT }),
      item(TOOL_RECTANGLE, 'Rectangle', 'participate', {
        ...ONE_OF,
        ...BUILT,
        keywords: ['box', 'square'],
      }),
      item(TOOL_ELLIPSE, 'Ellipse', 'participate', {
        ...ONE_OF,
        ...BUILT,
        keywords: ['circle', 'oval'],
      }),
      item(TOOL_POLYGON, 'Polygon', 'participate', { ...ONE_OF, ...BUILT }),
      item(TOOL_CLOUD, 'Cloud', 'participate', {
        ...ONE_OF,
        ...BUILT,
        keywords: ['revision cloud'],
      }),
      item(TOOL_CONNECTED_LINES, 'Connected lines', 'participate', {
        ...ONE_OF,
        ...BUILT,
        keywords: ['polyline'],
      }),
    ]),
    submenu('stamp', 'Stamp', [
      item(STAMP_STANDARD, 'Standard stamps', 'participate', BUILT),
      item(STAMP_DYNAMIC, 'Dynamic stamps', 'participate', BUILT),
      item(STAMP_CUSTOM, 'Custom stamps', 'participate', BUILT),
      item(STAMP_MANAGE, 'Manage stamps', 'participate', BUILT),
    ]),
    SEPARATOR,
    submenu('fill-marks', 'Fill marks', [
      item(TOOL_TICK, 'Tick', 'participate', { ...ONE_OF, ...BUILT, keywords: ['check'] }),
      item(TOOL_CROSS, 'Cross', 'participate', { ...ONE_OF, ...BUILT }),
      item(TOOL_DOT, 'Dot', 'participate', { ...ONE_OF, ...BUILT }),
      item(TOOL_CIRCLE, 'Circle', 'participate', { ...ONE_OF, ...BUILT }),
      item(TOOL_FILL_LINE, 'Line', 'participate', { ...ONE_OF, ...BUILT, keywords: ['strike'] }),
      item(TOOL_FILL_TEXT, 'Text', 'participate', {
        ...ONE_OF,
        ...BUILT,
        keywords: ['typewriter', 'fill in'],
      }),
    ]),
    submenu('signature', 'Signature', [
      item(SIGN_DRAWN_SIGNATURE, 'Drawn signature', 'participate', BUILT),
      item(SIGN_INITIALS, 'Initials', 'participate', BUILT),
      item(SIGN_CERTIFICATE_SIGNATURE, 'Certificate signature', 'participate', BUILT),
      item(SIGN_TIME_STAMP, 'Time stamp', 'participate', BUILT),
    ]),
    SEPARATOR,
    item(INSERT_TEXT_BOX, 'Text box', 'edit', { ...BUILT, ...CHECK }),
    item(INSERT_PICTURE, 'Picture', 'edit', { ...BUILT, keywords: ['image'] }),
    item(INSERT_LINK, 'Link', 'edit', { ...BUILT, ...CHECK }),
    submenu('field', 'Field', [
      item(INSERT_FIELD.text, 'Text field', 'edit', { ...ONE_OF, ...BUILT, keywords: ['form'] }),
      item(INSERT_FIELD.date, 'Date field', 'edit', { ...ONE_OF, ...BUILT }),
      item(INSERT_FIELD['tick-box'], 'Tick box', 'edit', {
        ...ONE_OF,
        ...BUILT,
        keywords: ['check box'],
      }),
      item(INSERT_FIELD.radio, 'Radio button', 'edit', { ...ONE_OF, ...BUILT }),
      item(INSERT_FIELD.dropdown, 'Dropdown', 'edit', {
        ...ONE_OF,
        ...BUILT,
        keywords: ['combo box'],
      }),
      item(INSERT_FIELD.list, 'List', 'edit', { ...ONE_OF, ...BUILT }),
      item(INSERT_FIELD.picture, 'Picture field', 'edit', { ...ONE_OF, ...BUILT }),
      item(INSERT_FIELD.button, 'Button', 'edit', { ...ONE_OF, ...BUILT }),
      item(INSERT_FIELD.signature, 'Signature field', 'edit', { ...ONE_OF, ...BUILT }),
    ]),
    SEPARATOR,
    submenu('header-and-footer', 'Header and footer', [
      item(INSERT_HEADER_FOOTER_ADD, 'Add…', 'edit', {
        ...BUILT,
        keywords: ['page numbers', 'running head'],
      }),
      item(INSERT_HEADER_FOOTER_UPDATE, 'Update…', 'edit', BUILT),
      item(INSERT_HEADER_FOOTER_REMOVE, 'Remove', 'edit', BUILT),
    ]),
    item(INSERT_PAGE_NUMBERS, 'Page numbers', 'edit', { ...BUILT, keywords: ['folio'] }),
    submenu('watermark', 'Watermark', [
      item(INSERT_WATERMARK_ADD, 'Add…', 'edit', { ...BUILT, keywords: ['draft', 'confidential'] }),
      item(INSERT_WATERMARK_UPDATE, 'Update…', 'edit', BUILT),
      item(INSERT_WATERMARK_REMOVE, 'Remove', 'edit', BUILT),
    ]),
    submenu('background', 'Background', [
      item(INSERT_BACKGROUND_ADD, 'Add…', 'edit', { ...BUILT, keywords: ['page colour', 'paper'] }),
      item(INSERT_BACKGROUND_UPDATE, 'Update…', 'edit', BUILT),
      item(INSERT_BACKGROUND_REMOVE, 'Remove', 'edit', BUILT),
    ]),
    SEPARATOR,
    item(INSERT_BOOKMARK, 'Bookmark', 'edit', { shortcut: INSERT_BOOKMARK, status: 'built' }),
    item(INSERT_BOOKMARKS_FROM_HEADINGS, 'Bookmarks from headings', 'edit', {
      keywords: ['outline', 'table of contents'],
      status: 'built',
    }),
    item(INSERT_EMBEDDED_FILE, 'Embedded file', 'edit', {
      keywords: ['attachment'],
      status: 'built',
    }),
  ]),
  menu('format', 'Format', [
    // Open the toolbar's Colour and Fill (marks.md "Changing a mark").
    item(FORMAT_COLOUR, 'Colour', 'participate', BUILT),
    item(FORMAT_FILL_COLOUR, 'Fill colour', 'participate', BUILT),
    // Of the selected marks (usePdfMarkRestyle.ts).
    choices('opacity', 'Opacity', 'participate', ['100%', '75%', '50%', '25%', '10%'], {
      ...ONE_OF,
      ...BUILT,
    }),
    SEPARATOR,
    LINE_WIDTH_MENU,
    choices(
      'line-style',
      'Line style',
      'participate',
      ['Solid', 'Dashed', 'Dotted', 'Dash dot', 'Long dashes'],
      { ...ONE_OF, ...BUILT },
    ),
    choices(
      'line-ends',
      'Line ends',
      'participate',
      ['None', 'Arrow', 'Open arrow', 'Circle', 'Square', 'Diamond', 'Bar'],
      { ...ONE_OF, ...BUILT },
    ),
    SEPARATOR,
    // A Text mark's, or the box the caret is in (editing-text.md "Formatting"); the keys a text document's.
    submenu(
      'align-text',
      'Align text',
      (
        [
          ['Left', 'left-align'],
          ['Centre', 'center-align'],
          ['Right', 'right-align'],
          ['Justified', 'justify'],
          ['Comb', undefined],
        ] as const
      ).map(([name, shortcut]) =>
        item(`align-text-${slug(name)}`, name, 'participate', {
          ...ONE_OF,
          ...BUILT,
          keywords: ['center', 'letter spacing', 'character spacing'],
          ...(shortcut ? { shortcut } : {}),
        }),
      ),
    ),
    choices(
      'arrange',
      'Arrange',
      'participate',
      ['Bring to front', 'Bring forward', 'Send backward', 'Send to back'],
      BUILT,
    ),
    item(GROUP_MARKS, 'Group', 'participate', BUILT),
    item(UNGROUP_MARKS, 'Ungroup', 'participate', BUILT),
    item(LOCK_MARKS, 'Lock', 'participate', { ...CHECK, ...BUILT, keywords: ['unlock', 'locked'] }),
    item(MARK_PROPERTIES, 'Properties', 'participate', {
      ...BUILT,
      keywords: ['subject', 'author'],
    }),
    item(LINK_PROPERTIES, 'Link properties', 'edit', {
      ...BUILT,
      keywords: ['link look', 'link border', 'visible rectangle'],
    }),
    item(FIELD_PROPERTIES, 'Field properties', 'edit', {
      ...BUILT,
      keywords: ['field name', 'tooltip', 'read-only', 'required', 'hidden field'],
    }),
    item(CREATE_FIELD_COPIES, 'Create multiple copies…', 'edit', {
      ...BUILT,
      keywords: ['grid of fields', 'table of fields', 'copy fields'],
    }),
    item(DUPLICATE_FIELDS_ACROSS, 'Duplicate across pages…', 'edit', {
      ...BUILT,
      keywords: ['field on every page', 'copy fields to pages', 'repeat field'],
    }),
    submenu('tab-order', 'Tab order', [
      ...['Order by rows', 'Order by columns', 'Order by structure'].map((name) =>
        item(`tab-order-${slug(name)}`, name, 'edit', {
          ...ONE_OF,
          ...BUILT,
          keywords: ['tabbing', 'field order'],
        }),
      ),
      item(SHOW_TAB_ORDER, 'Show tab order', 'edit', {
        ...CHECK,
        ...BUILT,
        keywords: ['field numbers'],
      }),
    ]),
    SEPARATOR,
    // The selection's or the caret's box's (editing-text.md "Formatting"); the keys a text document's.
    submenu('text', 'Text', [
      item(TEXT_BOLD, 'Bold', 'edit', { ...CHECK, ...BUILT, shortcut: 'bold' }),
      item(TEXT_ITALIC, 'Italic', 'edit', { ...CHECK, ...BUILT, shortcut: 'italicize' }),
      item(TEXT_UNDERLINE, 'Underline', 'edit', { ...CHECK, ...BUILT, shortcut: 'underline' }),
      item(TEXT_STRIKETHROUGH, 'Strikethrough', 'edit', {
        ...CHECK,
        ...BUILT,
        shortcut: 'strikethrough',
      }),
      item(TEXT_SUPERSCRIPT, 'Superscript', 'edit', {
        ...CHECK,
        ...BUILT,
        shortcut: 'superscript',
      }),
      item(TEXT_SUBSCRIPT, 'Subscript', 'edit', { ...CHECK, ...BUILT, shortcut: 'subscript' }),
      SEPARATOR,
      item(TEXT_SIZE_UP, 'Increase font size', 'edit', {
        ...BUILT,
        shortcut: 'increase-font-size',
      }),
      item(TEXT_SIZE_DOWN, 'Decrease font size', 'edit', {
        ...BUILT,
        shortcut: 'decrease-font-size',
      }),
    ]),
    item(TEXT_SPACING, 'Spacing', 'edit', {
      ...CHECK,
      ...BUILT,
      keywords: ['line', 'paragraph', 'character', 'scale', 'leading', 'tracking'],
    }),
    item(TEXT_SPLIT_BOX, 'Split box', 'edit', {
      ...BUILT,
      keywords: ['text box', 'divide', 'grouping'],
    }),
    item(TEXT_JOIN_BOXES, 'Join boxes', 'edit', {
      ...BUILT,
      keywords: ['text box', 'merge', 'grouping'],
    }),
    choices('list', 'List', 'edit', ['Bulleted', 'Numbered', 'None'], {
      ...ONE_OF,
      ...BUILT,
      keywords: ['bullets', 'numbering', 'indent'],
    }),
    SEPARATOR,
    choices(
      'align-objects',
      'Align objects',
      'edit',
      ['Left', 'Centre', 'Right', 'Top', 'Middle', 'Bottom'],
      BUILT,
    ),
    choices('centre-on-page', 'Centre on page', 'edit', ['Across', 'Up', 'Both'], {
      ...BUILT,
      keywords: ['center on page', 'middle of the page'],
    }),
    choices('distribute', 'Distribute', 'edit', ['Horizontally', 'Vertically'], BUILT),
    choices('match-size', 'Match size', 'edit', ['Width', 'Height', 'Both'], BUILT),
    choices('flip', 'Flip', 'edit', ['Horizontally', 'Vertically'], BUILT),
    choices('rotate', 'Rotate', 'participate', ['Clockwise', 'Counterclockwise'], BUILT),
    item(CROP_PICTURE, 'Crop', 'edit', {
      ...BUILT,
      ...CHECK,
      keywords: ['picture', 'cut', 'trim'],
    }),
    item(REPLACE_PICTURE, 'Replace picture', 'edit', { ...BUILT, keywords: ['image', 'swap'] }),
    item(PICTURE_ALT_TEXT, 'Alt text', 'edit', {
      ...BUILT,
      keywords: ['alternative text', 'description', 'accessibility'],
    }),
    item(SAVE_PICTURE, 'Save picture', 'edit', { ...BUILT, keywords: ['image', 'export'] }),
  ]),
  menu('pages', 'Pages', [
    item(ORGANISE_PAGES, 'Organise pages', 'edit', {
      ...BUILT,
      ...CHECK,
      keywords: ['reorder', 'organize', 'select pages'],
    }),
    SEPARATOR,
    submenu('pages-insert', 'Insert', [
      item(PAGES_INSERT_BLANK, 'Blank page', 'edit', {
        ...BUILT,
        shortcut: PAGES_INSERT_BLANK,
        keywords: ['add page', 'empty page'],
      }),
      item(PAGES_INSERT_PDF, 'From a PDF…', 'edit', {
        ...BUILT,
        shortcut: PAGES_INSERT_PDF,
        keywords: ['add pages', 'insert file', 'merge'],
      }),
      item(PAGES_INSERT_DOCUMENT, 'From a LiveDoc document…', 'edit', {
        ...BUILT,
        keywords: ['add pages', 'insert document', 'merge'],
      }),
      item(PAGES_INSERT_CLIPBOARD, 'From the clipboard', 'edit', {
        ...BUILT,
        keywords: ['paste', 'picture', 'image', 'text', 'screenshot'],
      }),
    ]),
    item(PAGES_DUPLICATE, 'Duplicate', 'edit', { ...BUILT, keywords: ['copy page'] }),
    item(PAGES_MOVE, 'Move to…', 'edit', { ...BUILT, keywords: ['reorder', 'page order'] }),
    item(PAGES_REVERSE, 'Reverse order', 'edit', { ...BUILT, keywords: ['reverse', 'backwards'] }),
    item(PAGES_DELETE, 'Delete', 'edit', {
      ...BUILT,
      shortcut: PAGES_DELETE,
      keywords: ['remove'],
    }),
    item(PAGES_EXTRACT, 'Extract…', 'participate', {
      ...BUILT,
      copyOut: true,
      keywords: ['new pdf from pages', 'save pages'],
    }),
    item(PAGES_SPLIT, 'Split…', 'participate', {
      ...BUILT,
      copyOut: true,
      keywords: ['separate', 'divide', 'by bookmarks'],
    }),
    item(PAGES_REPLACE, 'Replace…', 'edit', {
      ...BUILT,
      keywords: ['swap pages', 'replace page content', 'picture as page'],
    }),
    SEPARATOR,
    choices(
      'pages-rotate',
      'Rotate',
      'edit',
      ['Clockwise', 'Counterclockwise', 'Half turn'],
      BUILT,
    ),
    item(PAGES_CROP, 'Crop…', 'edit', { ...BUILT, keywords: ['crop box', 'margins', 'trim'] }),
    item(PAGES_RESIZE, 'Resize…', 'edit', {
      ...BUILT,
      keywords: ['page size', 'paper size', 'A4'],
    }),
    SEPARATOR,
    item(PAGES_LABELS, 'Page labels…', 'edit', {
      ...BUILT,
      keywords: ['numbering', 'renumber', 'roman numerals'],
    }),
    item(COMBINE_FILES, 'Combine files…', 'participate', {
      ...BUILT,
      copyOut: true,
      keywords: ['merge', 'join pdfs', 'binder'],
    }),
  ]),
  // The tools' keys are single letters the surface hears itself, never in a text field: they name no registry row.
  menu('tools', 'Tools', [
    item(TOOL_SELECT, 'Select', 'view', { checkable: 'radio', status: 'built' }),
    item(TOOL_HAND, 'Hand', 'view', { ...ONE_OF, ...BUILT, keywords: ['pan', 'drag'] }),
    item(TOOL_ZOOM, 'Zoom', 'view', { ...ONE_OF, ...BUILT, keywords: ['marquee', 'zoom to area'] }),
    SEPARATOR,
    submenu('fill-in', 'Fill in', [
      item(FILL_IN_HIGHLIGHT_FIELDS, 'Highlight fields', 'participate', { ...CHECK, ...BUILT }),
      item(FILL_IN_NEXT_FIELD, 'Next field', 'participate', BUILT),
      item(FILL_IN_CLEAR_ALL_FIELDS, 'Clear all fields', 'participate', BUILT),
      SEPARATOR,
      item(FILL_IN_IMPORT_FIELD_DATA, 'Import field data', 'participate', BUILT),
      item(FILL_IN_EXPORT_FIELD_DATA, 'Export field data', 'participate', BUILT),
    ]),
    item(RECOGNISE_TEXT, 'Recognise text', 'participate', {
      ...BUILT,
      keywords: ['ocr', 'scan', 'text recognition'],
    }),
    item(REVIEW_RECOGNISED_TEXT, 'Review recognised text', 'participate', {
      ...BUILT,
      keywords: ['ocr', 'correct', 'fix text', 'low confidence'],
    }),
    SEPARATOR,
    item(PREPARE_FIELDS, 'Prepare fields', 'edit', { ...CHECK, ...BUILT, keywords: ['form'] }),
    item(PREVIEW_FIELDS, 'Preview fields', 'edit', {
      ...CHECK,
      ...BUILT,
      keywords: ['form', 'fill'],
    }),
    submenu('redact', 'Redact', [
      item(REDACT_MARK, 'Mark for redaction', 'edit', {
        ...ONE_OF,
        ...BUILT,
        keywords: ['redact', 'black out', 'censor', 'hide text'],
      }),
      item(REDACT_MARK_PAGES, 'Mark pages…', 'edit', {
        ...BUILT,
        keywords: ['redact pages', 'black out pages'],
      }),
      item(REDACT_FIND, 'Find text to redact', 'edit', {
        ...CHECK,
        ...BUILT,
        keywords: ['search and redact', 'patterns', 'email', 'phone numbers'],
      }),
      item(REDACT_APPLY, 'Apply redactions', 'edit', {
        ...BUILT,
        keywords: ['redact', 'redacted copy', 'black out', 'remove for good'],
      }),
    ]),
    submenu('protect', 'Protect', [
      item(PROTECT_SET_PASSWORDS, 'Set passwords and permissions', 'edit', {
        ...BUILT,
        keywords: ['password', 'encrypt', 'permissions', 'secure'],
      }),
      item(PROTECT_REMOVE_PROTECTION, 'Remove protection', 'edit', {
        ...BUILT,
        keywords: ['password', 'decrypt', 'unlock'],
      }),
      item(PROTECT_REMOVE_HIDDEN, 'Remove hidden information', 'edit', {
        ...BUILT,
        keywords: ['sanitise', 'metadata', 'clean'],
      }),
    ]),
    choices('flatten', 'Flatten', 'edit', ['Marks', 'Fields', 'Both'], BUILT),
    item(REDUCE_FILE_SIZE, 'Reduce file size', 'edit', {
      ...BUILT,
      keywords: ['compress', 'optimise'],
    }),
    item(INCLUDE_RECOGNISED_TEXT, 'Include recognised text', 'edit', {
      ...BUILT,
      keywords: ['ocr', 'searchable', 'scan', 'text layer'],
    }),
    SEPARATOR,
    item(COMPARE, 'Compare', 'view', { ...BUILT, keywords: ['diff', 'versions'] }),
  ]),
  menu('help', 'Help', [
    item('search-the-menus', 'Search the menus', 'view', {
      shortcut: 'tool-finder',
      keywords: ['tool finder'],
      status: 'built',
    }),
    SEPARATOR,
    // The shell's own (office-shell.md "Help's pages"): Help opens the PDF landing, Report a bug the app's form.
    item('help', 'Help', 'view', BUILT),
    item(OFFICE_HELP_IMPROVE_ITEM, 'Report a bug', 'view', { keywords: ['feedback'], ...BUILT }),
    // Where the deployment takes abuse reports (docs/specs/016-platform/abuse-reports.md "Where"); anyone's.
    officeReportAbuseItem(),
    SEPARATOR,
    item('keyboard-shortcuts', 'Keyboard shortcuts', 'view', {
      shortcut: 'show-common-keyboard-shortcuts',
      status: 'built',
    }),
  ]),
];
