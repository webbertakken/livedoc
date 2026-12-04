// The fill mark tool the toolbar's Fill mark holds (docs/specs/035-pdf-documents/fields.md "Placing a fill mark";
// reading-surface.md "The toolbar"): the last of Tick, Cross, Dot, Circle and Line a person took from it, kept in their
// browser for every PDF; Tick until they take another. With each tool's menu item, words and glyph.
import {
  lucideCheck,
  lucideCircle,
  lucideCircleDot,
  lucideMinus,
  lucideType,
  lucideX,
} from '@livedoc/icons/lucide';
import { FILL_MARK_LABELS, FILL_MARKS, type FillMarkKind } from '@livedoc/pdf-documents';
import {
  TOOL_CIRCLE,
  TOOL_CROSS,
  TOOL_DOT,
  TOOL_FILL_LINE,
  TOOL_FILL_TEXT,
  TOOL_TICK,
} from './pdf-menus';
import { FILL_TOOLS } from './pdf-toolbar';
import { createToolPick } from './pdf-tool-pick';
import type { PdfToolControl } from './usePdfToolControl';

/** A fill mark's tool, named apart from the mark kinds so the fill marks' Line is never the Shape tools' Line. */
export type FillTool = `fill-${FillMarkKind}` | 'fill-text';
/** A fill mark's tool that places its mark by a press: every one but Text, which opens a box for typing. */
export type PlacedFillTool = Exclude<FillTool, 'fill-text'>;

/** The tools behind the Fill mark control's chevron, in its order: the placed marks, Tick first, then Text. */
export const FILL_TOOL_KINDS = [
  ...FILL_MARKS.map((kind) => `fill-${kind}` as const),
  'fill-text',
] as unknown as readonly [FillTool, ...FillTool[]];

/** The fill mark a fill tool places. */
export const fillMarkOf = (tool: PlacedFillTool): FillMarkKind =>
  tool.slice('fill-'.length) as FillMarkKind;

/** Each fill tool's name in telemetry (fields.md "Telemetry and observability": `Tool.<Name>`). */
export const FILL_TOOL_NAMES = {
  'fill-tick': 'Tick',
  'fill-cross': 'Cross',
  'fill-dot': 'Dot',
  'fill-circle': 'Circle',
  'fill-line': 'FillLine',
  'fill-text': 'FillText',
} as const satisfies Readonly<Record<FillTool, string>>;

const pick = createToolPick<FillTool>('livedoc:v2:pdf-fill-tool', FILL_TOOL_KINDS);

export const isFillTool = pick.holds;
/** Whether a tool is a fill mark's that places its mark by a press. */
export const isPlacedFillTool = (tool: string): tool is PlacedFillTool =>
  isFillTool(tool) && tool !== 'fill-text';
export const setFillPick = pick.set;
// For tests: forget the pick read so far.
export const resetFillPick = pick.reset;

/** The toolbar's Fill mark and the tools it holds, named for the one it shows. */
export const FILL_CONTROL: PdfToolControl<FillTool> = {
  control: FILL_TOOLS,
  named: 'Fill mark',
  tools: FILL_TOOL_KINDS,
  items: {
    'fill-tick': TOOL_TICK,
    'fill-cross': TOOL_CROSS,
    'fill-dot': TOOL_DOT,
    'fill-circle': TOOL_CIRCLE,
    'fill-line': TOOL_FILL_LINE,
    'fill-text': TOOL_FILL_TEXT,
  },
  labels: {
    'fill-tick': FILL_MARK_LABELS.tick,
    'fill-cross': FILL_MARK_LABELS.cross,
    'fill-dot': FILL_MARK_LABELS.dot,
    'fill-circle': FILL_MARK_LABELS.circle,
    'fill-line': FILL_MARK_LABELS.line,
    'fill-text': 'Text',
  },
  icons: {
    'fill-tick': lucideCheck,
    'fill-cross': lucideX,
    'fill-dot': lucideCircleDot,
    'fill-circle': lucideCircle,
    'fill-line': lucideMinus,
    'fill-text': lucideType,
  },
  pick,
  usePick: pick.use,
};
