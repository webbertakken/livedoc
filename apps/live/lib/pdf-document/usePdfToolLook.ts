'use client';

// A tool's look (docs/specs/035-pdf-documents/marks.md "Making a mark": A tool's look): with a mark tool in hand whose
// colour may be chosen, Format > Opacity sets that tool's opacity; with the Drawing, Line, Arrow, Rectangle or Ellipse
// tool in hand, Format > Line width and Line style, and so the toolbar's Line width, set its width and style; with the
// Rectangle or Ellipse tool in hand the toolbar's Fill, led by None, sets its fill; with the Line, Arrow or Connected
// lines tool in hand Format > Line ends sets its last end; and with the Text or Callout tool in hand the toolbar's Font
// and size set its font and size. Each step is checked, kept for the kind, and a pick gives the pages the keys again.
// With any other tool in hand nothing is bound here, and the selected marks' restyle answers instead.
import { useMemo } from 'react';
import { Mark } from '@livedoc/pdf-documents';
import type { OfficeColours } from '@/components/office/OfficeColourControl';
import type { OfficeFontFamily } from '@/components/office/OfficeFontMenu';
import type { OfficeFontSize } from '@/components/office/OfficeFontSizeField';
import { debugLog } from '@/lib/debug-log';
import type { OfficeActions } from '@/lib/office/office-catalogue';
import { track } from '@/lib/telemetry';
import { addMarkFontMenuFaces, MARK_FONT_MENU } from './pdf-mark-faces';
import {
  isEndedKind,
  isFilledKind,
  isLinedKind,
  isSizedKind,
  LOOKED_KINDS,
  setMarkLine,
  setMarkPart,
  type LookedKind,
  type MarkLooks,
} from './pdf-mark-looks';
import { END_ITEMS, OPACITY_ITEMS, STYLE_ITEMS, WIDTH_ITEMS } from './pdf-mark-restyle';
import { FILL_COLOUR } from './pdf-toolbar';
import { FIRST_FONT, heldTypedSize, TYPED_SIZE_PT } from './pdf-typed';
import type { PdfPageTool } from './usePdfMarkTools';

export type PdfToolLook = {
  actions: OfficeActions;
  colours: OfficeColours;
  fontSize: OfficeFontSize | null;
  fontFamily: OfficeFontFamily | null;
};

/** The part a pick set, as `[pdf] tool-look look=<…>` names it. */
type ToolPart = 'opacity' | 'width' | 'style' | 'fill' | 'end' | 'font' | 'size';

/** The parts of a tool's line; its opacity, font and size are its look's other parts. */
const LINE_PARTS: ReadonlySet<ToolPart> = new Set(['width', 'style', 'fill', 'end']);

const NOTHING: PdfToolLook = { actions: {}, colours: {}, fontSize: null, fontFamily: null };

/** The kinds whose tool takes a look of its own: each kind with a colour, but a redaction, whose look is Editing's. */
const lookedOf = (tool: PdfPageTool): LookedKind | null =>
  tool !== 'redaction' && (LOOKED_KINDS as readonly string[]).includes(tool)
    ? (tool as LookedKind)
    : null;

export function usePdfToolLook({
  inHand,
  looks,
  focusPages,
}: {
  // The tool in hand: Select while marks may not be made.
  inHand: PdfPageTool;
  // Each kind's look now.
  looks: MarkLooks;
  // Gives the pages the keys, once a step or a fill is picked.
  focusPages: () => void;
}): PdfToolLook {
  return useMemo(() => {
    const kind = lookedOf(inHand);
    if (!kind) return NOTHING;
    const look = looks[kind];
    const chosen = (part: ToolPart, taken: boolean) => {
      if (taken) {
        debugLog(`[pdf] tool-look kind=${kind} look=${part}`);
        track('Pdf', 'Changed', LINE_PARTS.has(part) ? 'ToolLine' : 'ToolLook');
      }
      focusPages();
    };
    const items = <T>(
      steps: Readonly<Record<string, T>>,
      part: ToolPart,
      set: (value: T) => boolean,
      now: T | undefined,
    ): OfficeActions =>
      Object.fromEntries(
        Object.entries(steps).map(([id, value]) => [
          id,
          { run: () => chosen(part, set(value)), checked: now === value },
        ]),
      );
    const lined = isLinedKind(kind) ? kind : null;
    const actions: OfficeActions = {
      ...items(OPACITY_ITEMS, 'opacity', (opacity) => setMarkPart(kind, { opacity }), look.opacity),
      ...(lined
        ? {
            ...items(WIDTH_ITEMS, 'width', (width) => setMarkLine(lined, { width }), look.width),
            ...items(
              STYLE_ITEMS,
              'style',
              (lineStyle) => setMarkLine(lined, { lineStyle }),
              look.lineStyle ?? 'solid',
            ),
          }
        : {}),
      ...(isEndedKind(kind)
        ? items(
            END_ITEMS,
            'end',
            (lineEnd) => setMarkPart(kind, { lineEnd }),
            look.lineEnd ?? (kind === 'polyline' ? 'none' : Mark.firstEnd(kind)),
          )
        : {}),
    };
    const colours: OfficeColours = isFilledKind(kind)
      ? {
          [FILL_COLOUR]: {
            read: () => look.fill,
            set: (fill) => chosen('fill', setMarkLine(kind, { fill })),
            leading: 'None',
          },
        }
      : {};
    const sized = isSizedKind(kind);
    const fontSize: OfficeFontSize | null = sized
      ? {
          read: () => look.size ?? TYPED_SIZE_PT,
          set: (pt) => chosen('size', setMarkPart(kind, { size: heldTypedSize(pt) })),
        }
      : null;
    const fontFamily: OfficeFontFamily | null = sized
      ? {
          read: () => look.font ?? FIRST_FONT,
          set: (font) => chosen('font', setMarkPart(kind, { font })),
          families: MARK_FONT_MENU,
          onOpen: addMarkFontMenuFaces,
        }
      : null;
    return { actions, colours, fontSize, fontFamily };
  }, [inHand, looks, focusPages]);
}
