'use client';

// One PDF page on the surface (docs/specs/035-pdf-documents/reading-surface.md "The pages"; marks.md "Making a
// mark"): a box of the page's true size from the first frame, the engine's picture of it once it is near view, and
// LiveDoc's marks drawn over that picture from the live changes. The file's own marks are in the picture. Nothing of
// the file reaches the page as markup: pixels, and geometry LiveDoc draws itself.
import { noteOpenedContentDrawn } from '@/lib/open-path/opened-content';
import {
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type MouseEvent,
  type PointerEvent,
} from 'react';
import {
  Mark as Marks,
  PageReading,
  PageView,
  PDF_MARK_OUTLINE_PX,
  PDF_GUIDE_SNAP_PX,
  PDF_MARK_REACH_PX,
  PDF_ROTATE_HANDLE_GAP_PX,
  PDF_SNAP_PX,
  type LinkTarget,
  type PageLink,
  type Mark,
  type PageInfo,
  type PageName,
  type PagePoint,
  type PageTurns,
  type PdfEngine,
  type Quad,
  type TextSelection,
  type TextSpan,
} from '@livedoc/pdf-documents';
import type { PdfChangeableMarks } from '@/lib/pdf-document/pdf-changeable-marks';
import type { PdfPageDrawer } from '@/lib/pdf-document/pdf-page-drawer';
import { PdfMarkHandles } from './PdfMarkHandles';
import { PdfRotateHandle } from './PdfRotateHandle';
import { PdfMarksOverlay, type PdfMarkReshaping } from './PdfMarksOverlay';
import { keyResize } from '@/lib/pdf-document/pdf-mark-handles';
import { linkBox, PdfPageLinks, percentStyle } from './PdfPageLinks';
import { PdfPeerHolds, peerFieldBoxesOf } from './PdfPeerHolds';
import { PdfPageVersionChanges } from './PdfPageVersionChanges';
import { PdfVersionChangesContext } from '@/lib/pdf-document/pdf-version-changes';
import { PdfPageFields } from './PdfPageFields';
import { PdfPageFieldBuilding } from './PdfPageFieldBuilding';
import type { PdfPageFilling } from '@/lib/pdf-document/usePdfFieldFilling';
import type {
  PdfPeerField,
  PdfPeerHold,
  PdfPeerText,
  PdfPeerTyping,
} from '@/lib/pdf-document/pdf-presence-held';
import { usePdfPeerTexts } from '@/lib/pdf-document/usePdfPeerTexts';
import type { PdfPeerDraft } from '@/lib/pdf-document/pdf-draft-store';
import { PdfPageReading, pageRegionName } from './PdfPageReading';
import { PdfPageTiles, type PdfTileSource } from './PdfPageTiles';
import { PdfView } from '@/lib/pdf-document/pdf-view';
import type { PdfTextGesture } from '@/lib/pdf-document/usePdfTextSelection';
import type { PdfFindTints } from '@/lib/pdf-document/usePdfFind';
import type { PdfPageTexts } from '@/lib/pdf-document/pdf-page-texts';
import { usePdfPageFingers } from '@/lib/pdf-document/usePdfPageFingers';
import { PdfSelectionHandles } from './PdfSelectionHandles';
import { PdfSnapLines } from './PdfSnapLines';
import type { PdfPageTap } from '@/lib/pdf-document/usePdfColumnZoom';

import type { PdfPageInk, PdfPageTool } from '@/lib/pdf-document/usePdfMarkTools';
import { usePdfPageDraft } from '@/lib/pdf-document/usePdfPageDraft';
import { usePdfPageTextMark } from '@/lib/pdf-document/usePdfPageTextMark';
import type { PdfPageShaping } from '@/lib/pdf-document/usePdfPageShape';
import type { PdfPageStamping } from '@/lib/pdf-document/usePdfStampTool';
import type { PdfPageErasing } from '@/lib/pdf-document/usePdfErase';
import { usePdfPageErase } from '@/lib/pdf-document/usePdfPageErase';
import { pageBoxOf } from '@/lib/pdf-document/pdf-typed';
import type { PdfPageTyping as Typing } from '@/lib/pdf-document/usePdfTyping';
import { screenBoxOf } from '@/lib/pdf-document/pdf-shape';
import { PdfPageTyping } from './PdfPageTyping';
import { PdfPageMarks } from './PdfPageMarks';
import { PdfPageThreadCounts } from './PdfPageThreadCounts';
import { pressedMark, type PdfPageThreads } from '@/lib/pdf-document/pdf-page-threads';
import { usePdfPageBoxing } from '@/lib/pdf-document/usePdfPageBoxing';
import type { PdfPageChoosing } from '@/lib/pdf-document/usePdfMarkSelection';
import { usePdfPageMarkPress } from '@/lib/pdf-document/usePdfPageMarkPress';
import type { PdfPageKeyPlacing } from '@/lib/pdf-document/usePdfKeyPlacing';
import { usePdfPageKeyPlacing } from '@/lib/pdf-document/usePdfPageKeyPlacing';
import { PdfPageSignatureFields } from './PdfPageSignatureFields';
import { PdfPageSignedFields } from './PdfPageSignedFields';
import { usePdfPageFields } from '@/lib/pdf-document/usePdfPageFields';
import { usePdfPageLinks } from '@/lib/pdf-document/usePdfPageLinks';
import { usePdfPagePicture } from '@/lib/pdf-document/usePdfPagePicture';
import { useWithinHas, type WithinStore } from '@/lib/pdf-document/useWithin';
import { PdfPageRefused } from './PdfPageRefused';
import type { PdfTextEdits } from '@/lib/pdf-document/usePdfTextEdits';
import type { PdfObjectEdits } from '@/lib/pdf-document/usePdfObjectEdits';
import { PdfPageTextEditing } from './PdfPageTextEditing';
import { PdfPageObjects } from './PdfPageObjects';
import { PdfPageLinkTool } from './PdfPageLinkTool';
import { PdfPageLinkLooks } from './PdfPageLinkLooks';
import type { PdfAddedLink } from '@/lib/pdf-document/usePdfLinkEdits';
import type { PdfPageLinking } from '@/lib/pdf-document/usePdfLinkTool';
import type { PdfBuiltFieldEntry, PdfPageBuilding } from '@/lib/pdf-document/usePdfFieldBuilding';
import type { PdfPageCropping } from '@/lib/pdf-document/usePdfPageCrops';
import { PdfPageCropTool } from './PdfPageCropTool';
import { PdfRedactionApplied } from './PdfRedactionApplied';
import { usePdfRedactionHover } from '@/lib/pdf-document/usePdfRedactionHover';
import type { PdfAreaMarking } from '@/lib/pdf-document/pdf-area-highlight';

// `by`: the drawer that drew it. A replaced stored file comes with another, and the page is then drawn again,
// its picture staying until the new one arrives (live-editing-and-storage.md "Replacing the stored file").

/** No collaborator in a field of the page. */
const NO_PEER_FIELDS: readonly PdfPeerField[] = [];
/** No link added to the page. */
const NO_ADDED_LINKS: readonly PdfAddedLink[] = [];
/** None of the file's links deleted. */
const NO_REMOVED_LINKS: ReadonlySet<string> = new Set();
/** Nobody typing in a text box of the page. */
const NO_PEER_TYPING: readonly PdfPeerTyping[] = [];
const NO_SPANS: readonly TextSpan[] = [];

/**
 * A page held near view: drawn, read, marked and edited (reading-surface.md "The pages"). A page far from view is
 * its slot alone (PdfPageSlot.tsx), so a long file holds one of these for the few pages around the view.
 */
export function PdfHeldPage({
  index,
  count,
  page,
  cssPerPoint,
  left,
  top,
  turns,
  tiles,
  near,
  holding,
  engine,
  drawer,
  marks: changeable,
  onFileMarks,
  tool,
  onMark,
  areas = null,
  ink,
  shaping,
  typing,
  stamping,
  erasing,
  selected,
  selectedSpans = NO_SPANS,
  caret = null,
  handles,
  chosen,
  choosing,
  onText,
  texts,
  linkName,
  onFollow,
  found,
  onDoubleTap,
  register,
  holds,
  peerTexts,
  peerFields = NO_PEER_FIELDS,
  peerTyping = NO_PEER_TYPING,
  peerDrafts,
  threads = null,
  filling = null,
  keyPlacing = null,
  editing = false,
  textEdits = null,
  everyDrawn = 0,
  objectEdits = null,
  addedLinks = NO_ADDED_LINKS,
  removedLinks = NO_REMOVED_LINKS,
  linking = null,
  cropping = null,
  building = null,
}: {
  index: number;
  count: number;
  page: PageInfo;
  // CSS pixels a point, at the zoom shown.
  cssPerPoint: number;
  // Where the page lies in the pages' layout, in CSS pixels (pdf-page-layout.ts).
  left: number;
  top: number;
  // Rotate view's turn, in quarters clockwise: the engine draws the page turned.
  turns: PageTurns;
  // What its sharp tiles are drawn with (reading-surface.md "The pages").
  tiles: PdfTileSource;
  // The pages near view, whose pictures are drawn, and those held, whose pictures are kept though they left view:
  // read by the page itself, so the pages around it never render again as it comes and goes (useWithin.ts).
  near: WithinStore;
  holding: WithinStore;
  engine: Pick<
    PdfEngine,
    'selectText' | 'fileMarks' | 'links' | 'fields' | 'pageTextBoxes' | 'layTextBox' | 'pageObjects'
  >;
  drawer: PdfPageDrawer;
  // The marks a person may change on the page: LiveDoc's, and the file's own its picture draws (marks.md "Changing a
  // mark").
  marks: PdfChangeableMarks;
  // The file's own marks of the page as LiveDoc reads them, each time the page is drawn.
  onFileMarks: (page: PageName, marks: readonly Mark[]) => void;
  tool: PdfPageTool;
  // A drag across the page's text with a text tool in hand: the text it covered, to mark.
  onMark: (index: number, selection: TextSelection) => void;
  // What marks the area a drag begun on no text spans, with Highlight or Mark for redaction in hand; null with any other.
  areas?: PdfAreaMarking | null;
  // The Drawing tool's look and where its strokes go; null while another tool is in hand.
  ink: PdfPageInk | null;
  // A shape tool's kind and look and where its lines and shapes go; null while another tool is in hand.
  shaping: PdfPageShaping | null;
  // Where the Stamp tool's presses go; null while another tool is in hand.
  stamping: PdfPageStamping | null;
  // Where Erase's drags go; null while another tool is in hand.
  erasing: PdfPageErasing | null;
  // The Text or the Callout tool's look and where its marks go; null while another tool is in hand.
  typing: Typing | null;
  // The text selected on this page, and where a press, a drag or presses in a row go while Select is in hand.
  selected: readonly Quad[];
  // The same selection as spans of the page's text, for the accessible tree to mark (accessibility.md).
  selectedSpans?: readonly TextSpan[];
  // The text caret placed by keyboard on this page; null where it is not here.
  caret?: Quad | null;
  // A finger made the selection: it has handles (reading-surface.md "Phone and tablet").
  handles: boolean;
  // The marks selected on this page, and where a press on a mark goes; null while marks may not be changed
  // (marks.md "Changing a mark").
  chosen: readonly string[];
  choosing: PdfPageChoosing | null;
  onText: (index: number, gesture: PdfTextGesture) => void;
  // The pages' text, read to assistive technology while the page is near view (accessibility.md).
  texts: PdfPageTexts | null;
  // What a link of the page is called, and where a press on one goes (reading-surface.md "Following a link").
  linkName: (target: LinkTarget) => string;
  onFollow: (target: LinkTarget) => void;
  // Find's results on this page, tinted.
  found: PdfFindTints | null;
  // Where a finger's double tap goes while Select is in hand (reading-surface.md "Phone and tablet").
  onDoubleTap: (index: number, tap: PdfPageTap) => void;
  // Hands the page's box to whoever watches which pages are near view.
  register: (index: number, element: HTMLElement | null) => void;
  // The marks of the page collaborators hold, outlined in their colours (live-editing-and-storage.md "Presence").
  holds: readonly PdfPeerHold[];
  // Collaborators' text selections on the page, tinted in their colours.
  peerTexts: readonly PdfPeerText[];
  // The collaborators in a field of this page, by its place in the page's tab order (fields.md "Together").
  peerFields?: readonly PdfPeerField[];
  // The collaborators typing in a text box of this page (editing-text.md "Together").
  peerTyping?: readonly PdfPeerTyping[];
  // Collaborators' Drawing strokes on the page as they are drawn.
  peerDrafts: readonly PdfPeerDraft[];
  // The threads on this page's marks: their counts, the one selected, and how a press opens one (comments.md).
  threads?: PdfPageThreads | null;
  // The values filled in the file's fields, and how a field on this page sends one (fields.md "Filling").
  filling?: PdfPageFilling | null;
  // Placing by keyboard (accessibility.md "Keyboard alone"): this page's placer and the mark it focuses.
  keyPlacing?: PdfPageKeyPlacing | null;
  // The person is in Editing: the page's text shows as text boxes (editing-text.md "Text boxes"), typed in as
  // `textEdits` holds, which draw into the page in every mode.
  editing?: boolean;
  textEdits?: PdfTextEdits | null;
  // How many times every page was drawn again: the header and footer sets changed (document-tools.md "A set").
  everyDrawn?: number;
  // The pictures and shapes placed and deleted, drawn in every mode; reached with the Object tool in Editing
  // (objects.md "Selecting").
  objectEdits?: PdfObjectEdits | null;
  // The links added in Editing, shown and followed as the file's own in every mode (objects.md "Links").
  addedLinks?: readonly PdfAddedLink[];
  // The file's own links deleted in Editing, by name: neither shown nor followed.
  removedLinks?: ReadonlySet<string>;
  // The Link tool, and where its rectangles and presses go; null where it is not offered.
  linking?: PdfPageLinking | null;
  // The Crop tool, and where its boxes go; null where it is not offered.
  cropping?: PdfPageCropping | null;
  // Field building, and where its fields go; null while it is off (building-fields.md "The field tools").
  building?: PdfPageBuilding | null;
}) {
  const wanted = useWithinHas(near, index);
  const held = useWithinHas(holding, index);
  // The mark being typed is its box's while it is typed (live-editing-and-storage.md "A mark as it is made").
  const typingId = typing?.id ?? null;
  const marks = useMemo(
    () => (typingId ? changeable.marks.filter((mark) => mark.id !== typingId) : changeable.marks),
    [changeable.marks, typingId],
  );
  // The page's box: where a finger's points are read against.
  const [box, setBox] = useState<HTMLElement | null>(null);
  const attach = useCallback(
    (element: HTMLElement | null) => {
      register(index, element);
      setBox(element);
    },
    [register, index],
  );
  // objects.md "Selecting": the page's pictures and shapes are reached with the Object tool in hand, in Editing.
  const objectTool = objectEdits?.tool ?? null;
  const objectToolInHand = useSyncExternalStore(
    objectTool?.subscribe ?? NO_SUBSCRIBE,
    objectTool?.inHand ?? NOT_IN_HAND,
    NOT_IN_HAND,
  );
  // Its picture, drawn again at once for its text typed in and its objects placed (editing-text.md "Typing").
  const { canvas, drawn, failed, tryAgain } = usePdfPagePicture({
    ...{ index, page, cssPerPoint, turns, wanted, held, drawer, engine, onFileMarks },
    drawing:
      (textEdits?.drawings.get(index) ?? 0) + (objectEdits?.drawings.get(index) ?? 0) + everyDrawn,
  });
  const drawnBy = drawn?.by ?? null;
  // A page is drawn: what is fetched ahead may come now (lib/open-path/opened-content.ts).
  useEffect(() => {
    if (drawnBy) noteOpenedContentDrawn('pdf');
  }, [drawnBy]);
  const readLinks = usePdfPageLinks(engine, index, drawnBy);
  const fileLinks = useMemo(
    () =>
      readLinks && removedLinks.size > 0
        ? readLinks.filter((link) => link.id === null || !removedLinks.has(link.id))
        : readLinks,
    [readLinks, removedLinks],
  );
  const links = useMemo(
    () =>
      fileLinks && addedLinks.length > 0
        ? [
            ...fileLinks,
            ...addedLinks.map(({ name, rect, target, look, locked }) => ({
              ...{ id: name, rect, target },
              ...{ look: look ?? null, locked: locked === true, drawn: false },
            })),
          ]
        : fileLinks,
    [fileLinks, addedLinks],
  );
  const linkTool = linking?.tool ?? null;
  const linkToolInHand = useSyncExternalStore(
    linkTool?.subscribe ?? NO_SUBSCRIBE,
    linkTool?.inHand ?? NOT_IN_HAND,
    NOT_IN_HAND,
  );
  const cropToolInHand = useSyncExternalStore(
    cropping?.tool.subscribe ?? NO_SUBSCRIBE,
    cropping?.tool.inHand ?? NOT_IN_HAND,
    NOT_IN_HAND,
  );
  // What a version changed, drawn over its pages in version history (version-history.md "Show changes").
  const versionChanges = useContext(PdfVersionChangesContext);
  // The page's fields, for filling, for the visible signatures' buttons (signing.md "The page button"), and for a
  // version's fields changed.
  const pageFields = usePdfPageFields(
    engine,
    index,
    drawnBy,
    filling !== null || building !== null || (versionChanges?.fields.size ?? 0) > 0,
  );
  // A text selection being dragged with Select in hand.
  const selecting = useRef(false);

  // The page as it shows: on its side for an odd turn. The matrix's view space is this size, in points.
  const shown = PdfView.sizeTurned(page, turns);
  // The picture there as it is turned now; a picture of the page turned otherwise is hidden until it is drawn again,
  // never stretched across the turned box with its marks misplaced.
  const current = drawn?.turns === turns ? drawn : null;

  // Collaborators' text selections, from the page's own text (live-editing-and-storage.md "Presence").
  const peerTextsShown = usePdfPeerTexts(index, texts, peerTexts);
  // Collaborators in a field of the page, each at the place they are in; a place the page lacks draws nothing.
  const peerFieldBoxes = useMemo(
    () => peerFieldBoxesOf(peerFields, pageFields),
    [peerFields, pageFields],
  );

  // A pointer's place on the page as the file has it (marks.md: a mark is made on the page as the file has it).
  const pointAt = (client: { x: number; y: number }): PagePoint | null => {
    if (!current || !box) return null;
    const rect = box.getBoundingClientRect();
    return PageView.toPage(current.toView, {
      x: ((client.x - rect.left) / rect.width) * shown.width,
      y: ((client.y - rect.top) / rect.height) * shown.height,
    });
  };
  const pagePoint = (event: MouseEvent<HTMLElement>): PagePoint | null =>
    pointAt({ x: event.clientX, y: event.clientY });
  // A finger's tap, double tap and long press, with Select in hand.
  const fingers = usePdfPageFingers({
    index,
    box,
    toView: tool === 'select' && current ? current.toView : null,
    shown,
    pointAt,
    onText,
    onDoubleTap,
    onTap: (at) => markPress.tap(at),
  });

  // The page as the file has it, in page space; null before it is drawn.
  const pageBox = () => (current ? pageBoxOf(current.toView, shown) : null);
  // The page as it reads, turned as its file turns it (marks.md "On a page the file turns"): where marks are made.
  const reading = () =>
    current ? PageReading.of(pageBoxOf(current.toView, shown), page.rotation) : null;
  // Enter's placing at the page's centre, and the Sign tool's signature fields as controls.
  const keyed = usePdfPageKeyPlacing({
    index,
    keys: keyPlacing,
    tool,
    typing: typing !== null,
    stamping,
    reading,
    box,
    marks,
    drawn: current !== null,
  });
  // A stroke of the Drawing tool, or a line or shape of a shape tool, while one is in hand.
  const inking = usePdfPageDraft({
    index,
    ink: current ? ink : null,
    shaping: current ? shaping : null,
    stamping: current ? stamping : null,
    pointAt,
    reading,
    box,
    snapReach: PDF_SNAP_PX / cssPerPoint,
  });
  const textMark = usePdfPageTextMark({ index, engine, onMark, texts, areas });
  // An Area highlight as it is dragged, in the Highlight tool's look (marks.md "Kinds").
  const areaDraft =
    areas?.look && textMark.areaPreview
      ? { shape: { kind: 'area', rect: textMark.areaPreview } as const, ...areas.look }
      : null;
  // redaction-and-protection.md "A redaction mark": the one hovered drawn as it will look applied.
  const redactionHover = usePdfRedactionHover(marks);
  // A press on a mark with Select in hand: selected, dragged, or a drag from a text mark handed to the text.
  // A press reaches only the marks this session may change; one on another's falls to the text beneath.
  const pressable = useMemo(
    () => (choosing ? marks.filter(choosing.mayChange) : marks),
    [marks, choosing],
  );
  // Erase's drag across the Drawings this session may change (marks.md "Changing a mark": Erase).
  const erase = usePdfPageErase({
    index,
    erasing: current ? erasing : null,
    marks: pressable,
    pointAt,
  });
  const markPress = usePdfPageMarkPress({
    index,
    marks: pressable,
    chosen,
    choosing: tool === 'select' && current ? choosing : null,
    cssPerPoint,
    pointAt,
    matrix: () => current?.toView ?? null,
    pageBox,
    onTextPress: (at, shift, alt) => {
      selecting.current = true;
      onText(index, { kind: 'press', at, shift, alt });
    },
    focusMark: (id) =>
      box
        ?.querySelector<HTMLElement>(`[data-pdf-mark-control="${id}"]`)
        ?.focus({ preventScroll: true }),
  });
  // A box drawn from empty space selects the marks it touches (marks.md "Changing a mark").
  const boxing = usePdfPageBoxing({
    index,
    texts,
    marks: pressable,
    choosing: tool === 'select' && current ? choosing : null,
    pointAt,
    focusMark: (id) =>
      box
        ?.querySelector<HTMLElement>(`[data-pdf-mark-control="${id}"]`)
        ?.focus({ preventScroll: true }),
  });
  // One selected mark has handles; the mark as a handle's drag has it, while it lasts (marks.md "Changing a mark").
  const [reshaping, setReshaping] = useState<PdfMarkReshaping | null>(null);
  const sizing = tool === 'select' && current && choosing && chosen.length === 1 ? choosing : null;
  const sized = sizing ? marks.find((mark) => mark.id === chosen[0]) : undefined;
  // A point of the window in view space.
  const viewAt = (client: { x: number; y: number }): PagePoint | null => {
    const rect = box?.getBoundingClientRect();
    return rect
      ? {
          x: ((client.x - rect.left) / rect.width) * shown.width,
          y: ((client.y - rect.top) / rect.height) * shown.height,
        }
      : null;
  };
  // ⌥ with an arrow key on a mark's control: the mark resized from its right or foot as it shows.
  const resizeBy = (id: string, step: PagePoint) => {
    const mark = marks.find((each) => each.id === id);
    const page = pageBox();
    const place = mark && current && page ? keyResize(mark, current.toView, step, page) : null;
    if (place) choosing?.reshape(index, id, place);
  };
  // A drag across text marks it with a text tool in hand: not with a drawing, shape or typing tool.
  const marking =
    tool !== 'select' && !inking.active && !erase.active && !typing && current !== null;
  // "Selecting text": a mouse or a pen selects with Select in hand; a finger scrolls.
  const selectingText = (event: PointerEvent<HTMLElement>) =>
    tool === 'select' && event.button === 0 && event.pointerType !== 'touch';
  // A Note or an Insert text being written on this page: its glyph where it will be placed, in its first look
  // (marks.md "Making a mark").
  const placedGhost = threads?.placed && threads.placed.page === index ? threads.placed : null;
  const onPointerDown = (event: PointerEvent<HTMLElement>) => {
    fingers.down(event);
    if (erase.down(event) || inking.down(event)) return;
    // A press on a mark opens its thread for anyone who reads, or its draft for one who comments; a press on none lets
    // an untyped draft go. What the press does besides goes on.
    if (threads && selectingText(event)) {
      const at = pagePoint(event);
      const reach = PDF_MARK_REACH_PX / cssPerPoint;
      const hit = at && pressedMark(marks, threads.counts, threads.commenting, at, reach);
      threads.press(hit ? hit.id : null);
    }
    if (markPress.down(event)) return;
    if (selectingText(event)) {
      const at = pagePoint(event);
      if (!at) return;
      event.currentTarget.setPointerCapture(event.pointerId);
      selecting.current = true;
      boxing.down(event, at);
      return onText(index, { kind: 'press', at, shift: event.shiftKey, alt: event.altKey });
    }
    if (!marking || event.button !== 0) return;
    const from = pagePoint(event);
    if (!from) return;
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    textMark.begin(from);
  };
  const onPointerMove = (event: PointerEvent<HTMLElement>) => {
    redactionHover.move(pagePoint(event));
    if (erase.move(event) || inking.move(event) || markPress.move(event) || boxing.move(event))
      return;
    const at = selecting.current ? pagePoint(event) : null;
    if (at) return onText(index, { kind: 'drag', at });
    const to = textMark.dragging() ? pagePoint(event) : null;
    if (to) textMark.move(to);
  };
  // Two presses in a row select a word, three a line; a finger's zoom instead.
  const onClick = (event: MouseEvent<HTMLElement>) => {
    if (inking.presses(event.detail)) return;
    const pressing = tool === 'select' && event.detail >= 2 && !fingers.byFinger();
    const at = pressing ? pagePoint(event) : null;
    if (at) onText(index, { kind: 'presses', at, count: event.detail });
  };
  const endDrag = (event: PointerEvent<HTMLElement>, make: boolean) => {
    selecting.current = false;
    textMark.end(make && textMark.dragging() ? pagePoint(event) : null);
  };

  const matrix = current?.toView;
  // Enter on a mark's control opens its thread as a press does: any mark for one who comments, else one with a thread.
  const openThread = threads
    ? (id: string) => {
        if (!threads.commenting && !threads.counts.has(id)) return false;
        threads.press(id);
        return true;
      }
    : null;
  return (
    <div
      ref={attach}
      role="region"
      aria-label={pageRegionName(index, count, page.label)}
      data-pdf-page={index + 1}
      data-pdf-page-name={page.name}
      data-pdf-page-drawn={drawn ? 'true' : 'false'}
      data-pdf-page-turns={drawn?.turns ?? ''}
      data-pdf-file-marks={drawn?.fileMarks.join(' ') ?? ''}
      className={`absolute bg-(--pdf-paper) shadow-sm outline outline-1 outline-(--office-line) select-none ${
        marking
          ? 'cursor-text touch-none'
          : inking.active || erase.active
            ? 'cursor-crosshair touch-none'
            : markPress.over === 'movable' || markPress.moving
              ? 'cursor-move'
              : markPress.over === 'text'
                ? 'cursor-default'
                : tool === 'select' && current
                  ? 'cursor-text'
                  : ''
      }`}
      style={{ left, top, width: shown.width * cssPerPoint, height: shown.height * cssPerPoint }}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={(event) => {
        fingers.up(event);
        if (erase.up(event, true) || inking.up(event, true) || markPress.up(event)) return;
        boxing.up(event);
        endDrag(event, true);
      }}
      onPointerCancel={(event) => {
        fingers.cancel(event);
        if (erase.up(event, false) || inking.up(event, false) || markPress.cancel()) return;
        boxing.cancel();
        endDrag(event, false);
      }}
      onClick={onClick}
      onPointerLeave={() => redactionHover.move(null)}
    >
      <canvas
        ref={canvas}
        aria-hidden="true"
        className={`block h-full w-full ${drawn && !current ? 'invisible' : ''}`}
      />
      <PdfPageReading
        index={index}
        name={page.name}
        texts={texts}
        wanted={wanted}
        selected={selectedSpans}
        found={found?.spans ?? null}
      />
      {current && wanted ? (
        <PdfPageTiles
          index={index}
          width={shown.width}
          height={shown.height}
          cssPerPoint={cssPerPoint}
          turns={turns}
          pictureScale={current.scale}
          changes={current.changes}
          box={{
            left,
            top,
            width: shown.width * cssPerPoint,
            height: shown.height * cssPerPoint,
          }}
          source={tiles}
        />
      ) : null}
      {matrix && textEdits ? (
        <PdfPageTextEditing
          {...{ engine, index, matrix }}
          // Mark for redaction in hand, a drag across text marks it: the text boxes stand aside.
          editing={editing && tool !== 'redaction'}
          drawn={drawnBy !== null}
          edits={textEdits}
          width={shown.width}
          height={shown.height}
          gap={PDF_ROTATE_HANDLE_GAP_PX / cssPerPoint}
          peerTyping={peerTyping}
        />
      ) : null}
      {matrix && objectEdits && editing && objectToolInHand ? (
        <PdfPageObjects
          {...{ engine, index, matrix }}
          edits={objectEdits}
          width={shown.width}
          height={shown.height}
          gap={PDF_ROTATE_HANDLE_GAP_PX / cssPerPoint}
          reach={PDF_MARK_REACH_PX / cssPerPoint}
          snap={PDF_GUIDE_SNAP_PX / cssPerPoint}
          drawnBy={drawnBy}
        />
      ) : null}
      {matrix ? (
        <PdfMarksOverlay
          matrix={matrix}
          width={shown.width}
          height={shown.height}
          marks={marks}
          fileOwn={changeable.fileOwn}
          preview={textMark.preview}
          draft={inking.draft ?? areaDraft ?? placedGhost}
          erased={erase.gone}
          selected={selected}
          caret={caret}
          found={found}
          chosen={chosen}
          outline={PDF_MARK_OUTLINE_PX / cssPerPoint}
          moving={markPress.moving}
          reshaping={reshaping}
          peerDrafts={peerDrafts}
        />
      ) : null}
      {matrix ? (
        <PdfSnapLines
          lines={inking.snapped}
          matrix={matrix}
          width={shown.width}
          height={shown.height}
        />
      ) : null}
      {matrix && versionChanges ? (
        <PdfPageVersionChanges
          shown={versionChanges}
          {...{ engine, index, matrix, marks }}
          name={page.name}
          width={shown.width}
          height={shown.height}
          fields={pageFields}
          drawn={drawnBy !== null}
          claims={textEdits?.claims.get(index)}
        />
      ) : null}
      {matrix && (holds.length > 0 || peerTextsShown.length > 0 || peerFieldBoxes.length > 0) ? (
        <PdfPeerHolds
          holds={holds}
          texts={peerTextsShown}
          fields={peerFieldBoxes}
          matrix={matrix}
          width={shown.width}
          height={shown.height}
          gap={PDF_MARK_OUTLINE_PX / cssPerPoint}
          target={box}
          pointAt={pointAt}
        />
      ) : null}
      {matrix ? (
        <PdfPageMarks
          index={index}
          matrix={matrix}
          width={shown.width}
          height={shown.height}
          marks={marks}
          chosen={chosen}
          choosing={tool === 'select' ? choosing : null}
          onNudge={markPress.nudge}
          onResize={resizeBy}
          threads={threads?.comments}
          onOpen={openThread}
        />
      ) : null}
      {matrix && tool === 'sign' && stamping && pageFields ? (
        <PdfPageSignatureFields
          matrix={matrix}
          width={shown.width}
          height={shown.height}
          fields={pageFields}
          onSign={keyed.signInField}
        />
      ) : null}
      {matrix && pageFields ? (
        <PdfPageSignedFields
          matrix={matrix}
          width={shown.width}
          height={shown.height}
          fields={pageFields}
          pressable={tool === 'select'}
        />
      ) : null}
      {matrix && threads && threads.counts.size > 0 ? (
        <PdfPageThreadCounts
          matrix={matrix}
          width={shown.width}
          height={shown.height}
          marks={marks}
          counts={threads.counts}
          selected={threads.selected}
        />
      ) : null}
      {matrix && redactionHover.hovered ? (
        <PdfRedactionApplied
          matrix={matrix}
          width={shown.width}
          height={shown.height}
          mark={redactionHover.hovered}
        />
      ) : null}
      {matrix && textMark.areaPreview && !areaDraft ? (
        <div
          aria-hidden
          data-pdf-redaction-area
          className="pointer-events-none absolute border border-dashed border-(--office-focus)"
          style={percentStyle(linkBox(matrix, textMark.areaPreview, shown.width, shown.height))}
        />
      ) : null}
      {matrix && boxing.box ? (
        <div
          aria-hidden
          data-pdf-mark-box
          className="pointer-events-none absolute border border-dashed border-(--office-focus)"
          style={percentStyle(linkBox(matrix, boxing.box, shown.width, shown.height))}
        />
      ) : null}
      {matrix && sizing && sized && !markPress.moving && !reshaping?.turning ? (
        <PdfMarkHandles
          key={sized.id}
          mark={sized}
          matrix={matrix}
          width={shown.width}
          height={shown.height}
          toView={viewAt}
          pageBox={pageBox}
          onPreview={(place) => setReshaping(place ? { id: sized.id, place } : null)}
          onReshape={(place) => sizing.reshape(index, sized.id, place)}
        />
      ) : null}
      {matrix && sizing && sized && !markPress.moving && Marks.turns(sized) ? (
        <PdfRotateHandle
          key={`rotate ${sized.id}`}
          mark={sized}
          matrix={matrix}
          width={shown.width}
          height={shown.height}
          gap={PDF_ROTATE_HANDLE_GAP_PX / cssPerPoint}
          toView={viewAt}
          pageBox={pageBox}
          onPreview={(place) => setReshaping(place ? { id: sized.id, place, turning: true } : null)}
          onTurn={(to) => {
            const page = pageBox();
            if (page) sizing.turn(index, sized.id, to, page);
          }}
        />
      ) : null}
      {matrix && typing ? (
        <PdfPageTyping
          key={typing.kind}
          index={index}
          typing={typing}
          matrix={matrix}
          turn={page.rotation}
          shown={shown}
          cssPerPoint={cssPerPoint}
          pointAt={pointAt}
          screenBox={() => screenBoxOf(box)}
          opener={keyed.opener}
        />
      ) : null}
      {matrix && handles ? (
        <PdfSelectionHandles
          matrix={matrix}
          width={shown.width}
          height={shown.height}
          quads={selected}
          onDrag={(end, client) => {
            const at = pointAt(client);
            if (at) onText(index, { kind: 'handle', end, at });
          }}
        />
      ) : null}
      {matrix && links ? (
        // The visible links, in every mode (objects.md "Links": Drawn).
        <PdfPageLinkLooks matrix={matrix} width={shown.width} height={shown.height} links={links} />
      ) : null}
      {matrix && linking && editing && linkToolInHand ? (
        <PdfPageLinkTool
          matrix={matrix}
          width={shown.width}
          height={shown.height}
          fileLinks={fileLinks ?? NO_FILE_LINKS}
          added={addedLinks}
          nameOf={linkName}
          onDraw={(rect, anchor) => linking.onDraw(index, rect, anchor)}
          onEdit={(pressed, anchor) => linking.onEdit(index, pressed, anchor)}
          selected={linking.selected?.index === index ? linking.selected.key : null}
          onPlace={(pressed, rect, change) => linking.onPlace(index, pressed, rect, change)}
          onRemove={(pressed) => linking.onRemove(index, pressed)}
        />
      ) : matrix && tool === 'select' && links ? (
        <PdfPageLinks
          matrix={matrix}
          width={shown.width}
          height={shown.height}
          links={links}
          nameOf={linkName}
          onFollow={onFollow}
        />
      ) : null}
      {matrix && cropping && editing && cropToolInHand ? (
        <PdfPageCropTool
          matrix={matrix}
          width={shown.width}
          height={shown.height}
          onDraw={(box) => cropping.onDraw(index, box)}
        />
      ) : null}
      {/* While building, a field is its box: the page's fields are not filled under it (building-fields.md). */}
      {matrix && building && editing ? (
        <PdfPageFieldBuilding
          index={index}
          page={page.name}
          matrix={matrix}
          width={shown.width}
          height={shown.height}
          fields={pageFields}
          built={building.built.get(page.name) ?? NO_BUILT}
          building={building}
        />
      ) : null}
      {matrix && filling && !(building && editing) && pageFields && pageFields.length > 0 ? (
        <PdfPageFields
          index={index}
          matrix={matrix}
          width={shown.width}
          height={shown.height}
          cssPerPoint={cssPerPoint}
          fields={pageFields}
          filling={filling}
        />
      ) : null}
      {failed ? <PdfPageRefused onTryAgain={tryAgain} /> : null}
    </div>
  );
}

/** A page with no field built on it. */
const NO_BUILT: readonly PdfBuiltFieldEntry[] = [];

/** A page whose links are not read yet. */
const NO_FILE_LINKS: readonly PageLink[] = [];

// No Object tool to watch: never in hand.
const NO_SUBSCRIBE = () => () => {};
const NOT_IN_HAND = () => false;

/** What a page is handed. */
export type PdfPageProps = Parameters<typeof PdfHeldPage>[0];
