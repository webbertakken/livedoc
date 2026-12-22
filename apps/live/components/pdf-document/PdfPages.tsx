'use client';

// The pages of a PDF document (docs/specs/035-pdf-documents/reading-surface.md "The pages"): every page laid out where
// the person's view puts it (usePdfView.ts, pdf-page-layout.ts), a box of its true size read before anything is
// drawn, so the scrollbar is true from the first frame; only pages near view hold a picture, and a page far from view
// lets its picture go.
import { useCallback, useMemo, useRef, useSyncExternalStore, type KeyboardEvent } from 'react';
import {
  NamedPlace,
  type LinkTarget,
  type PageInfo,
  type PageTurns,
  type PdfEngine,
  type Quad,
  type TextSelection,
  type TextSpan,
} from '@livedoc/pdf-documents';
import { pdfLinkName } from '@/lib/pdf-document/pdf-link';
import { CSS_PER_POINT, type PdfPageLayout } from '@/lib/pdf-document/pdf-page-layout';
import {
  changeableOnPage,
  type PdfChangeableByPage,
  type PdfChangeableStore,
} from '@/lib/pdf-document/pdf-changeable-marks';

const NO_PAGES_MARKS: PdfChangeableByPage = new Map();
import type { PdfPageDrawer } from '@/lib/pdf-document/pdf-page-drawer';
import type { PdfTextEdits } from '@/lib/pdf-document/usePdfTextEdits';
import type { PdfObjectEdits } from '@/lib/pdf-document/usePdfObjectEdits';
import type { PdfLinkEdits } from '@/lib/pdf-document/usePdfLinkEdits';
import type { PdfPageLinking } from '@/lib/pdf-document/usePdfLinkTool';
import type { PdfPageBuilding } from '@/lib/pdf-document/usePdfFieldBuilding';
import type { PdfPageCropping } from '@/lib/pdf-document/usePdfPageCrops';
import { PdfDevice } from '@/lib/pdf-document/pdf-device';
import { pdfTileCache } from '@/lib/pdf-document/pdf-tile-cache';
import type { PdfViewStore } from '@/lib/pdf-document/usePdfView';
import { HELD_MARGIN, NEAR_MARGIN, useWithin } from '@/lib/pdf-document/useWithin';
import type { PdfTileSource } from './PdfPageTiles';
import type { PdfHandState } from '@/lib/pdf-document/usePdfHandPan';
import type { PdfPageInk, PdfPageTool } from '@/lib/pdf-document/usePdfMarkTools';
import type { PdfPageShaping } from '@/lib/pdf-document/usePdfPageShape';
import type { PdfPageStamping } from '@/lib/pdf-document/usePdfStampTool';
import type { PdfPageErasing } from '@/lib/pdf-document/usePdfErase';
import type { PdfPageTyping } from '@/lib/pdf-document/usePdfTyping';
import { PdfPageSlot } from './PdfPageSlot';
import type {
  PdfTextCaret,
  PdfTextGesture,
  PdfTextSelected,
} from '@/lib/pdf-document/usePdfTextSelection';
import type { RedactionCovered } from '@/lib/pdf-document/pdf-redaction-mark';
import type { PdfFindTints } from '@/lib/pdf-document/usePdfFind';
import type { PdfPageTexts } from '@/lib/pdf-document/pdf-page-texts';
import type { PdfPageTap } from '@/lib/pdf-document/usePdfColumnZoom';
import type { PdfMarksChosen, PdfPageChoosing } from '@/lib/pdf-document/usePdfMarkSelection';
import {
  peerHoldsOn,
  peerFieldsOn,
  peerTextsOn,
  peerTypingOn,
  type PdfPeerField,
  type PdfPeerHold,
  type PdfPeerText,
  type PdfPeerTyping,
} from '@/lib/pdf-document/pdf-presence-held';
import type { PdfPresencePeer } from '@/lib/pdf-document/pdf-presence-store';
import type { PdfPeerDraft } from '@/lib/pdf-document/pdf-draft-store';
import type { PdfPageThreads } from '@/lib/pdf-document/pdf-page-threads';
import type { PdfPageKeyPlacing } from '@/lib/pdf-document/usePdfKeyPlacing';
import type { PdfPageFilling } from '@/lib/pdf-document/usePdfFieldFilling';

const NOTHING_SELECTED: readonly Quad[] = [];
const NO_SPANS: readonly TextSpan[] = [];
const NO_MARKS_CHOSEN: readonly string[] = [];
const NO_HOLDS: readonly PdfPeerHold[] = [];
const NO_TEXTS: readonly PdfPeerText[] = [];
const NO_PEER_FIELDS: readonly PdfPeerField[] = [];
const NO_PEER_TYPING: readonly PdfPeerTyping[] = [];
const NO_DRAFTS: readonly PdfPeerDraft[] = [];
const NO_LINK_EDITS: PdfLinkEdits = { added: new Map(), removed: new Set(), places: [] };

export function PdfPages({
  attach,
  layout,
  scale,
  turns,
  viewStore,
  sized,
  onKeyDown,
  hand = 'off',
  areaTool = null,
  marksShown = true,
  pages,
  engine,
  drawer,
  marks,
  tool,
  onMark,
  onMarkArea = null,
  ink,
  shaping,
  stamping,
  erasing,
  typing,
  selection,
  caret = null,
  chosen,
  choosing,
  onText,
  texts,
  onFollow,
  found,
  onDoubleTap,
  peers,
  drafts,
  threads = null,
  filling = null,
  keyPlacing = null,
  editing = false,
  textEdits = null,
  objectEdits = null,
  everyDrawn = 0,
  linkEdits = NO_LINK_EDITS,
  linking = null,
  building = null,
  cropping = null,
}: {
  // Hands the scroller to the view that lays the pages out and scrolls them.
  attach: (element: HTMLDivElement | null) => void;
  // Where every page shown lies, at `scale` (1 is 100%).
  layout: PdfPageLayout;
  scale: number;
  // Rotate view's turn, in quarters clockwise.
  turns: PageTurns;
  // The part of the layout in view, for the pages' tiles.
  viewStore: PdfViewStore;
  // The view has a size: until it has, no page is drawn at a scale fitted to nothing.
  sized: boolean;
  // The pages' own keys (usePdfPagesInput.ts).
  onKeyDown: (event: KeyboardEvent<HTMLDivElement>) => void;
  // The Hand (usePdfHandPan.ts): off, or its cursor's open or closed hand over the pages.
  hand?: PdfHandState;
  // The tool in hand that drags a box (usePdfAreaDrag.ts): the Zoom tool or the snapshot tool, its cursor over the pages.
  areaTool?: 'zoom' | 'snapshot' | null;
  // View > Marks: hidden, no page draws a mark of LiveDoc's, nor offers one to choose (usePdfMarksShown.ts).
  marksShown?: boolean;
  pages: readonly PageInfo[];
  engine: Pick<
    PdfEngine,
    'selectText' | 'fileMarks' | 'links' | 'fields' | 'pageTextBoxes' | 'layTextBox' | 'pageObjects'
  >;
  drawer: PdfPageDrawer;
  // The marks a person may change, by page: LiveDoc's and the file's own read as each page is drawn.
  marks: PdfChangeableStore;
  tool: PdfPageTool;
  onMark: (index: number, selection: TextSelection) => void;
  // A drag begun on no text with Mark for redaction in hand: the area it spans, to mark; null with any other tool.
  onMarkArea?: ((index: number, covered: RedactionCovered) => void) | null;
  ink: PdfPageInk | null;
  // A shape tool's look and where its lines and shapes go; null while another tool is in hand.
  shaping: PdfPageShaping | null;
  stamping: PdfPageStamping | null;
  // Where Erase's drags go; null while another tool is in hand.
  erasing: PdfPageErasing | null;
  // The Text or the Callout tool's look and where its marks go; null while another tool is in hand.
  typing: PdfPageTyping | null;
  // The person's text selection, and where a page's gestures go (usePdfTextSelection.ts).
  selection: PdfTextSelected | null;
  // The text caret placed by keyboard (accessibility.md "Keyboard alone"); null where none is.
  caret?: PdfTextCaret | null;
  // The marks selected, and where a press on a mark goes (usePdfMarkSelection.ts); null while marks may not change.
  chosen: PdfMarksChosen | null;
  choosing: PdfPageChoosing | null;
  onText: (index: number, gesture: PdfTextGesture) => void;
  // The pages' text, as the selection reads it: what each page near view reads to assistive technology.
  texts: PdfPageTexts | null;
  // Where a press on a page's link goes (usePdfLinks.ts).
  onFollow: (target: LinkTarget) => void;
  // Find's results, by page.
  found: ReadonlyMap<number, PdfFindTints>;
  // Where a finger's double tap on a page goes (usePdfColumnZoom.ts).
  onDoubleTap: (index: number, tap: PdfPageTap) => void;
  // The collaborators on this tab, and what each holds (live-editing-and-storage.md "Presence").
  peers: readonly PdfPresencePeer[];
  // Collaborators' Drawing strokes as they are drawn (live-editing-and-storage.md "A mark as it is made").
  drafts: readonly PdfPeerDraft[];
  // The threads on the marks (comments.md "Anchors"): counts, the one selected, how a press opens one.
  threads?: PdfPageThreads | null;
  // The values filled in the file's fields, and how a field sends one (fields.md "Filling").
  filling?: PdfPageFilling | null;
  // Placing by keyboard (accessibility.md "Keyboard alone"): each page's placer and the mark it focuses.
  keyPlacing?: PdfPageKeyPlacing | null;
  // The person is in Editing: each page shows its text as text boxes (editing-text.md "Text boxes"), typed in as
  // `textEdits` holds.
  editing?: boolean;
  textEdits?: PdfTextEdits | null;
  // The pictures and shapes placed and deleted, drawn in every mode; reached with the Object tool in Editing
  // (objects.md "Selecting").
  objectEdits?: PdfObjectEdits | null;
  // How many times every page was drawn again: the header and footer sets changed (document-tools.md "A set").
  everyDrawn?: number;
  // The links added in Editing, by page index, and the file's deleted (objects.md "Links").
  linkEdits?: PdfLinkEdits;
  // The Link tool, and where its rectangles and presses go; null where it is not offered.
  linking?: PdfPageLinking | null;
  // Field building, and where its fields go; null while it is off (building-fields.md "The field tools").
  building?: PdfPageBuilding | null;
  // The Crop tool, and where its boxes go; null where it is not offered.
  cropping?: PdfPageCropping | null;
}) {
  const scroller = useRef<HTMLDivElement | null>(null);
  const ref = useCallback(
    (element: HTMLDivElement | null) => {
      scroller.current = element;
      attach(element);
    },
    [attach],
  );
  const cssPerPoint = scale * CSS_PER_POINT;
  const near = useWithin(scroller, NEAR_MARGIN);
  const held = useWithin(scroller, HELD_MARGIN);
  const { watch: watchNear } = near;
  const { watch: watchHeld } = held;
  const register = useCallback(
    (index: number, element: HTMLElement | null) => {
      watchNear(index, element);
      watchHeld(index, element);
    },
    [watchNear, watchHeld],
  );
  // A surface's tiles, kept to this device's budget; a replaced stored file comes with another drawer, and new tiles.
  const tiles = useMemo<PdfTileSource>(() => {
    const device = PdfDevice.current();
    return {
      drawer,
      cache: pdfTileCache(PdfDevice.tileBudget(device)),
      view: viewStore,
      pixelRatio: PdfDevice.tilePixelRatio(device, window.devicePixelRatio || 1),
    };
  }, [drawer, viewStore]);
  const byPage = useSyncExternalStore(marks.subscribe, marks.get, marks.get);
  // A link naming a place is named for where it goes now (objects.md "Named places").
  const { places } = linkEdits;
  const linkName = useCallback(
    (target: LinkTarget) => pdfLinkName(NamedPlace.resolve(target, places), pages),
    [pages, places],
  );
  // The marks collaborators hold, by page name: only a page someone holds a mark of is drawn again as they move.
  const holds = useMemo(() => {
    const out = new Map<string, readonly PdfPeerHold[]>();
    if (peers.length === 0) return out;
    for (const [page, changeable] of byPage) {
      const found = peerHoldsOn(peers, changeable.marks);
      if (found.length > 0) out.set(page, found);
    }
    return out;
  }, [peers, byPage]);
  // Their text selections, by page name.
  const peerTexts = useMemo(() => {
    const out = new Map<string, readonly PdfPeerText[]>();
    for (const peer of peers)
      if (peer.place.held?.what === 'text' && !out.has(peer.place.held.page))
        out.set(peer.place.held.page, peerTextsOn(peers, peer.place.held.page));
    return out;
  }, [peers]);
  // The fields they are in, by page name (fields.md "Together").
  const peerFields = useMemo(() => {
    const out = new Map<string, readonly PdfPeerField[]>();
    for (const peer of peers)
      if (peer.place.held?.what === 'field' && !out.has(peer.place.held.page))
        out.set(peer.place.held.page, peerFieldsOn(peers, peer.place.held.page));
    return out;
  }, [peers]);
  // The text boxes they type in, by page name (editing-text.md "Together").
  const peerTyping = useMemo(() => {
    const out = new Map<string, readonly PdfPeerTyping[]>();
    for (const peer of peers)
      if (peer.place.held?.what === 'typing' && !out.has(peer.place.held.page))
        out.set(peer.place.held.page, peerTypingOn(peers, peer.place.held.page));
    return out;
  }, [peers]);
  const draftsByPage = useMemo(() => {
    const out = new Map<string, PdfPeerDraft[]>();
    for (const draft of drafts) {
      const list = out.get(draft.page);
      if (list) list.push(draft);
      else out.set(draft.page, [draft]);
    }
    return out;
  }, [drafts]);

  return (
    <div
      ref={ref}
      // The pages take the keys: the tools' own, the arrows that scroll and the keys that turn a page.
      tabIndex={0}
      data-region="document"
      data-pdf-pages={pages.length}
      data-pdf-hand={hand === 'off' ? undefined : hand}
      data-pdf-area-tool={areaTool ?? undefined}
      onKeyDown={onKeyDown}
      // One finger scrolls; two pinch and pan the pages themselves, never the page around them (usePdfTouchZoom.ts).
      className="min-h-0 flex-1 touch-pan-x touch-pan-y overflow-auto outline-none focus-visible:ring-2 focus-visible:ring-(--office-focus) focus-visible:ring-inset"
    >
      {/* The layout places every page itself, centred in a view wider or taller than the pages. */}
      <div className="relative" style={{ width: layout.width, height: layout.height }}>
        {sized
          ? layout.boxes.map((box) => {
              const page = pages[box.index]!;
              return (
                <PdfPageSlot
                  key={page.name}
                  index={box.index}
                  count={pages.length}
                  page={page}
                  cssPerPoint={cssPerPoint}
                  left={box.left}
                  top={box.top}
                  turns={turns}
                  tiles={tiles}
                  near={near.store}
                  holding={held.store}
                  engine={engine}
                  drawer={drawer}
                  marks={changeableOnPage(marksShown ? byPage : NO_PAGES_MARKS, page.name)}
                  onFileMarks={marks.putFileMarks}
                  tool={tool}
                  onMark={onMark}
                  onMarkArea={onMarkArea}
                  ink={ink}
                  shaping={shaping}
                  stamping={stamping}
                  erasing={erasing}
                  typing={typing}
                  selected={selection?.page === box.index ? selection.quads : NOTHING_SELECTED}
                  selectedSpans={selection?.page === box.index ? selection.spans : NO_SPANS}
                  handles={selection?.page === box.index && selection.touch}
                  caret={caret?.page === box.index ? caret.quad : null}
                  chosen={chosen?.page === box.index ? chosen.ids : NO_MARKS_CHOSEN}
                  choosing={choosing}
                  onText={onText}
                  texts={texts}
                  linkName={linkName}
                  onFollow={onFollow}
                  found={found.get(box.index) ?? null}
                  onDoubleTap={onDoubleTap}
                  register={register}
                  holds={holds.get(page.name) ?? NO_HOLDS}
                  peerTexts={peerTexts.get(page.name) ?? NO_TEXTS}
                  peerFields={peerFields.get(page.name) ?? NO_PEER_FIELDS}
                  peerTyping={peerTyping.get(page.name) ?? NO_PEER_TYPING}
                  peerDrafts={draftsByPage.get(page.name) ?? NO_DRAFTS}
                  threads={threads}
                  filling={filling}
                  keyPlacing={keyPlacing}
                  editing={editing}
                  textEdits={textEdits}
                  objectEdits={objectEdits}
                  everyDrawn={everyDrawn}
                  addedLinks={linkEdits.added.get(box.index)}
                  removedLinks={linkEdits.removed}
                  linking={linking}
                  building={building}
                  cropping={cropping}
                />
              );
            })
          : null}
      </div>
    </div>
  );
}
