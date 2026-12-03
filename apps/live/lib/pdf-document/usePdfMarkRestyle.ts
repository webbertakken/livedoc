'use client';

// Restyling the selected marks (docs/specs/035-pdf-documents/marks.md "Changing a mark"): the toolbar's Colour is
// theirs while Select is in hand, blank where they differ, Reset giving each its kind's first look; its Fill the
// selected Rectangles' and Ellipses', led by None; its Font and Font size the selected Texts' and Callouts', the Font a
// fixed list (Helvetica, then the served menu families), the size held within its range, a box that grows past the
// page's foot moved up onto it; Format > Opacity, Line width, Line style, Line ends
// and Align text set a step, checked where every mark it reaches holds it, dimmed while none has what it sets. Each
// restyle is one step of the person's undo, and gives the pages the keys. Marks are Reviewing's: while `marking` is
// off nothing is bound.
import { useMemo } from 'react';
import {
  MARK_FONTS,
  PDF_MAX_COORDINATE,
  PDF_TEXT_SIZE_MAX_PT,
  PDF_TEXT_SIZE_MIN_PT,
  type Box,
  type Mark,
  type MarkChange,
  type PageInfo,
} from '@livedoc/pdf-documents';
import type { OfficeColours } from '@/components/office/OfficeColourControl';
import type { OfficeFontFamily } from '@/components/office/OfficeFontMenu';
import type { OfficeFontSize } from '@/components/office/OfficeFontSizeField';
import { debugLog } from '@/lib/debug-log';
import type { OfficeActions } from '@/lib/office/office-catalogue';
import { track } from '@/lib/telemetry';
import {
  ALIGN_ITEMS,
  alignedLook,
  alignOf,
  COMB_ITEM,
  combedLook,
  combedOf,
  END_ITEMS,
  fillOf,
  FIRST_FONT,
  firstColour,
  takesColour,
  fontedLook,
  fontOf,
  lineEndOf,
  lineStyleOf,
  OPACITY_ITEMS,
  restyleMarks,
  sharedOf,
  sizedLook,
  sizeOf,
  STYLE_ITEMS,
  WIDTH_ITEMS,
  widthOf,
  type RestyledLook,
} from './pdf-mark-restyle';
import type { PdfChangeableStore } from './pdf-changeable-marks';
import { usePdfChosenMarks } from './usePdfChosenMarks';
import { addMarkFont } from './pdf-mark-faces';
import { FILL_COLOUR, TOOL_COLOUR } from './pdf-toolbar';
import { pageBoxOf } from './pdf-typed';
import type { PdfDocumentOpen } from './usePdfDocument';
import { fileOwnOf, type PdfMarksChosen } from './usePdfMarkSelection';

type Ready = Pick<
  Extract<PdfDocumentOpen, { phase: 'ready' }>,
  'pages' | 'engine' | 'binding' | 'undo'
>;

const NO_PAGES: readonly PageInfo[] = [];
/** Where a page cannot be read, a box held to no page. */
const NO_PAGE: Box = [
  -PDF_MAX_COORDINATE,
  -PDF_MAX_COORDINATE,
  PDF_MAX_COORDINATE,
  PDF_MAX_COORDINATE,
];

/** A size taken, held within the range a Text's words may be. */
const heldSize = (pt: number): number =>
  Math.min(PDF_TEXT_SIZE_MAX_PT, Math.max(PDF_TEXT_SIZE_MIN_PT, pt));

/** The Font menu's families: Helvetica, a separator, then the served menu families. */
const FONT_FAMILIES = [FIRST_FONT, ...MARK_FONTS];
const addFontFaces = () => {
  for (const font of MARK_FONTS) addMarkFont(font);
};

/** The fill the shapes selected share: none as undefined, null where they differ. */
function sharedFill(fills: readonly (string | null)[]): string | null | undefined {
  const first = fills[0] ?? null;
  if (fills.some((fill) => fill !== first)) return null;
  return first ?? undefined;
}

export function usePdfMarkRestyle({
  ready,
  marks,
  marking,
  chosen,
  focusPages,
}: {
  // The open PDF and the marks a person may change, by page; null before it is.
  ready: Ready | null;
  marks: PdfChangeableStore | null;
  // Whether marks may be changed now: Reviewing, for a session that reviews.
  marking: boolean;
  // The marks selected; null while none is.
  chosen: PdfMarksChosen | null;
  // Gives the pages the keys, once a restyle is made.
  focusPages: () => void;
}) {
  const { byPage, page, selected } = usePdfChosenMarks({
    pages: ready?.pages ?? NO_PAGES,
    marks,
    chosen,
  });

  return useMemo(() => {
    if (!marking || !ready) return { colours: {}, actions: {}, fontSize: null, fontFamily: null };
    const restyle = (look: RestyledLook, lookOf: (mark: Mark) => MarkChange) => {
      if (!chosen || !page) return;
      const changed = ready.undo.step({ page: page.name }, () =>
        restyleMarks(
          ready.binding.doc,
          chosen.ids,
          lookOf,
          Date.now(),
          fileOwnOf(byPage, page.name),
        ),
      );
      if (changed > 0) {
        debugLog(`[pdf] marks-restyled count=${changed} look=${look}`);
        track('Pdf', 'Changed', 'Mark.Restyled');
      }
      focusPages();
    };
    const fills = selected.flatMap((mark) => {
      const fill = fillOf(mark);
      return fill === undefined ? [] : [fill];
    });
    // A custom stamp is its picture: Format's colour is not offered for it, nor changes it among others.
    const coloured = selected.filter(takesColour);
    const colours: OfficeColours = {
      ...(coloured.length > 0
        ? {
            [TOOL_COLOUR]: {
              read: () => sharedOf(coloured, (mark) => mark.colour),
              set: (colour) =>
                restyle('colour', (mark) =>
                  takesColour(mark) ? { colour: colour ?? firstColour(mark) } : {},
                ),
              leading: 'Reset',
            },
          }
        : {}),
      ...(fills.length > 0
        ? {
            [FILL_COLOUR]: {
              read: () => sharedFill(fills),
              set: (fill) => restyle('fill', () => ({ fill })),
              leading: 'None',
            },
          }
        : {}),
    };
    const opacity = sharedOf(selected, (mark) => mark.opacity);
    const width = sharedOf(selected, widthOf);
    const style = sharedOf(selected, lineStyleOf);
    const lined = selected.some((mark) => widthOf(mark) !== undefined);
    const end = sharedOf(selected, lineEndOf);
    const ended = selected.some((mark) => lineEndOf(mark) !== undefined);
    const sized = selected.some((mark) => sizeOf(mark) !== undefined);
    // The page's box in page space, as the file has it, so a box that grows stays on it.
    const onPage = (look: RestyledLook, lookIn: (box: Box) => (mark: Mark) => MarkChange) => {
      if (!chosen || !page) return;
      void ready.engine.pageMatrix(chosen.page, 0).then((matrix) => {
        restyle(look, lookIn(matrix ? pageBoxOf(matrix, page) : NO_PAGE));
      });
    };
    const fontSize: OfficeFontSize | null = sized
      ? {
          read: () => sharedOf(selected, sizeOf),
          set: (pt) => onPage('size', (box) => sizedLook(heldSize(pt), box)),
        }
      : null;
    const fontFamily: OfficeFontFamily | null = sized
      ? {
          read: () => sharedOf(selected, fontOf),
          set: (font) => onPage('font', (box) => fontedLook(font, box)),
          families: FONT_FAMILIES,
          onOpen: addFontFaces,
        }
      : null;
    const align = sharedOf(selected, alignOf);
    const combed = sharedOf(selected, combedOf);
    const texts = selected.some((mark) => mark.kind === 'text');
    const actions: OfficeActions = {
      ...Object.fromEntries(
        Object.entries(OPACITY_ITEMS).map(([id, value]) => [
          id,
          {
            run: () => restyle('opacity', () => ({ opacity: value })),
            checked: opacity === value,
            disabled: selected.length === 0,
          },
        ]),
      ),
      ...Object.fromEntries(
        Object.entries(WIDTH_ITEMS).map(([id, value]) => [
          id,
          {
            run: () => restyle('width', () => ({ width: value })),
            checked: width === value,
            disabled: !lined,
          },
        ]),
      ),
      ...Object.fromEntries(
        Object.entries(STYLE_ITEMS).map(([id, value]) => [
          id,
          {
            run: () => restyle('style', () => ({ lineStyle: value })),
            checked: style === value,
            disabled: !lined,
          },
        ]),
      ),
      ...Object.fromEntries(
        Object.entries(END_ITEMS).map(([id, value]) => [
          id,
          {
            run: () => restyle('end', () => ({ lineEnd: value })),
            checked: end === value,
            disabled: !ended,
          },
        ]),
      ),
      ...Object.fromEntries(
        Object.entries(ALIGN_ITEMS).map(([id, value]) => [
          id,
          {
            // A combed Text's words wrap again on its page; any other mark's alignment is set at once.
            run: () =>
              selected.some(combedOf)
                ? onPage('align', (box) => alignedLook(value, box))
                : restyle('align', alignedLook(value, NO_PAGE)),
            checked: align === value && combed === false,
            disabled: !sized,
          },
        ]),
      ),
      [COMB_ITEM]: {
        run: () => onPage('comb', combedLook),
        checked: combed === true,
        disabled: !texts,
      },
    };
    return { colours, actions, fontSize, fontFamily };
  }, [ready, chosen, page, selected, marking, focusPages, byPage]);
}
