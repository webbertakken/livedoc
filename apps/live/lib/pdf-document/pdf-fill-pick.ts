// The fill mark tool the toolbar's Fill mark holds (docs/specs/035-pdf-documents/fields.md "Placing a fill mark";
// reading-surface.md "The toolbar"): the last of Tick, Cross, Dot, Circle and Line a person took from it, kept in their
// browser for every PDF; Tick until they take another. With each tool's menu item, words and glyph.
import {
  lucideCheck,
  lucideCircle,
  lucideCircleDot,
  lucideMinus,
  lucideX,
} from '@livedoc/icons/lucide';
import { FILL_MARK_LABELS, FILL_MARKS, type FillMarkKind } from '@livedoc/pdf-documents';
import { TOOL_CIRCLE, TOOL_CROSS, TOOL_DOT, TOOL_FILL_LINE, TOOL_TICK } from './pdf-menus';
import { FILL_TOOLS } from './pdf-toolbar';
import { createToolPick } from './pdf-tool-pick';
import type { PdfToolControl } from './usePdfToolControl';

/** A fill mark's tool, named apart from the mark kinds so the fill marks' Line is never the Shape tools' Line. */
export type FillTool = `fill-${FillMarkKind}`;

/** The tools behind the Fill mark control's chevron, in its order. */
export const FILL_TOOL_KINDS = FILL_MARKS.map(
  (kind) => `fill-${kind}` as const,
) as unknown as readonly [FillTool, ...FillTool[]];

/** The fill mark a fill tool places. */
export const fillMarkOf = (tool: FillTool): FillMarkKind =>
  tool.slice('fill-'.length) as FillMarkKind;

/** Each fill tool's name in telemetry (fields.md "Telemetry and observability": `Tool.<Name>`). */
export const FILL_TOOL_NAMES = {
  'fill-tick': 'Tick',
  'fill-cross': 'Cross',
  'fill-dot': 'Dot',
  'fill-circle': 'Circle',
  'fill-line': 'FillLine',
} as const satisfies Readonly<Record<FillTool, string>>;

const pick = createToolPick<FillTool>('livedoc:v2:pdf-fill-tool', FILL_TOOL_KINDS);

export const isFillTool = pick.holds;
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
  },
  labels: {
    'fill-tick': FILL_MARK_LABELS.tick,
    'fill-cross': FILL_MARK_LABELS.cross,
    'fill-dot': FILL_MARK_LABELS.dot,
    'fill-circle': FILL_MARK_LABELS.circle,
    'fill-line': FILL_MARK_LABELS.line,
  },
  icons: {
    'fill-tick': lucideCheck,
    'fill-cross': lucideX,
    'fill-dot': lucideCircleDot,
    'fill-circle': lucideCircle,
    'fill-line': lucideMinus,
  },
  pick,
  usePick: pick.use,
};
