'use client';

// The tools that mark a PDF's text (docs/specs/035-pdf-documents/marks.md "Making a mark"; reading-surface.md "The
// toolbar"): the tool in hand, Select, the Hand or the Zoom tool, one of the four text marks, the Drawing, a shape tool, Text or Callout, and
// what takes it; the Highlight control and the tools behind its chevron (the Shape and Text controls' are
// usePdfToolControl's, the Stamp control's usePdfStampTool's); the selection's mark items of the context menu and the selection bar; the tools' keys; and the
// making of a mark, one step of the person's undo. Marks are Reviewing's: while `marking` is off the tool in
// hand is Select and nothing marks. Mark for redaction is Editing's (usePdfRedactionTool.ts): while `redacting` is off it
// is never in hand.
import type { PdfDraftLook } from '@livedoc/api-schema';
import { useCallback, useMemo, useState, type KeyboardEvent } from 'react';
import type { IconPrim } from '@livedoc/icons';
import { lucideHighlighter, lucideStrikethrough, lucideUnderline } from '@livedoc/icons/lucide';
import {
  TEXT_MARK_KINDS,
  type LineStyle,
  type MarkKind,
  type PdfEngine,
  type Stroke,
  type TextMarkKind,
  type TextSelection,
} from '@livedoc/pdf-documents';
import type { OfficeChoices } from '@/components/office/OfficeChoiceMenu';
import type { OfficeColours } from '@/components/office/OfficeColourControl';
import { debugLog } from '@/lib/debug-log';
import type { OfficeActions } from '@/lib/office/office-catalogue';
import { track } from '@/lib/telemetry';
import {
  HIGHLIGHT_SELECTION,
  STRIKETHROUGH_SELECTION,
  UNDERLINE_SELECTION,
} from './pdf-context-menu';
import {
  TOOL_HAND,
  TOOL_ZOOM,
  TOOL_HIGHLIGHT,
  TOOL_NOTE,
  TOOL_INSERT_TEXT,
  TOOL_SELECT,
  TOOL_SQUIGGLY,
  TOOL_STRIKETHROUGH,
  TOOL_UNDERLINE,
} from './pdf-menus';
import { PDF_TOOL_KEYS } from './pdf-shortcuts';
import { TOO_MANY_MARKS_COPY } from './pdf-surface-copy';
import { addTextMark, TEXT_MARK_NAMES } from './pdf-text-mark';
import {
  HELD_TEXT_MARKS,
  isHeldTextMark,
  setTextMarkPick,
  useTextMarkPick,
  type HeldTextMark,
} from './pdf-text-mark-pick';
import { DRAWING_WIDTH_PT } from './pdf-drawing';
import {
  FILL_CONTROL,
  FILL_TOOL_NAMES,
  isFillTool,
  setFillPick,
  type FillTool,
} from './pdf-fill-pick';
import { DRAWING_CONTROL, isDrawingTool, setDrawingPick } from './pdf-drawing-pick';
import { setMarkColour, useMarkLooks } from './pdf-mark-looks';
import { SHAPE_NAMES, SHAPE_WIDTH_PT, type ToolShape } from './pdf-shape';
import type { ToolLook } from './pdf-tool-look';
import { isPolyTool, isShapeTool, setShapePick, SHAPE_CONTROL } from './pdf-shape-pick';
import { TYPED_NAMES } from './pdf-typed';
import { isTypedTool, setTypedPick, TYPED_CONTROL } from './pdf-typed-pick';
import { TEXT_MARK_TOOLS, TOOL_COLOUR } from './pdf-toolbar';
import type { PdfDocumentOpen } from './usePdfDocument';
import { usePdfAreaHighlight } from './usePdfAreaHighlight';
import { usePdfDrawing } from './usePdfDrawing';
import type { PdfPageShaping } from './usePdfPageShape';
import { usePdfErase } from './usePdfErase';
import { usePdfFillTool, type PdfRulesReader } from './usePdfFillTool';
import { usePdfPageRules } from './usePdfPageRules';
import { usePdfPolyTool } from './usePdfPolyTool';
import { usePdfShapes } from './usePdfShapes';
import { usePdfToolLook } from './usePdfToolLook';
import type { PdfCustomStampsHome } from './usePdfCustomStamps';
import type { PdfStampIdentity } from './usePdfStampIdentity';
import { usePdfPinnedFileTool } from './usePdfPinnedFileTool';
import { usePdfRedactionTool } from './usePdfRedactionTool';
import { usePdfSignTool } from './usePdfSignTool';
import { usePdfStampTool } from './usePdfStampTool';
import { usePdfToolControl } from './usePdfToolControl';
import { usePdfTyping } from './usePdfTyping';
import type { PdfTextSelected } from './usePdfTextSelection';

/** What a page does with a press or a drag: select text, mark it with a kind, draw, or drag a line or shape. */
export type PdfPageTool = 'select' | Exclude<MarkKind, 'area'> | 'erase' | FillTool | 'sign';

/**
 * A tool that touches nothing on the pages, every mode's (reading-surface.md "The toolbar", "Edit"): the Hand and the
 * Zoom tool move the view, the snapshot tool copies a dragged area.
 */
export type PdfPointerTool = 'hand' | 'zoom' | 'snapshot';

const POINTER_NAMES: Readonly<Record<PdfPointerTool, string>> = {
  hand: 'Hand',
  zoom: 'Zoom',
  snapshot: 'Snapshot',
};

/** What a page draws a stroke with, while the Drawing tool is in hand. */
export type PdfPageInk = {
  readonly colour: string;
  readonly opacity: number;
  readonly width: number;
  readonly lineStyle?: Exclude<LineStyle, 'solid'>;
  // `begunAt`: when the stroke began, which decides whether it joins the Drawing before it.
  readonly onDraw: (index: number, stroke: Stroke, begunAt: number) => void;
  // The stroke as it grows, and (null) its end or its letting go: told to collaborators.
  readonly onStroke: (index: number, stroke: Stroke | null) => void;
};

type Ready = Pick<
  Extract<PdfDocumentOpen, { phase: 'ready' }>,
  'pages' | 'storedFile' | 'binding' | 'undo' | 'storedPages'
>;

/** Each text tool's menu item, by which the menus, the chevron's cells and the keys name it. */
const TOOL_ITEMS: Readonly<Record<TextMarkKind, string>> = {
  highlight: TOOL_HIGHLIGHT,
  underline: TOOL_UNDERLINE,
  strikeout: TOOL_STRIKETHROUGH,
  squiggly: TOOL_SQUIGGLY,
};

const ICONS: Readonly<Record<HeldTextMark, readonly IconPrim[]>> = {
  highlight: lucideHighlighter,
  underline: lucideUnderline,
  strikeout: lucideStrikethrough,
};

/** Each held tool's words, as the menus name it. */
const LABELS: Readonly<Record<HeldTextMark, string>> = {
  highlight: 'Highlight',
  underline: 'Underline',
  strikeout: 'Strikethrough',
};

/** The selection's mark items (the context menu, the selection bar), by kind. */
const SELECTION_ITEMS: Readonly<Record<HeldTextMark, string>> = {
  highlight: HIGHLIGHT_SELECTION,
  underline: UNDERLINE_SELECTION,
  strikeout: STRIKETHROUGH_SELECTION,
};

const isTextTool = (tool: PdfPageTool): tool is TextMarkKind =>
  (TEXT_MARK_KINDS as readonly string[]).includes(tool);

const heldOf = (item: string | null): HeldTextMark | null =>
  HELD_TEXT_MARKS.find((kind) => TOOL_ITEMS[kind] === item) ?? null;

/** A tool's name in telemetry (marks.md "Telemetry and observability": `Tool.<Name>`). */
const toolName = (tool: PdfPageTool): string => {
  if (tool === 'select') return 'Select';
  if (tool === 'drawing') return 'Drawing';
  if (tool === 'erase') return 'Erase';
  if (tool === 'stamp') return 'Stamp';
  if (tool === 'sign') return 'Sign';
  if (tool === 'note') return 'Note';
  if (tool === 'insert') return 'Insert';
  if (tool === 'pinned') return 'PinnedFile';
  if (tool === 'redaction') return 'Redact';
  if (isShapeTool(tool)) return SHAPE_NAMES[tool];
  if (isFillTool(tool)) return FILL_TOOL_NAMES[tool];
  if (isTypedTool(tool)) return TYPED_NAMES[tool];
  return TEXT_MARK_NAMES[tool];
};

/** ⇧U's next tool: the one after the held tool in hand, Highlight after Strikethrough or any other tool. */
const nextHeld = (inHand: PdfPageTool): HeldTextMark =>
  isHeldTextMark(inHand)
    ? HELD_TEXT_MARKS[(HELD_TEXT_MARKS.indexOf(inHand) + 1) % HELD_TEXT_MARKS.length]!
    : 'highlight';

export function usePdfMarkTools({
  ready,
  marking,
  redacting = false,
  author,
  authorKey,
  selected,
  clearSelection,
  focusPages,
  onProblem,
  onStroke,
  custom = null,
  identity,
  engine = null,
  toContent = null,
}: {
  // The open PDF; null before it is.
  ready: Ready | null;
  // Whether a mark may be made now: Reviewing, for a session that reviews.
  marking: boolean;
  // Whether a redaction mark may be made now: Editing, for an Editor (redaction-and-protection.md "Share roles").
  redacting?: boolean;
  // The display name a mark made here carries.
  author: string;
  // The author key this session holds (marks.md "Share roles"): what makes a mark made here its own.
  authorKey: string | null;
  // The text selected on the pages, which a text tool chosen now marks.
  selected: PdfTextSelected | null;
  clearSelection: () => void;
  // Gives the pages the keys again, once a colour is picked.
  focusPages: () => void;
  // What the title row says went wrong; null once a mark is made.
  onProblem: (problem: string | null) => void;
  // A Drawing's stroke as it grows, in the tool's look, and (null) its end: for collaborators.
  onStroke: (index: number, stroke: Stroke | null, look: PdfDraftLook) => void;
  // Where a person's custom stamps come from and go; null where they are not offered.
  custom?: PdfCustomStampsHome | null;
  // The person's stamp identity: written into the dynamic stamps they place, filled in by Manage stamps.
  identity: PdfStampIdentity;
  // What reads a page's lines and boxes for the fill marks; null before the PDF is open.
  engine?: (PdfRulesReader & Pick<PdfEngine, 'fields'>) | null;
  // In Editing, what makes a line or shape page content instead of a mark (objects.md "Shapes": How it is drawn).
  toContent?: ((index: number, shape: ToolShape, look: ToolLook) => boolean) | null;
}) {
  const [tool, setTool] = useState<PdfPageTool>('select');
  // The Hand and the Zoom tool (reading-surface.md "The toolbar"): every mode's, beside Select; the pages under either
  // take no tool.
  const [pointer, setPointer] = useState<PdfPointerTool | null>(null);
  const inHand: PdfPageTool = marking && (tool !== 'redaction' || redacting) ? tool : 'select';
  const pick = useTextMarkPick();
  const looks = useMarkLooks();
  const rulesOf = usePdfPageRules(engine);
  const fillTool = usePdfFillTool({ ready, engine, rulesOf, author, authorKey, inHand, onProblem });
  const typed = usePdfTyping({
    ready,
    author,
    authorKey,
    looks,
    inHand: isTypedTool(inHand) ? inHand : inHand === 'fill-text' ? 'text' : null,
    onProblem,
    fill: inHand === 'fill-text' ? fillTool.openText : null,
  });
  const { letGo } = typed;
  const onShape = usePdfShapes({ ready, author, authorKey, looks, onProblem, toContent });
  const polyKind = isPolyTool(inHand) ? inHand : null;
  const polyLine = useMemo(() => {
    const look = looks[polyKind ?? 'polygon'];
    return { ...look, width: look.width ?? SHAPE_WIDTH_PT };
  }, [looks, polyKind]);
  const poly = usePdfPolyTool({ inHand: polyKind, line: polyLine, onShape, focusPages });
  const letGoPoly = poly.letGo;

  /** One mark of a kind over a page's text: one step of the person's undo, made on that page. */
  const mark = useCallback(
    (kind: TextMarkKind, index: number, selection: TextSelection) => {
      const page = ready?.pages[index];
      if (!ready || !page) return;
      const made = ready.undo.step({ page: page.name }, () =>
        addTextMark(
          ready.binding.doc,
          kind,
          { page: page.name, stored: { blob: ready.storedFile, pages: ready.storedPages.length } },
          selection,
          { author, authorKey, now: Date.now(), id: crypto.randomUUID() },
          looks[kind],
        ),
      );
      if (made.ok) {
        debugLog(`[pdf] mark-added kind=${kind}`);
        track('Pdf', 'Added', `Mark.${TEXT_MARK_NAMES[kind]}`);
        onProblem(null);
      } else if (made.reason === 'pdf_too_many_marks') {
        debugLog('[pdf] limit-refused name=pdf_too_many_marks');
        onProblem(TOO_MANY_MARKS_COPY);
      }
    },
    [ready, author, authorKey, looks, onProblem],
  );

  const pickTool = useCallback(
    (next: PdfPageTool) => {
      setTool(next);
      setPointer(null);
      letGo();
      letGoPoly();
      track('Pdf', 'Selected', `Tool.${toolName(next)}`);
      if (isShapeTool(next)) setShapePick(next);
      else if (isDrawingTool(next)) setDrawingPick(next);
      else if (isTypedTool(next)) setTypedPick(next);
      else if (isHeldTextMark(next)) setTextMarkPick(next);
      else if (isFillTool(next)) setFillPick(next);
    },
    [letGo, letGoPoly],
  );

  /** The Hand or the Zoom tool taken: the mark tool in hand put down. */
  const takePointer = useCallback(
    (next: PdfPointerTool) => {
      pickTool('select');
      setPointer(next);
      track('Pdf', 'Selected', `Tool.${POINTER_NAMES[next]}`);
    },
    [pickTool],
  );

  /** A text tool chosen: the selection marked at once, the tool in hand left as it was; else the tool taken. */
  const take = useCallback(
    (kind: TextMarkKind) => {
      if (!selected) return pickTool(kind);
      if (isHeldTextMark(kind)) setTextMarkPick(kind);
      mark(kind, selected.page, { text: selected.text, quads: selected.quads });
      clearSelection();
    },
    [selected, pickTool, mark, clearSelection],
  );

  const draw = usePdfDrawing({ ready, author, authorKey, look: looks.drawing, onProblem });
  const ink = useMemo<PdfPageInk | null>(
    () =>
      inHand === 'drawing'
        ? {
            ...looks.drawing,
            width: looks.drawing.width ?? DRAWING_WIDTH_PT,
            onDraw: draw,
            onStroke: (index, stroke) =>
              onStroke(index, stroke, {
                colour: looks.drawing.colour,
                opacity: looks.drawing.opacity,
                width: looks.drawing.width ?? DRAWING_WIDTH_PT,
                ...(looks.drawing.lineStyle ? { lineStyle: looks.drawing.lineStyle } : {}),
              }),
          }
        : null,
    [inHand, looks, draw, onStroke],
  );

  const polyShaping = poly.shaping;
  const shaping = useMemo<PdfPageShaping | null>(
    () =>
      isShapeTool(inHand)
        ? {
            kind: inHand,
            ...looks[inHand],
            width: looks[inHand].width ?? SHAPE_WIDTH_PT,
            onShape,
            rulesOf,
            ...(polyShaping ? { poly: polyShaping } : {}),
          }
        : null,
    [inHand, looks, onShape, rulesOf, polyShaping],
  );
  const offered = { offered: ready !== null && marking, inHand, pickTool };
  const shapeTools = usePdfToolControl(SHAPE_CONTROL, offered);
  const typedTools = usePdfToolControl(TYPED_CONTROL, offered);
  const drawingTools = usePdfToolControl(DRAWING_CONTROL, offered);
  const fillTools = usePdfToolControl(FILL_CONTROL, offered);
  const erasing = usePdfErase({ ready, erasing: inHand === 'erase' });
  const pinnedTool = usePdfPinnedFileTool({
    ready,
    author,
    authorKey,
    home: custom,
    ...offered,
    onProblem,
  });
  const stampTool = usePdfStampTool({
    ready,
    author,
    authorKey,
    ...offered,
    onProblem,
    custom,
    identity,
  });
  const redaction = usePdfRedactionTool({
    ready,
    offered: ready !== null && marking && redacting,
    author,
    authorKey,
    look: looks.redaction,
    selected,
    clearSelection,
    inHand,
    pickTool,
    onProblem,
  });
  const signTool = usePdfSignTool({
    ready,
    author,
    authorKey,
    ...offered,
    onProblem,
    home: custom,
    engine,
  });

  const areaHighlight = usePdfAreaHighlight({
    ready,
    inHand: inHand === 'highlight',
    author,
    authorKey,
    look: looks.highlight,
    onProblem,
  });

  /** What a drag across a page's text makes with the text tool in hand. */
  const make = useCallback(
    (index: number, selection: TextSelection) => {
      if (isTextTool(inHand)) mark(inHand, index, selection);
      else if (inHand === 'redaction') redaction.markText(index, selection);
    },
    [inHand, mark, redaction],
  );

  const actions = useMemo<OfficeActions>(() => {
    if (!ready) return {};
    const select = {
      [TOOL_SELECT]: { run: () => pickTool('select'), checked: inHand === 'select' && !pointer },
      [TOOL_HAND]: { run: () => takePointer('hand'), checked: pointer === 'hand' },
      [TOOL_ZOOM]: { run: () => takePointer('zoom'), checked: pointer === 'zoom' },
    };
    if (!marking) return select;
    const note = {
      [TOOL_NOTE]: { run: () => pickTool('note'), checked: inHand === 'note' },
      [TOOL_INSERT_TEXT]: { run: () => pickTool('insert'), checked: inHand === 'insert' },
    };
    const tools = Object.fromEntries(
      (Object.keys(TOOL_ITEMS) as TextMarkKind[]).map((kind) => [
        TOOL_ITEMS[kind],
        { run: () => take(kind), checked: inHand === kind },
      ]),
    );
    const onSelection = selected
      ? Object.fromEntries(
          HELD_TEXT_MARKS.map((kind) => [SELECTION_ITEMS[kind], { run: () => take(kind) }]),
        )
      : {};
    return {
      ...select,
      ...note,
      ...tools,
      ...onSelection,
      ...shapeTools.actions,
      ...typedTools.actions,
      ...stampTool.actions,
      ...signTool.actions,
      ...pinnedTool.actions,
      ...redaction.actions,
      ...drawingTools.actions,
      ...fillTools.actions,
      // The toolbar's Highlight: the held tool last used; pressed again, back to Select.
      [TEXT_MARK_TOOLS]: {
        run: () => (inHand === pick && !selected ? pickTool('select') : take(pick)),
        checked: isHeldTextMark(inHand),
        label: LABELS[pick],
      },
    };
  }, [
    ready,
    marking,
    inHand,
    pointer,
    pick,
    selected,
    pickTool,
    takePointer,
    take,
    shapeTools.actions,
    typedTools.actions,
    drawingTools.actions,
    fillTools.actions,
    stampTool.actions,
    signTool.actions,
    pinnedTool.actions,
    redaction.actions,
  ]);

  const choices = useMemo<OfficeChoices>(
    (): OfficeChoices =>
      ready && marking
        ? {
            [TEXT_MARK_TOOLS]: {
              read: () => TOOL_ITEMS[pick],
              entries: [],
              actions,
              iconOf: (item) => ICONS[heldOf(item) ?? pick],
              grid: {
                columns: HELD_TEXT_MARKS.length,
                cells: HELD_TEXT_MARKS.map((kind) => ({
                  id: TOOL_ITEMS[kind],
                  label: LABELS[kind],
                  icon: ICONS[kind],
                })),
              },
            },
            ...shapeTools.choices,
            ...typedTools.choices,
            ...drawingTools.choices,
            ...fillTools.choices,
            ...stampTool.choices,
            ...signTool.choices,
          }
        : {},
    [
      ready,
      marking,
      pick,
      actions,
      shapeTools.choices,
      typedTools.choices,
      drawingTools.choices,
      fillTools.choices,
      stampTool.choices,
      signTool.choices,
    ],
  );

  // "A tool's colour": the one colour picker, for the mark tool in hand; with Select in hand there is none, nor with
  // the Stamp tool: a stamp's colour is its own (marks.md "Stamps"); nor with a fill mark's (fields.md "Placing a
  // fill mark").
  const line = usePdfToolLook({ inHand, looks, focusPages });
  const colours = useMemo<OfficeColours>(
    (): OfficeColours =>
      inHand === 'select' ||
      inHand === 'stamp' ||
      inHand === 'sign' ||
      inHand === 'erase' ||
      isFillTool(inHand)
        ? {}
        : {
            ...line.colours,
            [TOOL_COLOUR]: {
              read: () => looks[inHand].colour,
              set: (colour) => {
                track('Pdf', 'Changed', 'ToolColour');
                setMarkColour(inHand, colour);
                focusPages();
              },
              leading: 'Reset',
            },
          },
    [inHand, looks, focusPages, line.colours],
  );

  /** The tools' own keys, outside a field: U, ⇧U, D, ⇧D, Q, X, ⇧X, K, G, ⇧Y, H, Z, V and Escape, and a corner tool's Enter,
   *  Backspace and Escape while its shape is in the making; true where one was taken. */
  const onKey = (event: KeyboardEvent<HTMLElement>): boolean => {
    if (poly.onKey(event)) return true;
    if (event.ctrlKey || event.metaKey || event.altKey) return false;
    const key = event.key.toLowerCase();
    if (key === PDF_TOOL_KEYS.highlight && marking)
      take(event.shiftKey ? nextHeld(inHand) : 'highlight');
    else if (key === PDF_TOOL_KEYS.drawing && marking) {
      if (event.shiftKey) shapeTools.cycle();
      else pickTool('drawing');
    } else if (key === PDF_TOOL_KEYS.text && marking) {
      if (event.shiftKey) typedTools.cycle();
      else pickTool(typedTools.pick);
    } else if (key === PDF_TOOL_KEYS.stamp && marking && !event.shiftKey) pickTool('stamp');
    else if (key === PDF_TOOL_KEYS.note && marking && !event.shiftKey) pickTool('note');
    else if (key === PDF_TOOL_KEYS.cloud && marking && !event.shiftKey) pickTool('cloud');
    else if (key === PDF_TOOL_KEYS.redact && event.shiftKey && marking && redacting)
      redaction.take();
    else if (key === PDF_TOOL_KEYS.sign && marking && !event.shiftKey) {
      if (!signTool.takeByKey()) return false;
    } else if (key === PDF_TOOL_KEYS.hand && !event.shiftKey && ready && pointer !== 'hand')
      takePointer('hand');
    else if (key === PDF_TOOL_KEYS.zoom && !event.shiftKey && ready && pointer !== 'zoom')
      takePointer('zoom');
    else if ((key === PDF_TOOL_KEYS.select || key === 'escape') && (inHand !== 'select' || pointer))
      pickTool('select');
    else return false;
    event.preventDefault();
    return true;
  };

  return {
    inHand,
    // The Hand, the Zoom tool or the snapshot tool in hand: the pages then move, zoom or are copied under a drag
    // (usePdfHandPan.ts, usePdfZoomArea.ts, usePdfSnapshot.ts); null with any other tool.
    pointer,
    pickTool,
    // Takes a pointer tool in hand, the mark tool in hand put down: Edit > Take a snapshot's (usePdfSnapshot.ts).
    takePointer,
    make,
    // What marks the area a drag begun on no text spans, with Highlight or Mark for redaction in hand; null with any other.
    areas: inHand === 'redaction' ? redaction.areas : areaHighlight,
    ink,
    shaping,
    typing: typed.typing,
    stamping: stampTool.stamping ?? signTool.stamping ?? pinnedTool.stamping ?? fillTool.stamping,
    customStampDialog: stampTool.customStampDialog,
    manageStampsDialog: stampTool.manageStampsDialog,
    signatureDialog: signTool.dialog,
    manageSignaturesDialog: signTool.manageDialog,
    erasing,
    actions,
    // The tool in hand's line (marks.md "A tool's line"), over the selected marks' restyle of the same items.
    lineActions: line.actions,
    lookFontSize: line.fontSize,
    lookFontFamily: line.fontFamily,
    choices,
    colours,
    onKey,
  };
}
