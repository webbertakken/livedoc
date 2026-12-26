// A PDF document's limits (docs/specs/035-pdf-documents/pdf-document.md "Limits", opening.md "Limits",
// live-editing-and-storage.md "Limits", marks.md "Limits").
import type { PdfAskCeilings } from './file-asks/budget';

/** Where readers look for `%PDF-`: a file with leading junk still opens. */
export const PDF_SNIFF_BYTES = 1_024;
/** (default) Marks in one PDF document: far past use, and a bound on what one open replays. Safe range: 1,000 up. */
export const PDF_MAX_MARKS = 20_000;
/** (default) A ceiling on a PDF document's pages; a file arriving with more opens and takes no insert. */
export const PDF_MAX_PAGES = 100_000;
/** (default) The smallest side a blank page or a resize sets, in points (organising-pages.md "Limits"). Safe range: 1
 *  to 72. */
export const PDF_MIN_PAGE_POINTS = 3;
/** (default) Remove white margins counts a pixel as drawn where any of its channels is below this (organising-pages.md
 *  "Limits"): paper's own near-white noise is left out. Safe range: 200 to 255. */
export const PDF_WHITE_LEVEL = 250;
/** (default) The most pixels a page is drawn in to find its white margins, a pixel a point below it (organising-pages.md
 *  "Limits"): an A4 page is 0.5 million. Safe range: 1,000,000 to 16,000,000. */
export const PDF_WHITE_MARGIN_MAX_PIXELS = 4_000_000;
/** (default) How long the engine may answer nothing while a call waits (an open, a draw, a bake) before whoever
 *  started it ends it (opening.md "Limits"). Measured on a 93 MB file: 0.03 s, 0.7 s, 0.5 s. Safe range: 10,000 to
 *  120,000. */
export const PDF_ENGINE_TIMEOUT_MS = 30_000;
/** (default) How often long work over a file's pages says it goes on (opening.md "Limits"). A second to a third of the
 *  silence a page allows. */
export const PDF_ENGINE_PROGRESS_MS = 5_000;
/** (default) The most memory the engine's reader may hold in a browser before it is ended; a 100 MB file read whole
 *  was measured at 724 MiB at most. Safe range: 2^29 to 2^31. */
export const PDF_WORKER_MAX_BYTES = 1_073_741_824;
/** (default) The same on a phone: a device that says it has 4 GB of memory or less, or says nothing and is touched. */
export const PDF_WORKER_PHONE_MAX_BYTES = 268_435_456;
/** (default) The most memory, in gigabytes, a device says it has and is still held to the phone's ceiling. */
export const PDF_PHONE_MAX_DEVICE_GB = 4;
/** (default) One draw of one page; a decompression bomb draws at most this. Safe range: 2^24 to 2^28. */
export const PDF_MAX_PAGE_PIXELS = 268_435_456;
/** (default) The whole-page picture a page is first drawn as (reading-surface.md "Limits"): sharper detail is the tiles'.
 *  Safe range: 2^21 to 2^25. */
export const PDF_PAGE_PICTURE_MAX_PIXELS = 8_388_608;
/** (default) One page's text read at once, twenty times a dense page; a page past it reads its first part. Safe
 *  range: 20,000 to 2,000,000. */
export const PDF_PAGE_TEXT_MAX_CHARS = 200_000;
/** (default) Fragments read from one page for its text boxes (editing-text.md "Limits"); a page of a paper holds about
 *  150, so past it the rest are left as drawn and counted. Safe range: 2,000 to 200,000. */
export const PDF_PAGE_FRAGMENTS_MAX = 20_000;
/** (default) Characters one text box holds as it is typed in (editing-text.md "Limits"); a page of dense text is about
 *  5,000. Safe range: 10,000 to 200,000. */
export const PDF_TEXT_BOX_MAX_CHARS = 50_000;
/** (default) Replacements one Replace all makes (editing-text.md "Limits"); more asks to narrow the search, so one
 *  change never holds the words of every box of a long file. Safe range: 1,000 to 100,000. */
export const PDF_REPLACE_ALL_MAX = 10_000;
/** (default) Bytes of one face embedded as a subset of the glyphs edited text uses (editing-text.md "Limits"); a
 *  large CJK subset is under a megabyte, so past it a bake refuses by name. Safe range: 1 MiB to 16 MiB. */
export const PDF_FONT_SUBSET_MAX_BYTES = 2_097_152;
/** (default) One page's pictures handed over at once (opening.md "What is read"); past it the first ones and a cut.
 *  Safe range: 100 to 10,000. */
export const PDF_PAGE_PICTURES_MAX = 500;
/** (default) One picture's pixels decoded to hand over (128 MiB as RGBA); past it the picture is listed without
 *  bytes. Safe range: 2^22 to 2^26. */
export const PDF_PICTURE_HANDED_MAX_PIXELS = 33_554_432;
/** The most a PDF page measures on a side, in points: the standard's own 200 inches. */
export const PDF_MAX_PAGE_POINTS = 14_400;
/** (default) An address longer than this is shown cut and never opened (security.md "Limits"). */
export const PDF_LINK_MAX_CHARS = 2_048;
/** (default) Deeper than any honest outline, page tree, field tree or tag tree: a walk stops there. */
export const PDF_MAX_TREE_DEPTH = 256;
/** (default) Bookmarks read from one file; past it the outline is cut and says so. Safe range: 1,000 to 100,000. */
export const PDF_OUTLINE_MAX_ITEMS = 20_000;
/** (default) Levels a move made here nests a bookmark to; deeper ones a file brings are shown. Safe range: 8 to 256. */
export const PDF_BOOKMARK_MAX_DEPTH = 32;
/** (default) Headings Bookmarks from headings lists. Safe range: 200 to 20,000. */
export const PDF_HEADINGS_MAX = 2_000;
/** (default) Fonts Properties > Fonts lists. Safe range: 100 to 10,000. */
export const PDF_FONTS_MAX = 1_000;
/** (default) Actions read for Properties > Security; past it the counts are at least. Safe range: 1,000 to 100,000. */
export const PDF_ACTIONS_READ_MAX = 10_000;
/** (default) Entries shown in Properties' Additional metadata tree. Safe range: 1,000 to 50,000. */
export const PDF_XMP_TREE_NODES_MAX = 5_000;
/** (default) How many times the body size an untagged heading is set at, at least. Safe range: 1.05 to 2. */
export const PDF_HEADING_SIZE_RATIO = 1.15;
/** (default) Links read on one page. Safe range: 500 to 50,000. */
export const PDF_PAGE_MAX_LINKS = 5_000;
/** (default) A property of the file (title, author, subject, keywords, producer) is cut to it (security.md "Limits"). */
export const PDF_PROPERTY_MAX_CHARS = 2_048;
/** (default) A file's string shown as a name (a page label, a bookmark, an embedded file) is cut to it. */
export const PDF_NAME_MAX_CHARS = 255;
/** (default) Custom properties listed and set (document-tools.md "Limits"). Safe range: 10 to 1,000. */
export const PDF_CUSTOM_PROPERTIES_MAX = 100;
/** (default) A file's XMP metadata read or written; larger is kept as it is (document-tools.md "Limits"). */
export const PDF_XMP_MAX_BYTES = 1_048_576;
/** (default) A Text mark's or a note's words, and the text a text mark covered; longer belongs in a document. */
export const PDF_MARK_TEXT_MAX_CHARS = 10_000;
/** (default) The quadrilaterals of one text mark: a page of small type selected whole is a few hundred lines. */
export const PDF_MARK_MAX_QUADS = 2_000;
/** The line of an Underline, a Strikethrough and a Squiggly underline, in points: as the file's readers draw them. */
export const PDF_MARK_LINE_PT = 1;
/** (default) A squiggly underline's tooth, wide and high, in points (marks.md "Limits"). Safe range: 1 to 4. */
export const PDF_SQUIGGLE_STEP_PT = 2;
/** (default) The points of one Drawing; a stroke past it starts a new one (marks.md "Limits"). */
export const PDF_DRAWING_MAX_POINTS = 20_000;
/** (default) Strokes begun closer in time to the last one's end are one Drawing. Safe range: 300 to 3,000. */
export const PDF_DRAWING_JOIN_MS = 1_000;
/** (default) A stroke's points closer than this, in points, are kept as one. Safe range: 0.25 to 2. */
export const PDF_DRAWING_STEP_PT = 0.5;
/** A line's width, in points (marks.md "Changing a mark": width 0.5 to 12). */
export const PDF_MARK_WIDTH_MIN_PT = 0.5;
export const PDF_MARK_WIDTH_MAX_PT = 12;
/** (default) A drag spanning less both ways, in points, makes no line or shape (marks.md "Limits"). Safe range: 1 to 6. */
export const PDF_SHAPE_MIN_PT = 2;
/** (default) Corners of one Polygon, Cloud or Connected lines (marks.md "Limits"); the last press past it ends it. */
export const PDF_POLYGON_MAX_CORNERS = 1000;
/** (default) A Cloud's arc across, in points, as drawn (marks.md "Limits"); safe range 6 to 24. */
export const PDF_CLOUD_ARC_PT = 12;
/** (default) Screen pixels from a mark's line that a press still selects it (marks.md "Limits"). Safe range: 4 to 12. */
export const PDF_MARK_REACH_PX = 6;
/** (default) A mark's subject (marks.md "Limits"). */
export const PDF_MARK_SUBJECT_MAX_CHARS = 64;
/** (default) Screen pixels from a stroke's line that Erase still rubs it out (marks.md "Limits"). Safe range: 4 to 16. */
export const PDF_ERASER_REACH_PX = 8;
/**
 * (default) Screen pixels from a mark that a finger's tap still selects it: half the 44 px target a finger is given
 * (marks.md "Limits"; accessibility.md). Safe range: 16 to 30.
 */
export const PDF_MARK_TOUCH_REACH_PX = 22;
/** (default) Screen pixels between a selected mark and its outline (marks.md "Limits"). Safe range: 2 to 6. */
export const PDF_MARK_OUTLINE_PX = 3;
/** (default) Screen pixels a pointer moves before a press is a drag (marks.md "Limits"). Safe range: 2 to 6. */
export const PDF_DRAG_SLOP_PX = 3;
/** (default) How near a moved box snaps to a smart guide, in CSS pixels (objects.md "Arranging": Smart guides; "Limits"):
 *  the canvas's own. Safe range: 3 to 12. */
export const PDF_GUIDE_SNAP_PX = 6;
/** (default) How near a line or shape drawn snaps to the page's own lines, in CSS pixels (marks.md "Limits"). 3 to 12. */
export const PDF_SNAP_PX = 6;
/** (default) Points an arrow key moves a selected mark, and with ⇧ (marks.md "Limits"). */
export const PDF_MARK_NUDGE_PT = 1;
export const PDF_MARK_NUDGE_FAR_PT = 10;
/** (default) An arrowhead's side, in line widths (marks.md "Limits"). Safe range: 3 to 6. */
export const PDF_ARROW_HEAD_WIDTHS = 4;
/** (default) An arrowhead's side at the least, in points (marks.md "Limits"). Safe range: 4 to 10. */
export const PDF_ARROW_HEAD_MIN_PT = 6;
/** (default) A Note's glyph, square, in points (marks.md "Limits"). Safe range: 12 to 32. */
export const PDF_NOTE_SIZE_PT = 20;
/** (default) The largest file a Pinned file holds, in bytes: written into the bake, which must itself fit a file tab's
 *  cap (marks.md "Limits"). Safe range: 1 MiB to 50 MiB. */
export const PDF_PINNED_FILE_MAX_BYTES = 26_214_400;
/** (default) A Text box opened by a press, in points, before it narrows to its words (marks.md "Limits"). Safe
 *  range: 144 to 360. */
export const PDF_TEXT_BOX_WIDTH_PT = 216;
/** (default) Room between a Text's or a Callout's box and its words, in points. Safe range: 0 to 6. */
export const PDF_TEXT_PADDING_PT = 2;
/** (default) The sizes a Text's or a Callout's words are set at, in points. */
export const PDF_TEXT_SIZE_MIN_PT = 4;
export const PDF_TEXT_SIZE_MAX_PT = 144;
/** (default) How far a Callout's knee stands out from its box, in points. Safe range: 6 to 24. */
export const PDF_CALLOUT_KNEE_PT = 12;
/** (default) The steps the rotate handle and Properties' Angle turn a mark by, in degrees (marks.md "Limits"). Safe
 *  range: 5 to 45. */
export const PDF_ROTATE_SNAP_DEGREES = 15;
/** (default) Screen pixels between a mark's box and its rotate handle (marks.md "Limits"). Safe range: 16 to 40. */
export const PDF_ROTATE_HANDLE_GAP_PX = 24;
/** (default) A stamp's line as placed, in characters: a display name and a time fit (marks.md "Limits"). Safe range:
 *  100 to 1,000. */
export const PDF_STAMP_LINE_MAX_CHARS = 300;
/** (default) One field of a stamp identity, in characters: four fit the 4 KB preferences with room (marks.md
 *  "Limits"). Safe range: 32 to 128. */
export const PDF_STAMP_IDENTITY_FIELD_MAX_CHARS = 64;
/** (default) A custom stamp's picture as kept, 2 MiB: larger is drawn smaller first (custom-stamps.md "Limits"). */
export const PDF_STAMP_MAX_BYTES = 2_097_152;
/** (default) A custom stamp picture's longer side as kept: a third of an A4 page printed at 600 dpi. Safe range: 600 to
 *  2,400. */
export const PDF_CUSTOM_STAMP_MAX_SIDE_PX = 1_200;
/** (default) Pixels a point a PDF page is drawn at to become a custom stamp (144 dpi). Safe range: 1 to 4. */
export const PDF_CUSTOM_STAMP_PAGE_SCALE = 2;
/** (default) Custom stamps one owner keeps: more than a grid is read through; at most 400 MiB of pictures. */
export const PDF_CUSTOM_STAMPS_MAX = 200;
/** (default) A custom stamp's name: a cell's label. */
export const PDF_CUSTOM_STAMP_NAME_MAX_CHARS = 64;
/** (default) A custom stamp category's name: a section's heading. */
export const PDF_CUSTOM_STAMP_CATEGORY_MAX_CHARS = 32;
/** (default) Past it the stored file is replaced (saving.md "Limits"); the room refuses a state beyond it. */
export const PDF_LIVE_CHANGES_MAX_BYTES = 4_194_304;
/** (default) Past it an idle Editor's surface replaces the stored file: three quarters of the ceiling, so ordinary use
 *  never meets the ceiling itself (live-editing-and-storage.md "Replacing the stored file"). */
export const PDF_REPLACE_AT_BYTES = 3_145_728;
/** (default) How long nothing changed here or arrived before a surface replaces the stored file for the budget.
 *  Safe range: 5,000 to 120,000. */
export const PDF_REPLACE_IDLE_MS = 20_000;
/** (default) One posted update: the api's body cap, as a text document's. */
export const PDF_UPDATE_MAX_BYTES = 8_000_000;
/** One stored chunk of the encoded state: under the room's 2,000,000-byte row cap with room for the row's columns. */
export const PDF_CHUNK_BYTES = 1_900_000;
/** (default) The update log's size past which compaction folds it into chunks: the live changes' own ceiling. */
export const PDF_LOG_BYTES = PDF_LIVE_CHANGES_MAX_BYTES;
/** (default) The update log's count past which compaction folds it, as a text document's. Safe range: 100 to 5,000. */
export const PDF_LOG_UPDATES = 500;
/** (default) How long a change the room has not confirmed waits before this browser keeps it, as a text document's.
 *  Safe range: 100 to 2,000. */
export const PDF_LOCAL_SAVE_MS = 500;
/** (default) A failed save in This Browser is written again by itself after this long, as a text document's. Safe
 *  range: 1,000 to 60,000. */
export const PDF_LOCAL_SAVE_RETRY_MS = 5_000;
/** Changes typed within this long of each other are one step of a person's undo, as a text document's. */
export const PDF_UNDO_GROUP_MS = 500;
/** The most base64 one `pdf` op carries: inside the room's 256 KB message cap with room for the envelope. */
export const PDF_FRAME_CHARS = 200_000;
/** (default) A coordinate read from a file is held within two pages' reach of the page's origin (security.md "Limits"). */
export const PDF_MAX_COORDINATE = 28_800;
/** (default) Marks read on one page; a page past it reads its first, and the rest still draw. Safe range: 500 to 50,000. */
export const PDF_PAGE_MAX_MARKS = 5_000;
/** (default) Fields read from one file, and places read on one page (fields.md "Limits"). */
export const PDF_MAX_FIELDS = 10_000;
/** (default) Copies one Create multiple copies makes (building-fields.md "Limits"). Safe range: 100 to 10,000. */
export const PDF_FIELD_COPIES_MAX = 1_000;
/** (default) Pages one Detect fields reads (building-fields.md "Limits"). Safe range: 20 to 1,000. */
export const PDF_DETECT_PAGES_MAX = 200;
/** (default) Proposals one Detect fields lists (building-fields.md "Limits"). Safe range: 50 to PDF_MAX_FIELDS. */
export const PDF_DETECT_PROPOSALS_MAX = 500;
/** (default) A line or box wide enough to write on, in points: half an inch. Safe range: 18 to 144. */
export const PDF_DETECT_LINE_MIN_PT = 36;
/** (default) Underscores typed in a row that make a blank. Safe range: 3 to 10. */
export const PDF_DETECT_UNDERSCORES_MIN = 4;
/** (default) A text field standing on a line, in points: a line of 12-point words. Safe range: 12 to 30. */
export const PDF_DETECT_TEXT_HEIGHT_PT = 18;
/** (default) A tick box's shortest side, in points. Safe range: 4 to 10. */
export const PDF_DETECT_TICK_MIN_PT = 6;
/** (default) A tick box's longest side, in points. Safe range: 12 to 30. */
export const PDF_DETECT_TICK_MAX_PT = 20;
/** (default) How much longer a tick box's longer side may be than its shorter, as a share. Safe range: 0.1 to 0.5. */
export const PDF_DETECT_SQUARE_SLACK = 0.25;
/** (default) Tick-sized boxes side by side that make one comb field. Safe range: 2 to 6. */
export const PDF_DETECT_COMB_MIN = 3;
/** (default) A text box's lowest height, in points. Safe range: 8 to 14. */
export const PDF_DETECT_TEXT_MIN_HEIGHT_PT = 10;
/** (default) A text box's highest height, in points: taller is a frame. Safe range: 24 to 72. */
export const PDF_DETECT_TEXT_MAX_HEIGHT_PT = 40;
/** (default) How far beside a blank its label may stand, in points: an inch. Safe range: 24 to 144. */
export const PDF_DETECT_LABEL_GAP_PT = 72;
/** (default) How far above a blank its label may stand, in points. Safe range: 12 to 36. */
export const PDF_DETECT_LABEL_ABOVE_PT = 24;
/** (default) How far from the last a radio button of a row may stand, in points: two inches. Safe range: 36 to 288. */
export const PDF_DETECT_RADIO_GAP_PT = 144;
/** (default) How far below the last a radio button of a column may stand, in points. Safe range: 6 to 72. */
export const PDF_DETECT_RADIO_STEP_PT = 24;
/** (default) A field's full name (building-fields.md "Limits"). */
export const PDF_FIELD_NAME_MAX_CHARS = 255;
/** (default) One field value, unless the field's own maximum is smaller (fields.md "Limits"). */
export const PDF_FIELD_VALUE_MAX_CHARS = 100_000;
/** (default) Options of one dropdown or list (building-fields.md "Limits"). */
export const PDF_FIELD_OPTIONS_MAX = 5_000;
/** (default) A simple formula, in characters (building-fields.md "Limits"). Safe range: 200 to PDF_FIELD_SCRIPT_MAX_CHARS. */
export const PDF_FORMULA_MAX_CHARS = 2_000;
/** (default) Typing rests this long before a field's value is sent; safe range 300 to 3,000 (fields.md "Limits"). */
export const PDF_FIELD_IDLE_MS = 1_000;
/** (default) Places whose tops lie this close, in points, are one row of a page's tab order; safe range 0 to 6 (fields.md
 *  "Filling"). */
export const PDF_FIELD_ROW_SLACK_PT = 2;
/** (default) A remembered entry at most; a longer value is not kept; safe range 50 to 1,000 (fields.md "Limits"). */
export const PDF_REMEMBERED_VALUE_MAX_CHARS = 200;
/** (default) Remembered entries offered for one field name; safe range 1 to 20 (fields.md "Limits"). */
export const PDF_REMEMBERED_VALUES_PER_NAME = 8;
/** (default) Field names remembered in one browser for one person; safe range 50 to 2,000 (fields.md "Limits"). */
export const PDF_REMEMBERED_NAMES_MAX = 500;
/** (default) The longest field script LiveDoc reads: Acrobat's own calls are a line long; a longer one is not understood. */
export const PDF_FIELD_SCRIPT_MAX_CHARS = 4_096;
/** (default) Signatures read from one file; more are kept in the file and not listed (signing.md "Limits"). */
export const PDF_MAX_SIGNATURES = 1_000;
/** (default) Signatures checked on open; more are checked one at a time when asked (signing.md "Limits"). */
export const PDF_MAX_SIGNATURES_CHECKED = 200;
/** (default) Rows whose later changes are read as the Signatures panel shows them, each opening its signed version
 * (signing.md "Limits"). Safe range: 1 to 200. */
export const PDF_MAX_LATER_CHANGES_READ = 20;
/** (default) Saves after a signature that are read for what they changed; past it, the changes can't be listed whole
 * (signing.md "Limits"). Safe range: 10 to 1,000. */
export const PDF_LATER_REVISIONS_MAX = 200;
/** (default) The objects one save packs together, read to 64 MiB inflated. Safe range: 8 MiB to 256 MiB. */
export const PDF_LATER_REVISIONS_MAX_BYTES = 67_108_864;
/** (default) Objects looked through to see which page, mark or field a change belongs to; past it, the changes can't
 * be listed whole. Safe range: 20,000 to 1,000,000. */
export const PDF_LATER_OBJECTS_MAX = 200_000;
/** (default) Kept drawn signatures one person keeps, and as many initials (signing.md "Limits"). Safe range: 1 to 20. */
export const PDF_KEPT_SIGNATURES = 5;
/** (default) A drawn signature's picture as kept or placed, 1 MiB: larger is drawn smaller first (signing.md
 *  "Limits"). Safe range: 256 KiB to `PDF_STAMP_MAX_BYTES`. */
export const PDF_SIGNATURE_PICTURE_MAX_BYTES = 1_048_576;
/** (default) A drawn signature's natural width in points (signing.md "Drawn signatures"): two and a half inches. */
export const PDF_SIGNATURE_WIDTH_PT = 180;
/** (default) Drawn initials' natural width in points: one inch. */
export const PDF_INITIALS_WIDTH_PT = 72;
/** (default) One signature's bytes read; a signature with its certificates is tens of kilobytes. */
export const PDF_SIGNATURE_MAX_BYTES = 1_048_576;
/** (default) How far before a signature's bytes its own dictionary is looked for, 64 KiB: a dictionary without them
 *  is a few hundred bytes. Safe range: 16 KiB to 1 MiB. */
export const PDF_SIGNATURE_DICTIONARY_MAX_BYTES = 65_536;
/** (default) A certificate file read to sign with (signing.md "Limits"); real ones are a few kilobytes. */
export const PDF_CERTIFICATE_FILE_MAX_BYTES = 1_048_576;
/** (default) Room kept in a signed file for the signature's bytes, 32 KiB (signing.md "Limits"): a B-B signature with
 *  a chain of certificates is about 25 KB in all. Safe range: 16 KiB to 64 KiB. */
export const PDF_SIGNATURE_RESERVED_BYTES = 32_768;
/**
 * The largest stored file the room bakes to check a Participant's signature (signing.md "Limits"). Measured
 * (scripts/room-bake-memory.ts): the check's peak memory grows about seven times the stored file's size, 61 MB above
 * an empty file's at 8 MB, so 8 MB leaves half of the 128 MB a room has for the rest of it. Safe range: 1 MB to 8 MB.
 */
export const PDF_PARTICIPANT_SIGNING_MAX_BYTES = 8_388_608;
/**
 * (default) What may follow the bake in a Participant's signed file (signing.md "Limits"): a signature with its DSS.
 * Safe range: 262,144 (a B-B signature) to 16,777,216 (a room's memory).
 */
export const PDF_SIGNATURE_ADDITION_MAX_BYTES = 8_388_608;
/** (default) A visible certificate signature's box placed by a press, in points (signing.md "Choosing the place"): a
 *  drawn signature's width. Safe range: 72 to 288. */
export const PDF_CERTIFICATE_BOX_WIDTH_PT = 180;
/** (default) Its height in points: four lines at 12 pt. Safe range: 24 to 144. */
export const PDF_CERTIFICATE_BOX_HEIGHT_PT = 54;
/** (default) A drag narrower or lower than this, in points, places the box as a press does. Safe range: 8 to 48. */
export const PDF_CERTIFICATE_BOX_MIN_PT = 24;
/** (default) The largest size a visible signature's lines are set at, in points (signing.md "The visible
 *  appearance"). Safe range: 8 to 24. */
export const PDF_CERTIFICATE_TEXT_MAX_PT = 12;
/** (default) The smallest; below it the lines are cut at the box. Safe range: 3 to 8. */
export const PDF_CERTIFICATE_TEXT_MIN_PT = 4;
/** (default) The most of a visible signature's width its graphic takes (signing.md "The visible appearance": Its
 *  graphic). Safe range: 0.25 to 0.6. */
export const PDF_CERTIFICATE_GRAPHIC_SHARE = 0.4;
/** (default) The space kept round the graphic, inside the frame, in points. Safe range: 0 to 6. */
export const PDF_CERTIFICATE_GRAPHIC_INSET_PT = 2;
/** (default) Names What it covers lists before "and 2 others" (signing.md "Certificate signatures"). Safe range: 1
 *  to 6. */
export const PDF_SIGNING_COVER_NAMES = 3;
/**
 * (default) Objects in what follows the bake: a signature, its field, its appearance and its DSS are a few dozen.
 * Safe range: 64 to 100,000.
 */
export const PDF_SIGNATURE_ADDITION_MAX_OBJECTS = 10_000;
/** (default) A reason, a place or contact details given when signing (signing.md "Limits"). */
export const PDF_SIGNATURE_FIELD_MAX_CHARS = 200;
/** (default) Embedded files listed and added here; a file with more keeps them all (document-tools.md "Limits"). */
export const PDF_EMBEDDED_FILES_MAX = 500;
/** (default) The most of one embedded file read out to be saved or opened: a stored file's cap
 *  (reading-surface.md "Embedded files"). */
export const PDF_EMBEDDED_FILE_MAX_BYTES = 100_000_000;
/** (default) PDF layers read from one file; more are shown as the file sets them and not listed. */
export const PDF_MAX_LAYERS = 1_000;
/** (default) How wide the first page's picture is that a browser sends for the thumbnail: twice the widest card a
 *  list draws. Safe range: 240 to 960. */
export const PDF_THUMBNAIL_WIDTH_PX = 480;
/** (default) The longest side that picture may have: a page four times as tall as wide still fits. The server
 *  refuses more. */
export const PDF_THUMBNAIL_MAX_SIDE_PX = 1_024;
/** (default) The most bytes that picture may be, a JPEG: a page of photographs at that size. A list of 50 rows
 *  stays under 14 MB as base64. */
export const PDF_THUMBNAIL_MAX_BYTES = 200_000;
/** (default) How long after its last confirmed change a surface sends the picture again: past the room's own write
 *  of a change (2 s idle). Safe range: 2,000 to 60,000. */
export const PDF_THUMBNAIL_IDLE_MS = 5_000;
/** (default) The least time between two pictures one surface sends, as the room writes at most once a minute. */
export const PDF_THUMBNAIL_MIN_INTERVAL_MS = 60_000;
/** The least and the most a page is zoomed (reading-surface.md "Limits"), as scales: Acrobat's range, 10% to 6400%. */
export const PDF_ZOOM_MIN = 0.1;
export const PDF_ZOOM_MAX = 64;
/** (default) Where Zoom in and Zoom out stop, as scales: Acrobat's own steps within the range. */
export const PDF_ZOOM_STEPS: readonly number[] = [
  0.1, 0.125, 0.25, 0.333, 0.5, 0.667, 0.75, 1, 1.25, 1.5, 2, 3, 4, 6, 8, 12, 16, 24, 32, 64,
];
/** (default) Fit width's ceiling, so a page on a wide window is not drawn larger than it reads well. Safe range: 1
 *  to 4. */
export const PDF_FIT_WIDTH_MAX = 2;
/** (default) ⌘ with the wheel multiplies the zoom by e to this times the pixels wheeled: a notch of 100 is 22%.
 *  Safe range: 0.001 to 0.005. */
export const PDF_WHEEL_ZOOM_RATE = 0.002;
/** (default) How long a wheel rests before it turns another row of a display that shows one row. Safe range: 150 to
 *  600. */
export const PDF_WHEEL_TURN_MS = 300;
/** (default) How long a wheel's or a pinch's zoom rests before it is told to telemetry, once a gesture. Safe range:
 *  200 to 1,000. */
export const PDF_ZOOM_SETTLE_MS = 400;
/** (default) How long a tap is down, and the pause between a double tap's two (reading-surface.md "Phone and tablet").
 *  Safe range: 200 to 500. */
export const PDF_DOUBLE_TAP_MS = 300;
/** (default) How far, in CSS pixels, a tap moves while down, and how far apart a double tap's two are. Safe range: 10
 *  to 40. */
export const PDF_DOUBLE_TAP_PX = 24;
/** (default) How far, in CSS pixels, a press with the Hand moves before it drags the pages rather than clicks
 *  (reading-surface.md "The toolbar"). Safe range: 2 to 10. */
export const PDF_HAND_DRAG_PX = 4;
/** (default) The share of the view's height a screen is, as Space turns it: Chromium's own for Page Down. Safe range:
 *  0.75 to 0.95. */
export const PDF_SCREEN_STEP = 0.875;
/** (default) How long, in milliseconds, a snapshot's box stays on the pages with "Snapshot copied" on it
 *  (reading-surface.md "Edit"). Safe range: 800 to 2500. */
export const PDF_SNAPSHOT_SHOWN_MS = 1500;
/** (default) How long, in milliseconds, a finger is held still to select a word, Android's own (reading-surface.md
 *  "Phone and tablet"). Safe range: 400 to 800. */
export const PDF_LONG_PRESS_MS = 500;
/** (default) Where pages are drawn for print where a browser cannot print a PDF it is handed, in dots an inch
 *  (files-print-and-sync.md "Printing"). Safe range: 100 to 300. */
export const PDF_PRINT_DPI = 150;
/** (default) How long the print frame stays where the browser never says its print dialog closed. Safe range: 10,000
 *  to 300,000. */
export const PDF_PRINT_FRAME_MS = 60_000;
/** (default) Pages as pictures' highest resolution, in dots an inch (files-print-and-sync.md "Pages as pictures"): a
 *  Letter page at 600 dpi is 33 megapixels. */
export const PDF_PICTURE_MAX_DPI = 600;
/** Pages as pictures' lowest resolution: a page's own points, one dot each. */
export const PDF_PICTURE_MIN_DPI = 72;
/** (default) Pages as pictures' resolution when its dialog opens. Safe range: 72 to 600. */
export const PDF_PICTURE_DPI = 150;
/** (default) The most pixels one page's picture is drawn at; past it the page is drawn smaller, its shape kept. A4
 *  and Letter at 600 dpi are under it. Safe range: 2^24 to 2^28. */
export const PDF_PICTURE_MAX_PIXELS = 40_000_000;
/** (default) A JPEG picture's quality, past what a page shows. Safe range: 0.75 to 0.98. */
export const PDF_PICTURE_JPEG_QUALITY = 0.92;
/** (default) A tile's side in CSS pixels (reading-surface.md "The pages", "Limits"). Safe range: 256 to 1,024. */
export const PDF_TILE_PX = 512;
/** (default) The tiles a desktop keeps, in bytes of their pictures; least lately shown let go first. */
export const PDF_TILE_CACHE_BYTES = 134_217_728;
/** (default) The pixel buffers the engine's worker keeps to draw the next picture into (reading-surface.md "The
 *  pages"). Safe range: 2 to 8. */
export const PDF_PIXEL_POOL_BUFFERS = 4;
/** (default) Their bytes in all; a buffer larger is never kept. Safe range: 16 to 128 MiB. */
export const PDF_PIXEL_POOL_BYTES = 67_108_864;
/** (default) The tiles a phone keeps (reading-surface.md "Phone and tablet"). */
export const PDF_TILE_PHONE_CACHE_BYTES = 50_331_648;
/** (default) The most device pixels a CSS pixel a phone's tiles are drawn at. */
export const PDF_PHONE_PIXEL_RATIO = 2;
/** (default) CSS pixels a side of the square a thumbnail of the left panel is fitted into (reading-surface.md
 *  "Thumbnails"). Safe range: 96 to 224. */
export const PDF_THUMBNAIL_BOX_PX = 160;
/** (default) CSS pixels a side of the organise view's thumbnail box at its smallest, as it opens, and at its largest
 *  (organising-pages.md "The organise view", "Limits"). Safe ranges: 64 to 128, the two between, 240 to 480. */
export const PDF_ORGANISE_MIN_BOX_PX = 96;
export const PDF_ORGANISE_BOX_PX = 160;
export const PDF_ORGANISE_MAX_BOX_PX = 320;
/** (default) Pages whose text the surface keeps read for selecting, least lately used let go first (reading-surface.md
 *  "Limits"). Safe range: 8 to 256. */
export const PDF_PAGE_TEXTS_KEPT = 32;
/** (default) Paragraphs a page's accessible tree holds; past it the rest joins the last (accessibility.md "Limits"). A
 *  page of plans has tens of thousands of runs. Safe range: 1,000 to 20,000. */
export const PDF_TREE_MAX_NODES_A_PAGE = 5_000;
/** (default) Places Previous view keeps, the oldest let go first (reading-surface.md "The pages", "Limits"). Safe
 *  range: 20 to 1,000. */
export const PDF_VIEW_HISTORY_MAX = 100;
/** (default) How long a find query rests before it is searched (reading-surface.md "Find"). Safe range: 100 to 600. */
export const PDF_FIND_SETTLE_MS = 250;
/** (default) Characters of a find result's line shown either side of the match in All results. Safe range: 20 to 80. */
export const PDF_FIND_CONTEXT_CHARS = 40;
/** (default) Find results listed; the count still says there are more (reading-surface.md "Find", "Limits"). */
export const PDF_FIND_MAX_RESULTS = 10_000;
/** (default) The bend of Dark pages' lightness mirror: a grey at 4.5:1 on white stays at 4.5:1 or more on dark paper
 *  (dark-pages.md "The recolouring", "Limits"). Safe range: 0.5 to 0.7. */
export const DARK_PAGES_CURVE = 0.65;
/** (default) Distinct colours, five bits a channel, that make a picture a photograph. Safe range: 32 to 128. */
export const DARK_PAGES_PICTURE_COLOURS = 48;
/** (default) A picture covering more of its page than this is a scanned page, mirrored like the rest. Safe range:
 *  0.7 to 0.95. */
export const DARK_PAGES_PAGE_PICTURE_SHARE = 0.85;
/** (default) A tile's step past which it should move to the GPU; set by measurement. Safe range: 8 to 50. */
export const DARK_PAGES_STEP_BUDGET_MS = 16;
/** (default) The longer side, in pixels, a picture is drawn at to count its colours. Safe range: 64 to 256. */
export const DARK_PAGES_PICTURE_SAMPLE_PX = 96;
/** (default) Pixels a side, in the file, of the least picture judged a photograph. Safe range: 32 to 128. */
export const DARK_PAGES_PICTURE_MIN_SIDE = 64;
/** (default) Dark pages' steps logged: the first, then one in this many (dark-pages.md "Telemetry and
 *  observability"). Safe range: 1 to 1,000. */
export const DARK_PAGES_LOG_EVERY = 50;
/** (default) The largest comments file Import comments reads: the api's body cap (comments.md "Limits"). Safe range:
 *  1,000,000 to 8,000,000. */
export const PDF_IMPORT_COMMENTS_MAX_BYTES = 8_000_000;
/** (default) The largest field data file Import field data reads: the api's body cap (fields.md "Limits"). Safe range:
 *  1,000,000 to 8,000,000. */
export const PDF_FIELD_DATA_MAX_BYTES = 8_000_000;
/** (default) Annotations one import reads; the rest are counted as skipped (comments.md "Limits"). Safe range: 1,000
 *  to 50,000. */
export const PDF_IMPORT_COMMENTS_MAX = 10_000;
/** (default) Arrays and dictionaries one inside another in an FDF file (comments.md "Limits"). Safe range: 8 to 256. */
export const PDF_FDF_MAX_DEPTH = 32;
/** (default) Objects in an FDF file: an annotation and its pop-up each (comments.md "Limits"). Safe range: 2,000 to
 *  100,000. */
export const PDF_FDF_MAX_OBJECTS = 30_000;
/** (default) One string in an FDF file (comments.md "Limits"). Safe range: 10,000 to 8,000,000. */
export const PDF_FDF_MAX_STRING_BYTES = 1_000_000;
/** (default) Lines and boxes read on one page (fields.md "The page's lines and boxes"); more are cut. */
export const PDF_PAGE_RULES_MAX = 5_000;
/** (default) A level or upright segment this long or longer, in points, is a line; safe range 2 to 24. */
export const PDF_RULE_MIN_PT = 6;
/** (default) A filled rectangle this thin or thinner, in points, is a line; safe range 0.5 to 4. */
export const PDF_RULE_THICK_PT = 2;
/** (default) How far from round a circle may be, as a share of its half width; safe range 0.02 to 0.2. */
export const PDF_RULE_CIRCLE_SLACK = 0.08;
/** (default) A box a fill mark is sized to, each side at most, in points (fields.md "Placing a fill mark"); safe range
 *  24 to 144. */
export const PDF_FILL_BOX_MAX_PT = 72;
/** (default) A Tick's and a Cross's margin in a box, a share of its side; safe range 0 to 0.3. */
export const PDF_FILL_MARK_INSET = 0.15;
/** (default) A Tick and a Cross across, in points, in no box; safe range 6 to 24. */
export const PDF_FILL_MARK_PT = 10;
/** (default) A Tick's and a Cross's line, a share of its side; safe range 0.05 to 0.2. */
export const PDF_FILL_MARK_LINE_SHARE = 0.125;
/** (default) A Tick's and a Cross's line at the most, in points; safe range 1 to 6. */
export const PDF_FILL_MARK_LINE_MAX_PT = 3;
/** (default) A fill mark's colour as placed: a written form's ink. */
export const PDF_FILL_MARK_COLOUR = '#000000';
/** (default) A Circle's width in no box, in points, half as tall; safe range 12 to 96. */
export const PDF_FILL_CIRCLE_PT = 36;
/** (default) A Circle's room around the box it rings, in points; safe range 0 to 12. */
export const PDF_FILL_CIRCLE_OUTSET_PT = 3;
/** (default) A Line's length in no box, in points; safe range 12 to 144. */
export const PDF_FILL_LINE_PT = 36;
/** (default) A Dot's, a Circle's and a Line's line, in points; safe range 0.5 to 4. */
export const PDF_FILL_LINE_WIDTH_PT = 1.5;
/** (default) Boxes and cells this close in size and place are one row of a comb, in points; safe range 0.25 to 3. */
export const PDF_FILL_COMB_SLACK_PT = 1;
/** (default) A fill Text sits on a line this far under the press, or less, in points; safe range 6 to 48. */
export const PDF_FILL_SNAP_PT = 24;
/** (default) A fill Text sits on a line this far over the press, or less, in points; safe range 0 to 12. */
export const PDF_FILL_TEXT_PADDING_PT = 4;
/** (default) A fill Text's size on a page with no text, in points; safe range 6 to 24. */
export const PDF_FILL_TEXT_SIZE_PT = 12;

/** (default) Room kept in the file for a signature with its time stamp token (signing.md "A time stamp"): a
 *  token with its authority's certificates is a few kilobytes more than B-B. Safe range: 40,960 to 131,072. */
export const PDF_TIME_STAMPED_RESERVED_BYTES = 65_536;
/** (default) A time stamp query relayed (signing.md "The relay"): a real one is under 100 bytes. Safe range: 256 to
 *  4,096. */
export const PDF_TIME_STAMP_QUERY_MAX_BYTES = 1_024;
/** (default) A time stamp reply relayed: one with its authority's certificates is a few kilobytes. Safe range: 16,384
 *  to 262,144. */
export const PDF_TIME_STAMP_REPLY_MAX_BYTES = 65_536;
/** (default) How long an authority or a revocation service is waited for, in milliseconds. Safe range: 3,000 to
 *  30,000. */
export const PDF_TIME_STAMP_TIMEOUT_MS = 10_000;
/** (default) Time stamps, and revocation fetches, a minute per owner. Safe range: 5 to 120. */
export const PDF_TIME_STAMP_RATE = 30;
/** (default) An OCSP reply or a CRL relayed: a large issuer's CRL runs to megabytes. Safe range: 1,048,576 to
 *  16,777,216. */
export const PDF_REVOCATION_REPLY_MAX_BYTES = 4_194_304;
/** (default) A certificate sent to the revocation relay (signing.md "The revocation relay"): real ones are one or two
 *  kilobytes. Safe range: 4,096 to 65,536. */
export const PDF_REVOCATION_CERTIFICATE_MAX_BYTES = 16_384;
/** (default) The revocation relay's body: two certificates in base64 and their names. Safe range: 12,288 to
 *  196,608, at least three times `PDF_REVOCATION_CERTIFICATE_MAX_BYTES`. */
export const PDF_REVOCATION_REQUEST_MAX_BYTES = 49_152;
/** (default) Redirects a revocation service may give, each to its own host. Safe range: 0 to 5. */
export const PDF_REVOCATION_MAX_REDIRECTS = 2;
/** (default) Revisions after the bake in a Participant's signed file (signing.md "The signed file is checked by the
 *  room"): a signature or a time stamp, then its verification information. Safe range: 2 to 4. */
export const PDF_SIGNATURE_ADDITION_MAX_REVISIONS = 2;

/** (default) An object's narrowest side after a resize, in points (objects.md "Limits"). Safe range: 1 to 12. */
export const PDF_OBJECT_MIN_SIZE_PT = 4;
/** (default) The most an object is sized up, each way, as a share of its own (objects.md "Limits"). Safe range: 10 to
 *  1,000. */
export const PDF_OBJECT_SCALE_MAX = 100;
/** (default) How far an object may be moved, each way, in points: a page's largest side (objects.md "Limits"). */
export const PDF_OBJECT_MOVE_MAX_PT = 14_400;
/** (default) A page's pictures and shapes offered to Editing: past it, only the first that many (objects.md
 *  "Limits"). Safe range: 1,000 to 20,000. */
export const PDF_PAGE_MAX_OBJECTS_SHOWN = 5_000;
/** (default) How far a paste on the page it was copied from lands from its source, right and down, in points
 *  (objects.md "Arranging": Where a paste lands). Safe range: 4 to 36. */
export const PDF_PASTE_OFFSET_PT = 10;
/** (default) A copy's text on the clipboard, in characters (objects.md "Limits"): a picture at PDF_PICTURE_MAX_BYTES
 *  as base64 with room to spare; past it the copy stays in its window. Safe range: 4 MiB to 64 MiB. */
export const PDF_CLIPBOARD_MAX_CHARS = 16_777_216;
/** (default) The rank the marks LiveDoc draws stand from (marks.md "Changing a mark": Arrange): above every mark a
 *  page can list, so the file's own stand beneath them as the file draws them. Safe range: PDF_PAGE_MAX_MARKS up. */
export const PDF_MARK_MADE_RANK = 1_000_000;
/** (default) One picture added to a page, as kept (objects.md "Limits"): the gallery's own cap. Safe range: 2 MiB to
 *  25 MiB. */
export const PDF_PICTURE_MAX_BYTES = 10_485_760;
/** (default) A picture drawn into a PNG, on its longer side, in pixels (objects.md "Limits"): 64 MB of pixels. Safe
 *  range: 2,048 to 8,192. */
export const PDF_PICTURE_MAX_SIDE_PX = 4_096;
/** (default) The margin an added picture is held within, each side of its page, in points (objects.md "Limits"):
 *  half an inch. Safe range: 0 to 72. */
export const PDF_PICTURE_PAGE_MARGIN_PT = 36;

/** (default) An added shape's corners (objects.md "Limits"): an ellipse drawn as the marks draw it fits. */
export const PDF_SHAPE_MAX_POINTS = 1_000;
/** (default) A copied path's points (objects.md "Limits"): a detailed drawing's; under 100 KB in the live changes. Safe
 *  range: 1,000 to 20,000. */
export const PDF_SHAPE_PATH_MAX_POINTS = 5_000;
/** (default) Lengths in a copied path's dash. Safe range: 8 to 64. */
export const PDF_SHAPE_PATH_MAX_DASHES = 16;
/** (default) A copied path's widest line, in points: past any page's. Safe range: 100 to 14,400. */
export const PDF_SHAPE_PATH_WIDTH_MAX_PT = 1_000;
/** (default) A link drawn with a press alone, across, in points: two inches (objects.md "Limits"). Safe range: 36 to
 *  288. */
export const PDF_LINK_NEW_WIDTH_PT = 144;
/** (default) A link drawn with a press alone, up, in points: a line of 12-point text and its leading (objects.md
 *  "Limits"). Safe range: 12 to 72. */
export const PDF_LINK_NEW_HEIGHT_PT = 18;
/** (default) A visible link's Thin, Medium and Thick, in points (objects.md "Limits"): Acrobat's own. Fixed: the file
 *  names the width and other readers draw it. */
export const PDF_LINK_LINE_WIDTHS_PT = { thin: 1, medium: 2, thick: 3 } as const;
/** (default) A dashed link's dash and gap, in points (objects.md "Limits"): Acrobat's own. Safe range: 1 to 6. */
export const PDF_LINK_DASH_PT = 3;
/** (default) A named place's name, in characters (objects.md "Limits"): a PDF name's implementation limit (ISO 32000,
 *  Annex C). Safe range: 32 to 127. */
export const PDF_PLACE_NAME_MAX = 127;
/** (default) The named places read and listed (objects.md "Limits"); past it the first that many, and the Places tab
 *  says so. Safe range: 1,000 to 20,000. */
export const PDF_PLACES_MAX = 10_000;
/** (default) The addresses Create links from addresses lists (objects.md "Limits"); past it the first that many, and
 *  the dialog says so. Safe range: 100 to 5,000. */
export const PDF_ADDRESS_LINKS_MAX = 1_000;
/** (default) Deleting more pages than this asks first (organising-pages.md "Limits"); a smaller delete is undone as
 *  easily. Safe range: 1 to 100. */
export const PDF_DELETE_CONFIRM_PAGES = 10;
/** (default) The PDF documents one Split or one Extract makes (organising-pages.md "Limits"); past it the extract is
 *  refused whole, each document being a bake's worth of work. Safe range: 50 to 1,000. */
export const PDF_SPLIT_MAX_PARTS = 500;
/** (default) The files one Combine files takes (organising-pages.md "Combining files", "Limits"); past it a file does
 *  not join. Safe range: 20 to 500. */
export const PDF_COMBINE_MAX_FILES = 100;
/** (default) The bytes of one Combine's files together, before their pages are chosen: each is held in memory while
 *  the list is open and read again as it is combined. Safe range: 100,000,000 to 1,000,000,000. */
export const PDF_COMBINE_MAX_BYTES = 500_000_000;
/** (default) Copied text one Insert ▸ From the clipboard takes (organising-pages.md "Inserting", "Limits"): about 50
 *  pages of A4 at 12 points, laid out a box's PDF_TEXT_BOX_MAX_CHARS at a time; past it refused whole. Safe range:
 *  PDF_TEXT_BOX_MAX_CHARS to 1,000,000, under PDF_LIVE_CHANGES_MAX_BYTES. */
export const PDF_CLIPBOARD_TEXT_MAX_CHARS = 200_000;
/** (default) A page of copied text's margin on every side, in points: an inch (organising-pages.md "Inserting"); an
 *  eighth of the page's shorter side where that is less. Safe range: 18 to 108. */
export const PDF_CLIPBOARD_TEXT_MARGIN_PT = 72;

/**
 * The most characters a page label range set here takes as its prefix (organising-pages.md "Page labels"); a file's
 * own ranges are read to PDF_NAME_MAX_CHARS. `(default)`; safe range 16 to PDF_NAME_MAX_CHARS.
 */
export const PDF_PAGE_LABEL_MAX_PREFIX_CHARS = 64;

/**
 * The largest number a page label range set here starts from (organising-pages.md "Page labels"): five digits, well
 * past any book's pages. `(default)`; safe range 9,999 to 999,999, below the reader's roman numerals' wrap of a million.
 */
export const PDF_PAGE_LABEL_MAX_START = 99_999;

/** (default) The most characters one header or footer box holds (document-tools.md "A set"). Safe range: 100 to 2,000. */
export const PDF_HEADER_MAX_CHARS = 500;
/** (default) The header and footer sets one document holds (document-tools.md "A set"); past it Add is refused, each
 *  set being drawn into every page it stands on. Safe range: 5 to 50. */
export const PDF_HEADER_SETS_MAX = 20;
/** (default) Header and footer presets one owner keeps (document-tools.md "Presets"). 10 to 500. */
export const PDF_HEADER_PRESETS_MAX = 50;
/** (default) A header and footer preset's name, in characters (document-tools.md "Presets"). 20 to 200. */
export const PDF_HEADER_PRESET_NAME_MAX_CHARS = 80;
/** (default) A set's smallest size, in points (document-tools.md "A set"). Safe range: 1 to 6. */
export const PDF_HEADER_MIN_SIZE_PT = 4;
/** (default) A set's largest size, in points. Safe range: 36 to PDF_TEXT_RUN_SIZE_MAX_PT. */
export const PDF_HEADER_MAX_SIZE_PT = 72;
/** (default) A new set's size, in points: Acrobat's own. Safe range: PDF_HEADER_MIN_SIZE_PT to 14. */
export const PDF_HEADER_DEFAULT_SIZE_PT = 8;
/** (default) A set's largest margin, in points: 5 inches. Safe range: 72 to 720. */
export const PDF_HEADER_MAX_MARGIN_PT = 360;
/** (default) A new set's top margin, in points: half an inch, Acrobat's own. Safe range: 0 to PDF_HEADER_MAX_MARGIN_PT. */
export const PDF_HEADER_DEFAULT_TOP_PT = 36;
/** (default) A new set's bottom margin, in points: half an inch, Acrobat's own. Safe range: as the top's. */
export const PDF_HEADER_DEFAULT_BOTTOM_PT = 36;
/** (default) A new set's left and right margins, in points: an inch, Acrobat's own. Safe range: as the top's. */
export const PDF_HEADER_DEFAULT_SIDE_PT = 72;
/** (default) Between a header or footer and the page shrunk to make room for it, in points (document-tools.md
 *  "Shrinking the page to make room"). Safe range: 0 to 36. */
export const PDF_HEADER_ROOM_GAP_PT = 6;
/** (default) The least of a page's height a header and footer may leave it, as a share (document-tools.md "Shrinking the
 *  page to make room"). Safe range: 0.1 to 0.9. */
export const PDF_HEADER_ROOM_MIN_SHARE = 0.25;
/** (default) Artifact sections another program marked, read from one page's content (document-tools.md "Another
 *  program's headers and footers"); more are not matched. Safe range: 100 to 100,000. */
export const PDF_ARTIFACT_SECTIONS_MAX = 10_000;
/** (default) Dictionaries and arrays one inside another in a section's properties. Safe range: 8 to 256. */
export const PDF_ARTIFACT_PROPERTIES_MAX_DEPTH = 32;

/** (default) The most characters one watermark's words hold (document-tools.md "A watermark"). Safe range: 50 to 2,000. */
export const PDF_WATERMARK_MAX_CHARS = 500;
/** (default) The watermarks one document holds; past it Add is refused. Safe range: 5 to 50. */
export const PDF_WATERMARKS_MAX = 20;
/** (default) A watermark's smallest size, in points. Safe range: 1 to 12. */
export const PDF_WATERMARK_MIN_SIZE_PT = 4;
/** (default) A watermark's largest size, in points: a text box's largest. Safe range: 72 to PDF_TEXT_SIZE_MAX_PT. */
export const PDF_WATERMARK_MAX_SIZE_PT = 144;
/** (default) A new watermark's size, in points. Safe range: 24 to PDF_WATERMARK_MAX_SIZE_PT. */
export const PDF_WATERMARK_DEFAULT_SIZE_PT = 72;
/** (default) A new watermark's opacity, in percent: Acrobat's own. Safe range: 10 to 100. */
export const PDF_WATERMARK_DEFAULT_OPACITY = 50;
/** (default) A watermark's offset from the page's middle either way, in points: 20 inches. Safe range: 720 to 14,400. */
export const PDF_WATERMARK_MAX_OFFSET_PT = 1440;
/** (default) A picture or page watermark's smallest scale, in percent (document-tools.md "A watermark"). Safe range: 1 to 10. */
export const PDF_WATERMARK_MIN_SCALE = 1;
/** (default) A picture or page watermark's largest scale, in percent. Safe range: 200 to 2,000. */
export const PDF_WATERMARK_MAX_SCALE = 1000;
/** (default) A new picture or page watermark's scale, in percent of the page. Safe range: 10 to 100. */
export const PDF_WATERMARK_DEFAULT_SCALE = 50;
/** (default) The characters of the file's name a picture or page watermark keeps. Safe range: 64 to 1,024. */
export const PDF_WATERMARK_MAX_NAME_CHARS = 255;
/** (default) A text watermark's largest size fitted to the page, in points: 10 inches. Safe range: 144 to 1,440. */
export const PDF_WATERMARK_MAX_FITTED_SIZE_PT = 720;
/** (default) A new background's colour: a light grey that shows on white paper (document-tools.md "A background"). */
export const PDF_BACKGROUND_DEFAULT_COLOUR = '#f2f2f2';

/** (default) Balanced's picture resolution, as the preset names it (document-tools.md "Balanced, in the file"). 72 to 300. */
export const PDF_REDUCE_BALANCED_DPI = 150;
/** (default) How far above the resolution a picture is downsampled: Acrobat's presets' own. 1 to 2. */
export const PDF_REDUCE_DOWNSAMPLE_RATIO = 1.5;
/** (default) JPEG quality, of 100, for high quality. 70 to 95. */
export const PDF_REDUCE_JPEG_HIGH = 85;
/** (default) Smallest's picture resolution, as the preset names it (document-tools.md "Smallest, in the file"). 72 to 150. */
export const PDF_REDUCE_SMALLEST_DPI = 96;
/** (default) JPEG quality, of 100, for medium quality. 40 to 75. */
export const PDF_REDUCE_JPEG_MEDIUM = 60;
/** (default) JPEG quality, of 100, for low quality. 20 to 50. */
export const PDF_REDUCE_JPEG_LOW = 40;
/** (default) Advanced's black and white resolution until changed: Acrobat's own. 150 to 600. */
export const PDF_REDUCE_MONO_DPI = 300;
/** (default) The least resolution Advanced takes: a page's own. */
export const PDF_REDUCE_MIN_DPI = 72;
/** (default) The most resolution Advanced takes. */
export const PDF_REDUCE_MAX_DPI = 600;

/** (default) Pages a side in one compare; those after are not compared (document-tools.md "Comparing"). 100 to 5,000. */
export const PDF_COMPARE_MAX_PAGES = 2_000;
/** (default) How alike two pages are, at least, to be matched (document-tools.md "Matching pages"). 0.2 to 0.8. */
export const PDF_COMPARE_PAGE_MATCH = 0.4;
/** (default) Hashes a page's words are estimated from: within 0.07 of exact, mostly. 16 to 256. */
export const PDF_COMPARE_SIGNATURE_HASHES = 64;
/**
 * (default) Words inserted and deleted in a pair before it is changed throughout (document-tools.md "Word
 * differences"); the comparison holds about its square in numbers. 500 to 5,000.
 */
export const PDF_COMPARE_MAX_EDITS = 2_000;
/** (default) Characters of a difference's words quoted in the list (document-tools.md "The compare view"). 20 to 80. */
export const PDF_COMPARE_QUOTE_MAX_CHARS = 40;
/** (default) How far a mark's box may move and be the same mark, in points (document-tools.md "Pictures and marks"). */
export const PDF_COMPARE_MARK_TOLERANCE_PT = 2;
/** (default) The band at a page's top and bottom where headers and footers are, in points: 3/4 inch. 18 to 108. */
export const PDF_COMPARE_MARGIN_PT = 54;
/** (default) How finely the report's pages are drawn, in dots an inch (document-tools.md "The report"). 96 to 300. */
export const PDF_COMPARE_REPORT_DPI = 150;
/** (default) Sheets of tinted pages in one report (document-tools.md "The report"): about 50 MB at most. 50 to 500. */
export const PDF_COMPARE_REPORT_MAX_SHEETS = 200;
/** A revision 6 password's most bytes in UTF-8, the standard's own limit (redaction-and-protection.md "Limits"). */
export const PDF_PASSWORD_MAX_BYTES = 127;
/** (default) Pages a row of Remove hidden information names, then "and n more" (redaction-and-protection.md). 1 to 50. */
export const PDF_HIDDEN_PAGES_LISTED = 10;
/** (default) A page drawn without a text or a picture may differ by this much of 255 in each channel, 0.02 of it, and the
 *  text or picture still not be seen (redaction-and-protection.md "What each row reads and removes"). 0 to 15. */
export const PDF_HIDDEN_CHANNEL_SLACK = 5;
/** (default) Text less high than this, in points, is of next to no size (redaction-and-protection.md "What each row reads
 *  and removes"). 0.1 to 1. */
export const PDF_HIDDEN_TEXT_POINTS = 0.5;
/** The most pixels a page is drawn in to tell what of it shows, at a pixel a point below it. 1 to 16 million. */
export const PDF_HIDDEN_DRAWN_MAX_PIXELS = 4_000_000;
/** The short side, in pixels, a text or picture is drawn again at before it is said not to show. 8 to 64. */
export const PDF_HIDDEN_CLOSE_PIXELS = 24;
/** The most pixels one text or picture is drawn again in. */
export const PDF_HIDDEN_CLOSE_MAX_PIXELS = 1_000_000;
/** How often a page is drawn, each time without texts or pictures that do not overlap; the rest are looked at alone. */
export const PDF_HIDDEN_DRAWN_GROUPS = 8;
/** How many texts and pictures that seem not to show are each looked at alone; more are first looked at together, nearer. */
export const PDF_HIDDEN_ALONE_FEW = 6;
/** How near that is, in pixels a point, and the most pixels it draws a page in. */
export const PDF_HIDDEN_NEAR_SCALE = 3;
export const PDF_HIDDEN_NEAR_MAX_PIXELS = 9_000_000;
/** The most texts and pictures of a page looked at alone; a page with more is not read to the end. */
export const PDF_HIDDEN_ALONE_MAX = 2_000;
/** The most objects a page is read for, those of its forms wherever they are drawn; past it, it is not read to the end. */
export const PDF_HIDDEN_OBJECTS_MAX = 200_000;
/** (default) A picture's own pixels kept past what shows of it, for its smoothing (redaction-and-protection.md "Cutting a
 *  picture to what shows"). 0 to 4. */
export const PDF_PICTURE_CUT_MARGIN_PX = 1;
/** (default) JPEG quality, of 100, a photograph cut is written once more at. 85 to 98. */
export const PDF_PICTURE_CUT_JPEG_QUALITY = 95;
/** (default) The most pixels a picture is decoded to be cut: 2^26, 256 MB as RGBA. 2^24 to 2^27. */
export const PDF_PICTURE_CUT_MAX_PIXELS = 67_108_864;
/** (default) Drawings of forms, patterns, masks and glyphs read for the redactions of one file (redaction-and-protection.md
 *  "What applying does to the content"); more is refused. 1,000 to 100,000. */
export const PDF_REDACTION_DRAWINGS_MAX = 20_000;
/** (default) A pattern's repeats under redactions its cell is cut by; with more, the whole cell goes. 9 to 400. */
export const PDF_REDACTION_TILES_MAX = 64;
/** (default) How far a line's own width may reach under a redaction it runs beside, in points, before its run is cut: a
 *  table's rule at the edge of a mark stays. 0 to 2. */
export const PDF_REDACTION_STROKE_SLACK_PT = 1;
/** (default) How far within a redaction the check after applying looks, in points: what a file's numbers round by. 0.01 to 0.5. */
export const PDF_REDACTION_CHECK_SLACK_PT = 0.05;
/** (default) A redaction's overlay words, in characters (redaction-and-protection.md "A redaction mark"). 20 to 1000. */
export const PDF_OVERLAY_TEXT_MAX_CHARS = 200;
/**
 * (default) The shortest text under a redaction taken out of bookmarks and alternative text too, in characters
 * (redaction-and-protection.md "What applying does to the content"): shorter, a letter or a digit, would empty every
 * title. 2 to 10.
 */
export const PDF_REDACTION_PHRASE_MIN_CHARS = 3;
/** (default) The shortest text under a redaction, by its letters and digits, that is taken out of the middle of a word of
 *  a name written another way (redaction-and-protection.md "Names that repeat the words"): shorter, "Ann" would leave
 *  "ual report". 4 to 12. */
export const PDF_REDACTION_NAME_INSIDE_MIN_CHARS = 6;
/** (default) The most lines of a redaction each also compared alone with the names of a file: a heading and what stands
 *  under it. 1 to 10. */
export const PDF_REDACTION_PHRASE_LINES = 3;
/** (default) How far above a redaction a bookmark's place still is at what it covers, in points: a line of a heading.
 *  0 to 72. */
export const PDF_REDACTION_PLACE_ABOVE_PT = 24;
/** (default) A redaction mark's outline, in points (redaction-and-protection.md "A redaction mark"). 0.5 to 4. */
export const PDF_REDACTION_OUTLINE_PT = 1.5;
/** (default) A redaction's overlay words until a size is chosen, in points (redaction-and-protection.md). 6 to 24. */
export const PDF_REDACTION_OVERLAY_SIZE_PT = 10;
/**
 * (default) Results Find text to redact lists (redaction-and-protection.md "Finding text to redact"); more asks to
 * narrow the search. Safe from 500 to 20,000, PDF_MAX_MARKS: each listed result may become a mark.
 */
export const PDF_REDACTION_FIND_MAX = 5_000;
/** (default) Codes in one redaction code set (redaction-and-protection.md "Redaction codes"). 50 to 2,000. */
export const PDF_REDACTION_CODES_MAX = 500;
/** (default) Redaction code sets one owner keeps (redaction-and-protection.md "Redaction codes"). 10 to 1,000. */
export const PDF_REDACTION_CODE_SETS_MAX = 100;
/** (default) A redaction code set's name, in characters (redaction-and-protection.md "Redaction codes"). 20 to 200. */
export const PDF_REDACTION_CODE_SET_NAME_MAX_CHARS = 80;
/**
 * (default) A redaction code's words, in characters (redaction-and-protection.md "Redaction codes"); within
 * PDF_OVERLAY_TEXT_MAX_CHARS, as one code alone is a mark's overlay words. 10 to 200.
 */
export const PDF_REDACTION_CODE_MAX_CHARS = 60;
/** (default) A redaction code's meaning, in characters (redaction-and-protection.md "Redaction codes"). 100 to 2,000. */
export const PDF_REDACTION_CODE_MEANING_MAX_CHARS = 500;
/** (default) A picture covering this share of its page, with no visible text, makes a scanned page (scans.md
 *  "Knowing a scanned page"). Safe range: 0.7 to 0.95. */
export const PDF_SCAN_PICTURE_SHARE = 0.85;
/** Under it fewer than 9 words in 10 are recognised (scans.md "Limits": 69.6% at 100 dpi, 92.3% at 150). */
export const PDF_OCR_MIN_DPI = 150;
/** (default) A page is drawn for recognition at no more than this: above it time grows and accuracy does not. */
export const PDF_OCR_MAX_DPI = 300;
/** (default) Recognition's workers at most; half the device's cores, at least 1 (scans.md "Limits"). 1 to 4. */
export const PDF_OCR_WORKERS = 2;
/** (default) Below this confidence a recognised word is offered for review (scans.md "Limits"). 0.4 to 0.8. */
export const PDF_OCR_LOW_CONFIDENCE = 0.6;
/** (default) Languages in one run of recognition; each is about 3 MB and slows a page (scans.md "Limits"). 1 to 5. */
export const PDF_OCR_MAX_LANGUAGES = 3;
/** (default) Words kept of one recognised page; a dense page holds about 1,000 (scans.md "Limits"). 2,000 to 10,000. */
export const PDF_OCR_MAX_WORDS = 5_000;
/** (default) A recognised word's characters; longer is cut (scans.md "Limits"). 32 to 256. */
export const PDF_OCR_WORD_MAX_CHARS = 64;
/** (default) Pages judged as scans in one ask of the engine, so the pages are drawn between asks. 10 to 100. */
export const PDF_SCAN_PAGES_ASKED = 25;

// docs/specs/035-pdf-documents/version-history.md "Limits": a text document's rules for versions.
/** (default) An automatic version after this long since a window's first change. Safe range: 5 to 240 minutes. */
export const PDF_VERSION_EVERY_MS = 30 * 60 * 1000;
/** (default) An automatic version after this many stored changes. Safe range: 100 to 10,000. */
export const PDF_VERSION_EVERY_UPDATES = 1000;
/** (default) Automatic versions younger than this are all kept; older ones keep the newest of each day. */
export const PDF_VERSION_KEEP_ALL_DAYS = 30;
/** (default) At most this many automatic versions a PDF tab. */
export const PDF_AUTO_VERSIONS_MAX = 1000;
/** (default) A PDF tab's versions' bytes together, past which the oldest automatic ones go. */
export const PDF_VERSIONS_MAX_BYTES = 8 * 1024 * 1024;
/** At most this many named versions a PDF tab, as Google's and a text document's. */
export const PDF_NAMED_VERSIONS_MAX = 40;
/** A version's name at most, as a text document's. */
export const PDF_VERSION_NAME_MAX_CHARS = 100;

// Agents (agents.md "Limits").
/**
 * (default) The pages of a stored file one outbox drain reads for search where the engine runs in the room itself: a
 * room answers one thing at a time, and a page took about 19 ms to read on the developer workstation, so a slice holds
 * its room about a second (live-editing-and-storage.md "What the servers make"). Safe range 10 to 200.
 */
export const PDF_SEARCH_READ_PAGES_A_DRAIN = 50;
/**
 * (default) The same where the PDF reader has a Worker of its own: the room only waits, and a file is counted and opened
 * anew for each slice. Safe range 50 to 1,000.
 */
export const PDF_SEARCH_READ_PAGES_BY_WORKER = 250;
/**
 * (default) The largest stored file the api reads whole for an agent's view: the file, the engine and its work within
 * a Worker's 128 MB (docs/research/pdf-documents/servers.md). Safe range 8 to 48 MiB.
 */
export const PDF_SERVER_READ_MAX_BYTES = 32 * 1024 * 1024;
/** The most pages a server reads for an agent: a page takes half a millisecond of a processor however little it holds,
 *  and a small file can hold a great many. Safe range 1,000 to 20,000. */
export const PDF_SERVER_READ_MAX_PAGES = 5_000;
/**
 * (default) What a file may ask of a server, counted before the engine has it (performance.md "What a file asks for").
 * The most the corpus and a book of 1,000 pages ask: 2,070 objects, 1,000 pages, 4.8 MiB unpacked, 0.9 MiB of content on
 * a page and 4.8 MiB in all, and 419 million units to draw a page.
 */
export const PDF_SERVER_ASKS: PdfAskCeilings = {
  objects: 250_000,
  pages: 10_000,
  unpacked: 128 * 1024 * 1024,
  'page-content': 4 * 1024 * 1024,
  'file-content': 20 * 1024 * 1024,
  drawing: 2_000_000_000,
};
/**
 * (default) The memory the engine may hold in a Worker, past which it fails and the Worker stands: the corpus asks 79 MB
 * at most, and a Worker has 128. Safe range 80 to 100 MiB.
 */
export const PDF_SERVER_ENGINE_MAX_BYTES = 96 * 1024 * 1024;
/**
 * (default) The largest file of which the engine writes a copy to be counted: it holds the file and the copy at once.
 * Safe range 4 to 16 MiB.
 */
export const PDF_SERVER_COPY_MAX_BYTES = 12 * 1024 * 1024;
/**
 * The engine that reads files on a server, and the count before it: a file that stopped one version is tried by the next
 * (performance.md "A try leaves a mark"). Raise the number behind the engine's own when either changes how it reads.
 */
export const PDF_SERVER_ENGINE_VERSION = '2.15.1-1';
/**
 * (default) The largest bake of another PDF document a changeset's pages insert-from carries between two rooms: one
 * room RPC carries at most 32 MiB serialised (developers.cloudflare.com/workers/runtime-apis/rpc). Safe range 1 to 31 MiB.
 */
export const PDF_INSERT_FROM_MAX_BYTES = 30 * 1024 * 1024;
/** (default) A page's picture for an agent at most, its longer side in pixels. Safe range 500 to 4,000. */
export const PDF_PREVIEW_MAX_PX = 2000;
/** (default) The width a page's picture for an agent is drawn at where none is asked, in pixels. */
export const PDF_PREVIEW_WIDTH_PX = 1000;
/**
 * A PDF an agent sends through the MCP, once its base64 is decoded: the tool call carries it whole, so a larger file
 * goes through `livedoc pdf import`. Safe range 1 to 48 MiB (the base64 under the Worker's 100 MB body).
 */
export const PDF_MCP_IMPORT_MAX_BYTES = 10 * 1024 * 1024;
