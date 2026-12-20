// The field tools (docs/specs/035-pdf-documents/building-fields.md "The field tools"): the nine tools the toolbar's
// Field holds behind its chevron, the last one a person took kept in their browser for every PDF, Text field until
// they take another; each tool's menu item, words, glyph and telemetry name; and where a press places a field: its
// type's size from the press, as the page shows, kept on the page. Pure but the pick's storage.
import {
  lucideCalendar,
  lucideCircleDot,
  lucideImage,
  lucideList,
  lucideRectangleHorizontal,
  lucideSignature,
  lucideSquareCheck,
  lucideSquareChevronDown,
  lucideTextCursorInput,
} from '@livedoc/icons/lucide';
import {
  BUILT_FIELD_SIZES_PT,
  BUILT_FIELD_TYPES,
  type BuiltFieldType,
  type PagePoint,
} from '@livedoc/pdf-documents';
import { INSERT_FIELD } from './pdf-menus';
import type { ViewBox } from './pdf-link-place';
import { FIELD_TOOLS } from './pdf-toolbar';
import { createToolPick } from './pdf-tool-pick';
import type { PdfToolControl } from './usePdfToolControl';

/** Each tool's words, as Insert > Field ▸ names it. */
export const FIELD_TOOL_LABELS = {
  text: 'Text field',
  date: 'Date field',
  'tick-box': 'Tick box',
  radio: 'Radio button',
  dropdown: 'Dropdown',
  list: 'List',
  picture: 'Picture field',
  button: 'Button',
  signature: 'Signature field',
} as const satisfies Readonly<Record<BuiltFieldType, string>>;

/** Each field type's name in telemetry (building-fields.md "Telemetry and observability": `Field.<Type>`). */
export const FIELD_TOOL_NAMES = {
  text: 'Text',
  date: 'Date',
  'tick-box': 'TickBox',
  radio: 'Radio',
  dropdown: 'Dropdown',
  list: 'List',
  picture: 'Picture',
  button: 'Button',
  signature: 'Signature',
} as const satisfies Readonly<Record<BuiltFieldType, string>>;

const TOOLS = BUILT_FIELD_TYPES as unknown as readonly [BuiltFieldType, ...BuiltFieldType[]];

const pick = createToolPick<BuiltFieldType>('livedoc:v2:pdf-field-tool', TOOLS);

// For tests: forget the pick read so far.
export const resetFieldPick = pick.reset;

/** The toolbar's Field and the tools it holds, named for the one it shows. */
export const FIELD_CONTROL: PdfToolControl<BuiltFieldType> = {
  control: FIELD_TOOLS,
  named: 'Field',
  tools: TOOLS,
  items: INSERT_FIELD,
  labels: FIELD_TOOL_LABELS,
  icons: {
    text: lucideTextCursorInput,
    date: lucideCalendar,
    'tick-box': lucideSquareCheck,
    radio: lucideCircleDot,
    dropdown: lucideSquareChevronDown,
    list: lucideList,
    picture: lucideImage,
    button: lucideRectangleHorizontal,
    signature: lucideSignature,
  },
  pick,
  usePick: pick.use,
};

/**
 * Where a press places a field of `type` (building-fields.md "The field tools"): its size from the press, as the page
 * shows (`shown`, in points), its top left at the press, moved back onto the page where it would cross an edge, and
 * cut to the page where the page is smaller.
 */
export function pressedBox(type: BuiltFieldType, at: PagePoint, shown: ViewBox): ViewBox {
  const width = Math.min(BUILT_FIELD_SIZES_PT[type].width, shown.right - shown.left);
  const height = Math.min(BUILT_FIELD_SIZES_PT[type].height, shown.bottom - shown.top);
  const left = Math.min(Math.max(at.x, shown.left), shown.right - width);
  const top = Math.min(Math.max(at.y, shown.top), shown.bottom - height);
  return { left, top, right: left + width, bottom: top + height };
}
