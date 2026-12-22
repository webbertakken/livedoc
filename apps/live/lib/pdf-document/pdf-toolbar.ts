// A PDF document's toolbar (docs/specs/035-pdf-documents/reading-surface.md "The toolbar"), as the office shell's data
// (office-shell.md "Toolbar"): the first groups are every mode's, the rest the mode's own. The spec's table is its
// source, held to it by pdf-menus-spec.test.ts. A control that runs a menu item shares its id; one that will open a
// list of its own has an id of its own. A control whose phase has not landed is `comingSoon`, drawn dimmed.
import type { IconPrim } from '@livedoc/icons';
import {
  lucideBaseline,
  lucideBold,
  lucideBookOpen,
  lucideCheck,
  lucideHand,
  lucideHighlighter,
  lucideImage,
  lucideItalic,
  lucideLayoutGrid,
  lucideLink,
  lucideMessageSquarePlus,
  lucideMinus,
  lucideMoon,
  lucideMousePointer2,
  lucidePaintBucket,
  lucidePalette,
  lucidePencilLine,
  lucidePrinter,
  lucideRedo2,
  lucideRotateCwSquare,
  lucideSearch,
  lucideShapes,
  lucideSignature,
  lucideSquareCheck,
  lucideSquareDashedMousePointer,
  lucideStamp,
  lucideTextAlignStart,
  lucideTextCursorInput,
  lucideType,
  lucideUnderline,
  lucideUndo2,
} from '@livedoc/icons/lucide';
import type { AccessLevel } from '@livedoc/api-schema';
import type { OfficeControl, OfficeToolbar, OfficeToolbarGroup } from '@/lib/office/office-toolbar';
import {
  DARK_PAGES,
  EDIT_OBJECTS,
  EDIT_TEXT,
  FIND,
  INSERT_COMMENT,
  INSERT_LINK,
  INSERT_PICTURE,
  INSERT_TEXT_BOX,
  ORGANISE_PAGES,
  PRINT,
  REDO,
  ROTATE_VIEW_CLOCKWISE,
  TEXT_BOLD,
  TEXT_ITALIC,
  TEXT_UNDERLINE,
  TOOL_HAND,
  TOOL_SELECT,
  UNDO,
} from './pdf-menus';
import type { PdfMode } from './pdf-modes';

type Icon = readonly IconPrim[];
type Options = Partial<Pick<OfficeControl, 'status' | 'shortcut'>>;

/** A press. */
const button = (
  id: string,
  label: string,
  level: AccessLevel,
  icon: Icon,
  options: Options = {},
): OfficeControl => ({
  id,
  label,
  level,
  status: 'comingSoon',
  look: { kind: 'icon', icon },
  ...options,
});

/** A tool in hand, or a state that is on or off: pressed while it is. */
const toggle = (
  id: string,
  label: string,
  level: AccessLevel,
  icon: Icon,
  options: Options = {},
): OfficeControl => ({
  id,
  label,
  level,
  status: 'comingSoon',
  look: { kind: 'icon', icon, toggle: true },
  ...options,
});

/** A glyph that opens a list of its own. */
const list = (id: string, label: string, level: AccessLevel, icon: Icon): OfficeControl => ({
  id,
  label,
  level,
  status: 'comingSoon',
  look: { kind: 'icon', icon, menu: true },
});

const group = (id: string, label: string, controls: OfficeControl[]): OfficeToolbarGroup => ({
  id,
  label,
  controls,
});

const BUILT = { status: 'built' } as const;

/** The Viewing toolbar's Page display: a list of View > Page display's items. */
export const PAGE_DISPLAY_CONTROL = 'page-display-control';

// "Every mode".
const EVERY_MODE: OfficeToolbar = [
  group('history', 'History', [
    button(UNDO, 'Undo', 'participate', lucideUndo2, { ...BUILT, shortcut: 'undo' }),
    button(REDO, 'Redo', 'participate', lucideRedo2, { ...BUILT, shortcut: 'redo' }),
  ]),
  group('file', 'File', [
    button(PRINT, 'Print', 'view', lucidePrinter, { ...BUILT, shortcut: PRINT }),
    button(FIND, 'Find', 'view', lucideSearch, { ...BUILT, shortcut: FIND }),
  ]),
  group('pointer', 'Pointer', [
    toggle(TOOL_SELECT, 'Select', 'view', lucideMousePointer2, BUILT),
    toggle(TOOL_HAND, 'Hand', 'view', lucideHand, BUILT),
  ]),
];

/** Highlight, holding Underline and Strikethrough behind its chevron: the last of them taken in hand ("The toolbar"). */
export const TEXT_MARK_TOOLS = 'text-mark-tools';
/** Shape, holding Line, Arrow, Rectangle, Ellipse, Polygon, Cloud and Connected lines behind its chevron: the last of
 *  them taken in hand. */
export const SHAPE_TOOLS = 'shape-tools';
/** Text, holding Text and Callout behind its chevron: the last of them taken in hand. */
export const TYPED_TOOLS = 'typed-tools';
/** Drawing, holding Drawing and Erase behind its chevron: the last of them taken in hand. */
export const DRAWING_TOOLS = 'drawing-tools';
/** Stamp, holding the stamps behind its chevron, by category: the last of them taken in hand. */
export const STAMP_TOOLS = 'stamp-tools';
/** Sign, holding the kept signatures and initials behind its chevron, then Add signature… and Add initials…: the last
 *  taken in hand (signing.md "Drawn signatures": The Sign control). */
export const SIGN_TOOLS = 'sign-control';
/** The toolbar's Fill mark: the fill marks' tool last taken, the rest behind its chevron (fields.md "Placing a fill mark"). */
export const FILL_TOOLS = 'fill-tools';
/** Field, holding the nine field tools behind its chevron: the last of them taken (building-fields.md "The field tools"). */
export const FIELD_TOOLS = 'field-tools';
/** The tool in hand's colour ("The toolbar"): the one colour picker's swatch button, while a mark tool is in hand. */
export const TOOL_COLOUR = 'colour-control';
/** The selected Rectangles' and Ellipses' fill (marks.md "Changing a mark"): the one colour picker, led by None. */
export const FILL_COLOUR = 'fill-colour-control';
/** The tool in hand's or the selected marks' line width ("The toolbar"): Format > Line width's steps. */
export const LINE_WIDTH = 'line-width-control';
/** The selected Texts' and Callouts' font (marks.md "Changing a mark"): the shell's font menu, a fixed list. */
export const MARK_FONT = 'mark-font-control';
/** The selected Texts' and Callouts' size (marks.md "Changing a mark"): the shell's size field, while one is selected. */
export const MARK_FONT_SIZE = 'mark-font-size-control';
/** The Editing toolbar's controls for the caret's box (editing-text.md "Formatting"). */
export const TEXT_SIZE_CONTROL = 'font-size-control';
/** The caret's box's font (editing-text.md "Formatting"): the shell's font menu, a fixed list. */
export const TEXT_FONT_CONTROL = 'font-control';
export const TEXT_COLOUR_CONTROL = 'text-colour-control';
export const TEXT_ALIGN_CONTROL = 'alignment-control';

// The mode's own, each control at the level its mode is drawn for.
const OWN: Readonly<Record<PdfMode, OfficeToolbar>> = {
  viewing: [
    group('view', 'View', [
      { ...list(PAGE_DISPLAY_CONTROL, 'Page display', 'view', lucideBookOpen), ...BUILT },
      button(ROTATE_VIEW_CLOCKWISE, 'Rotate view', 'view', lucideRotateCwSquare, {
        ...BUILT,
        shortcut: ROTATE_VIEW_CLOCKWISE,
      }),
      toggle(DARK_PAGES, 'Dark pages', 'view', lucideMoon, { ...BUILT, shortcut: DARK_PAGES }),
    ]),
  ],
  reviewing: [
    group('comment', 'Comment', [
      button(INSERT_COMMENT, 'Comment', 'participate', lucideMessageSquarePlus, {
        ...BUILT,
        shortcut: INSERT_COMMENT,
      }),
    ]),
    group('marks', 'Marks', [
      {
        ...toggle(TEXT_MARK_TOOLS, 'Highlight', 'participate', lucideHighlighter, BUILT),
        look: { kind: 'icon', icon: lucideHighlighter, toggle: true, split: true },
      },
      {
        ...toggle(TYPED_TOOLS, 'Text', 'participate', lucideType, BUILT),
        look: { kind: 'icon', icon: lucideType, toggle: true, split: true },
      },
      {
        ...toggle(DRAWING_TOOLS, 'Drawing', 'participate', lucidePencilLine, BUILT),
        look: { kind: 'icon', icon: lucidePencilLine, toggle: true, split: true },
      },
      {
        ...toggle(SHAPE_TOOLS, 'Shape', 'participate', lucideShapes, BUILT),
        look: { kind: 'icon', icon: lucideShapes, toggle: true, split: true },
      },
      {
        ...toggle(STAMP_TOOLS, 'Stamp', 'participate', lucideStamp, BUILT),
        look: { kind: 'icon', icon: lucideStamp, toggle: true, split: true },
      },
      {
        ...toggle(FILL_TOOLS, 'Fill mark', 'participate', lucideCheck, BUILT),
        look: { kind: 'icon', icon: lucideCheck, toggle: true, split: true },
      },
      {
        ...toggle(SIGN_TOOLS, 'Sign', 'participate', lucideSignature, BUILT),
        look: { kind: 'icon', icon: lucideSignature, toggle: true, split: true },
      },
    ]),
    group('tool-in-hand', 'Tool in hand', [
      {
        id: TOOL_COLOUR,
        label: 'Colour',
        level: 'participate',
        status: 'built',
        look: { kind: 'colour', icon: lucidePalette },
      },
      {
        id: FILL_COLOUR,
        label: 'Fill',
        level: 'participate',
        status: 'built',
        look: { kind: 'colour', icon: lucidePaintBucket },
      },
      { ...list(LINE_WIDTH, 'Line width', 'participate', lucideMinus), status: 'built' },
      {
        id: MARK_FONT,
        label: 'Font',
        level: 'participate',
        status: 'built',
        look: { kind: 'font' },
      },
      {
        id: MARK_FONT_SIZE,
        label: 'Font size',
        level: 'participate',
        status: 'built',
        look: { kind: 'fontSize' },
      },
    ]),
  ],
  editing: [
    group('content', 'Content', [
      toggle(EDIT_TEXT, 'Edit text', 'edit', lucideTextCursorInput, BUILT),
      toggle(INSERT_TEXT_BOX, 'Text box', 'edit', lucideType, BUILT),
      button(INSERT_PICTURE, 'Picture', 'edit', lucideImage, BUILT),
      toggle(INSERT_LINK, 'Link', 'edit', lucideLink, BUILT),
      {
        ...toggle(FIELD_TOOLS, 'Field', 'edit', lucideSquareCheck, BUILT),
        look: { kind: 'icon', icon: lucideSquareCheck, toggle: true, split: true },
      },
      toggle(EDIT_OBJECTS, 'Object tool', 'edit', lucideSquareDashedMousePointer, BUILT),
      toggle(ORGANISE_PAGES, 'Organise pages', 'edit', lucideLayoutGrid, BUILT),
    ]),
    group('text', 'Text', [
      // The caret's box's (editing-text.md "Formatting"): usePdfTextFormat.ts.
      {
        id: TEXT_FONT_CONTROL,
        label: 'Font',
        level: 'edit',
        status: 'built',
        look: { kind: 'font' },
      },
      {
        id: TEXT_SIZE_CONTROL,
        label: 'Font size',
        level: 'edit',
        status: 'built',
        look: { kind: 'fontSize' },
      },
      toggle(TEXT_BOLD, 'Bold', 'edit', lucideBold, BUILT),
      toggle(TEXT_ITALIC, 'Italic', 'edit', lucideItalic, BUILT),
      toggle(TEXT_UNDERLINE, 'Underline', 'edit', lucideUnderline, BUILT),
      {
        id: TEXT_COLOUR_CONTROL,
        label: 'Text colour',
        level: 'edit',
        status: 'built',
        look: { kind: 'colour', icon: lucideBaseline },
      },
      { ...list(TEXT_ALIGN_CONTROL, 'Alignment', 'edit', lucideTextAlignStart), status: 'built' },
    ]),
    // The selected shape's (objects.md "Shapes": What restyles it): usePdfShapeRestyle.ts.
    group('shape', 'Shape', [
      {
        id: TOOL_COLOUR,
        label: 'Colour',
        level: 'edit',
        status: 'built',
        look: { kind: 'colour', icon: lucidePalette },
      },
      {
        id: FILL_COLOUR,
        label: 'Fill',
        level: 'edit',
        status: 'built',
        look: { kind: 'colour', icon: lucidePaintBucket },
      },
      { ...list(LINE_WIDTH, 'Line width', 'edit', lucideMinus), status: 'built' },
    ]),
  ],
};

const TOOLBARS: Readonly<Record<PdfMode, OfficeToolbar>> = {
  viewing: [...EVERY_MODE, ...OWN.viewing],
  reviewing: [...EVERY_MODE, ...OWN.reviewing],
  editing: [...EVERY_MODE, ...OWN.editing],
};

/** The toolbar of the editing mode a person is in; the same array for a mode every time. */
export const pdfToolbar = (mode: PdfMode): OfficeToolbar => TOOLBARS[mode];
