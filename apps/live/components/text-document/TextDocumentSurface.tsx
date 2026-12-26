'use client';

// A text document's surface (docs/specs/034-text-documents/editing-surface.md,
// docs/specs/006-document/kinds-outside-the-canvas.md "The surface"): the office shell's title row and menus, the
// page on its ground, and the body, edited live through the room; the shell's look tokens colour it all. One surface
// is one tab: its host keys it by the tab, so another tab mounts a fresh one.
import { POPUP_FOCUS_ACTIONS } from '@/lib/office/popup-focus';
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { noteOpenedContentDrawn } from '@/lib/open-path/opened-content';
import { EditorState, Plugin, Selection, TextSelection } from 'prosemirror-state';
import { EditorView } from 'prosemirror-view';
import type * as Y from 'yjs';
import { keymap } from 'prosemirror-keymap';
import { baseKeymap } from 'prosemirror-commands';
import { ySyncPlugin, yUndoPluginKey } from 'y-prosemirror';
import { lazyPart } from '@/lib/lazy-part';
import { tableResizePlugin } from '@/lib/text-document/text-document-table-resize-plugin';
import { tableMovePlugin } from '@/lib/text-document/text-document-table-move-plugin';
import { tableCellsPlugin } from '@/lib/text-document/text-document-table-cells';
import { tableView } from '@/lib/text-document/text-document-table-dom';
import { pictureCroppingPlugin } from '@/lib/text-document/text-document-picture-cropping-plugin';
import { pictureView, type PictureSizingHooks } from '@/lib/text-document/text-document-pictures';
import { galleryPicturesOf } from '@/lib/text-document/text-document-gallery-pictures';
import {
  Columns,
  CONTENTS,
  EQUATION,
  FIRST_DOCUMENT_TAB_ID,
  liveFirstHeaders,
  liveTabList,
  Styles,
  PICTURE,
  TextDocumentState,
  type ListDefinition,
  type PageSetup,
  type Style,
} from '@livedoc/text-documents';
import { Button, useMediaQuery } from '@livedoc/ui';
import {
  apiLoadTextDocumentState,
  apiLoadTextDocumentStateSince,
  apiPostTextDocumentUpdate,
} from '@/lib/api/text-documents';
import { debugLog } from '@/lib/debug-log';
import {
  openRoomYjs,
  type RoomYjsBinding,
  type RoomYjsDeps,
} from '@/lib/text-document/room-yjs-provider';
import type { DroppedSource, LiveTabRoomBinding } from '@/lib/live-tab/live-tab-room-binding';
import { KeptPlace } from '@/lib/text-document/text-document-place';
import { TextDocumentDroppedNotice } from './TextDocumentDroppedNotice';
import { holdTextDocument } from '@/lib/text-document/held-text-documents';
import { browserAccount } from '@/lib/browser-account';
import { textDocumentCopies } from '@/lib/text-document/text-document-copies';
import { openingFailure, resettingOnCopyChange } from '@/lib/text-document/viewer-copy-reading';
import { paintFormatPlugin } from '@/lib/text-document/text-document-paint-format';
import { clipboardPlugin } from '@/lib/text-document/text-document-clipboard';
import { footnoteClipboard } from '@/lib/text-document/text-document-footnote-clipboard';
import { stretchesPlugin } from '@/lib/text-document/text-document-stretches';
import { typingAidsPlugin } from '@/lib/text-document/text-document-typing-aids-plugin';
import { TypingAids } from '@/lib/text-document/text-document-typing-aids';
import { useCapabilities } from '@/hooks/persistence/useCapabilities';
import { useTextDocumentNotifications } from './useTextDocumentNotifications';
import { useTextDocumentPreferences } from './useTextDocumentPreferences';
import { useTextDocumentPageSetup } from './useTextDocumentPageSetup';
import { useTextDocumentClipboard } from './useTextDocumentClipboard';
import { paragraphBoxesPlugin } from '@/lib/text-document/text-document-paragraph-boxes';
import { listKeysPlugin } from '@/lib/text-document/text-document-list-actions';
import { tableKeysPlugin } from '@/lib/text-document/text-document-tables';
import { useTextDocumentTables } from '@/lib/text-document/useTextDocumentTables';
import { useLazyPartsPrefetch } from '@/lib/useLazyPartsPrefetch';
import { useZoomablePage } from '@/lib/zoomable-page';
import { useTextDocumentBuildingBlocks } from '@/lib/text-document/useTextDocumentBuildingBlocks';
import { codeBlockKeysPlugin, codeBlockOf } from '@/lib/text-document/text-document-code-blocks';
import { spellingPlugin } from '@/lib/text-document/text-document-spelling';
import { autocorrectPlugin } from '@/lib/text-document/text-document-autocorrect';
import { codeHighlightPlugin } from '@/lib/text-document/text-document-code-highlight-plugin';
import { indentUnit } from '@/lib/text-document/indent-units';
import {
  TABLE_PROPERTIES_ITEM,
  useTextDocumentTableProperties,
} from './useTextDocumentTableProperties';
import { listMarkersPlugin } from '@/lib/text-document/text-document-list-markers';
import { writingKeysPlugin } from '@/lib/text-document/text-document-writing-keys';
import { tabStopsPlugin } from '@/lib/text-document/text-document-tab-layout';
import { subscribeLists } from '@/lib/text-document/text-document-live-lists';
import { useTextDocumentLists } from './useTextDocumentLists';
import { useTextDocumentCharacterDialogs } from './useTextDocumentCharacterDialogs';
import { TextDocumentMargin } from './TextDocumentMargin';
import { useTextDocumentReview } from './useTextDocumentReview';
import { useTextDocumentCompare } from './useTextDocumentCompare';
import { useTextDocumentVersionHistory } from './useTextDocumentVersionHistory';
import type { TextDocumentSurfaceProps } from './text-document-surface-props';
import { useTextDocumentReviewPreview } from './useTextDocumentReviewPreview';
import { threadHighlightPlugin } from '@/lib/text-document/text-document-threads';
import { useTextDocumentLinks } from './useTextDocumentLinks';
import { useTextDocumentBookmarks } from './useTextDocumentBookmarks';
import { useTextDocumentHeadingLinks } from './useTextDocumentHeadingLinks';
import {
  contentsBarKeys,
  contentsPressPlugin,
  contentsView,
} from '@/lib/text-document/text-document-contents';
import { useTextDocumentContents } from './useTextDocumentContents';
import { TextDocumentEmojiColonList, useTextDocumentEmojiColon } from './useTextDocumentEmojiColon';
import { textDocumentEditorActions } from '@/lib/text-document/text-document-editor-actions';
import { officeAbusePlace } from '@/lib/abuse-report/office-place';
import { useTextDocumentFormatting } from '@/lib/text-document/useTextDocumentFormatting';
import { useGoogleDocumentFonts } from '@/lib/text-document/useGoogleDocumentFonts';
import { useTextDocumentParagraphStyles } from '@/lib/text-document/useTextDocumentParagraphStyles';
import { startInMakersDefaults } from '@/lib/text-document/text-document-new-start';
import {
  TEXT_DOCUMENT_LIMIT_NOTICES,
  textDocumentLimitPlugin,
} from '@/lib/text-document/text-document-limit';
import { TextDocumentBus, type TextDocumentLimit } from '@/lib/text-document/text-document-bus';
import { openLocalYjs } from '@/lib/text-document/local-yjs-provider';
import {
  offlineSaveTextDocumentState,
  offlineTextDocumentState,
} from '@/lib/offline/offline-text-documents';
import { textDocumentSchema } from '@/lib/text-document/text-document-schema';
import { undrawnReporter } from '@/lib/text-document/text-document-undrawn';
import { focusWriting } from '@/lib/text-document/text-document-focus';
import {
  setLocalTextDocumentCaret,
  useTextDocumentPeers,
  type TextDocumentPeer,
} from '@/lib/text-document/text-document-carets-store';
import {
  scrollToTextDocumentPeer,
  setTextDocumentPeers,
  textDocumentPeersPlugin,
} from '@/lib/text-document/text-document-peers';
import { useSurfaceView } from '@/hooks/ui/useSurfaceView';
import type { SurfaceSelection } from '@/lib/surface-view';
import type { SaveFactsSource } from '@/lib/text-document/text-document-save-status';
import { useTextDocumentSaveStatus } from '@/lib/text-document/useTextDocumentSaveStatus';
import { useTextDocumentZoom } from '@/lib/text-document/useTextDocumentZoom';
import { levelInMode, proposalsInMode } from '@/lib/office/office-mode';
import { useOfficeMode } from '@/lib/office/useOfficeMode';
import { TEXT_DOCUMENT_MODES } from '@/lib/text-document/text-document-modes';
import { OfficePanel, OfficePanelLayout } from '@/components/office/OfficePanel';
import { useOfficeLockNotice } from '@/components/office/useOfficeLockNotice';
import { TextDocumentRightPanel } from './TextDocumentRightPanel';
import { useTextDocumentWatermark } from './useTextDocumentWatermark';
import { watermarkLook } from '@/lib/text-document/text-document-watermark';
import { useTextDocumentLineNumbers } from './useTextDocumentLineNumbers';
import { useOfficePanels } from '@/lib/office/useOfficePanels';
import { createTextDocumentChanges } from '@/lib/text-document/text-document-changes';
import {
  COMMENTS_PANEL,
  LIVE_EDITS_PANEL,
  IMAGE_OPTIONS_PANEL,
  OUTLINE_PANEL,
  textDocumentFirstPanels,
  TABLE_OF_CONTENTS_PANEL,
  TEXT_DOCUMENT_PANELS,
} from '@/lib/text-document/text-document-panels';
import { TextDocumentOutline } from './TextDocumentOutline';
import { useTextDocumentParagraphs } from './useTextDocumentParagraphs';
import {
  placeTextDocumentCaret,
  textDocumentCaretPoint,
} from '@/lib/text-document/text-document-caret';
import { TextDocumentTitleRow } from './TextDocumentTitleRow';
import { TextDocumentRuler } from './TextDocumentRuler';
import { useTextDocumentFullScreen } from './useTextDocumentFullScreen';
import { useTextDocumentLanguage } from './useTextDocumentLanguage';
import { sheetsFrame, TextDocumentPaper, TextDocumentSheets } from './TextDocumentSheets';
import { useTextDocumentPageStories } from './useTextDocumentPageStories';
import {
  keepUnreadSelection,
  pageSelectionPlugin,
} from '@/lib/text-document/text-document-page-selection';
import { useTextDocumentWordCount } from './useTextDocumentWordCount';
import { useTextDocumentDetails } from './useTextDocumentDetails';
import { useTextDocumentScreenReader } from './useTextDocumentScreenReader';
import { useTextDocumentLiveEdits } from './useTextDocumentLiveEdits';
import { useTextDocumentSpelling } from './useTextDocumentSpelling';
import { useTextDocumentSpellingSource } from './useTextDocumentSpellingSource';
import { useTextDocumentColumns } from './useTextDocumentColumns';
import { breaksPlugin, sectionSetupAt } from '@/lib/text-document/text-document-breaks';
import { horizontalLineActions } from '@/lib/text-document/text-document-horizontal-line';
import { useTextDocumentDrawings } from './useTextDocumentDrawings';
import { useTextDocumentDrawingFrom } from './useTextDocumentDrawingFrom';
import { withAliasActions } from '@/lib/text-document/text-document-alias-actions';
import { useTextDocumentAgents } from './useTextDocumentAgents';
import { useTextDocumentDrawingOrphans } from './useTextDocumentDrawingOrphans';
import { useTextDocumentDrawingReveal } from './useTextDocumentDrawingReveal';
import { drawingHostStore, useTextDocumentDrawingPictures } from './useTextDocumentDrawingPictures';
import { useTextDocumentReport } from './useTextDocumentReport';
import { useTextDocumentPdf, type PrintingLook } from './useTextDocumentPdf';
import { useTextDocumentPrint } from './useTextDocumentPrint';
import {
  drawingOpenPlugin,
  type OpenDrawing,
} from '@/lib/text-document/text-document-drawing-open-plugin';
import { pictureBarKeys } from '@/lib/text-document/text-document-picture-bar';
import {
  initialTab,
  TAB_STEP_KEYS,
  textDocumentTabsStore,
  type TextDocumentTabsStore,
} from '@/lib/text-document/text-document-tabs';
import { useTextDocumentTabs } from './useTextDocumentTabs';
import { useTextDocumentSummary } from './useTextDocumentSummary';
import type { LinkDocument } from '@/lib/text-document/text-document-links';
import { equationActions } from '@/lib/text-document/text-document-equation-insert';
import {
  newEquationFromToolbar,
  writeFromEquationToolbar,
} from '@/lib/text-document/text-document-equation-toolbar';
import { TextDocumentEquationToolbar } from './TextDocumentEquationToolbar';
import { placedPicturesPlugin } from '@/lib/text-document/text-document-picture-placed-plugin';
import { useTextDocumentBreaks } from '@/lib/text-document/useTextDocumentBreaks';
import {
  pageIndexAt,
  paginationPlugin,
  relayoutPages,
  type PageGeometry,
} from '@/lib/text-document/pagination/pagination-plugin';
import { sectionWidthsPlugin } from '@/lib/text-document/pagination/pagination-sections';
import { pageBox, pagelessSetup, usePagelessColumn } from '@/lib/text-document/text-document-page';
import { useTextDocumentTextWidth } from '@/lib/text-document/useTextDocumentTextWidth';
import {
  NON_PRINTING_TOGGLE,
  PRINT_LAYOUT_TOGGLE,
  EQUATION_TOOLBAR_TOGGLE,
  RULER_TOGGLE,
  COMPACT_TOGGLE,
  showViewToggle,
  useTextDocumentViewToggle,
} from '@/lib/text-document/useTextDocumentViewToggle';
import { nonPrintingPlugin, setNonPrinting } from '@/lib/text-document/text-document-non-printing';
import {
  TEXT_DOCUMENT_LISTS_ORIGIN,
  textDocumentUndoManager,
  textDocumentUndoPlugins,
} from '@/lib/text-document/text-document-undo';
import { documentTextStyle } from '@/lib/document-fonts/document-text-style';
// The served document fonts' faces, loaded with the surface, never on other pages (fonts.md "Served from LiveDoc").
import '@/app/document-fonts.css';
import { FIELD_NODE_VIEWS } from '@/lib/text-document/text-document-fields';
import { equationView } from '@/lib/text-document/text-document-equations';
import { equationBoxPlugin } from '@/lib/text-document/text-document-equation-box';
import { footnoteNumbersPlugin } from '@/lib/text-document/text-document-footnotes';
import { TextDocumentEndNotes } from './TextDocumentEndNotes';
import { TextDocumentPageNotes } from './TextDocumentPageNotes';
import { useTextDocumentEndNotes } from './useTextDocumentEndNotes';
import { useTextDocumentPictures } from './useTextDocumentPictures';
import { useTextDocumentPictureEditing } from './useTextDocumentPictureEditing';
import {
  picturePastePlugin,
  type TakePictureFiles,
} from '@/lib/text-document/text-document-picture-paste';
import { pictureRoom as roomForPictures } from '@/lib/text-document/text-document-picture-insert';
import { useTextDocumentPictureSize, IMAGE_OPTIONS_ITEM } from './useTextDocumentPictureSize';
import { useTextDocumentPicturePlacing } from './useTextDocumentPicturePlacing';
import { useTextDocumentPictureBar } from './useTextDocumentPictureBar';
import { dispatchWithSuggesting } from '@/lib/text-document/text-document-suggesting-dispatch';
import { pendingMedia } from '@/lib/text-document/text-document-pending-media';
import { TEXT_DOCUMENT_NEW_ACTIONS } from '@/lib/text-document/text-document-new-actions';
import { useTextDocumentSuggesting } from './useTextDocumentSuggesting';
import { suggestedBreaksPlugin } from '@/lib/text-document/text-document-suggestion-marks';

// Drawn only when asked for: loaded on first use (performance.md "Loaded on first use").
const TextDocumentReviewPanel = lazyPart('TextDocumentReviewPanel', () =>
  import('./TextDocumentReviewPanel').then((m) => m.TextDocumentReviewPanel),
);

// A remembered selection put back, clamped to the body there is now (docs/specs/006-document/kinds-outside-the-canvas.md
// "Switching tabs"): the text may have changed since it was left.
function restoreSelectionIn(view: EditorView, { anchor, head }: SurfaceSelection): void {
  const { doc } = view.state;
  const clamp = (at: number) => Math.min(at, doc.content.size);
  const selection = TextSelection.between(doc.resolve(clamp(anchor)), doc.resolve(clamp(head)));
  view.dispatch(view.state.tr.setSelection(selection).setMeta('addToHistory', false));
}

type SurfaceState = 'loading' | 'ready' | 'failed';

const NO_DOCUMENTS: readonly LinkDocument[] = [];
const NO_DRAWING = () => false;
const NO_PEERS: readonly TextDocumentPeer[] = [];

// What a held state reaches the surface showing it through (live-editing-and-storage.md "Kept across tab switches").
type HeldSurfaceLink = {
  readonly sends: boolean;
  offer: RoomYjsDeps['offer'];
  copyChanged: () => void;
  renewed: () => void;
};

export function TextDocumentSurface({
  scope,
  documentName,
  tabName = '',
  format,
  canEdit,
  level,
  offer,
  local = false,
  chrome = null,
  documents = NO_DOCUMENTS,
  createDrawing = null,
  drawingTabs = null,
  commenter = null,
  mentions = null,
  arrival = null,
  setFormat = null,
  lock = null,
}: TextDocumentSurfaceProps) {
  const root = useRef<HTMLDivElement | null>(null);
  const mount = useRef<HTMLDivElement | null>(null);
  const scroller = useRef<HTMLDivElement | null>(null);
  const editor = useRef<EditorView | null>(null);
  // Selects a comment thread when its text is pressed (review.md "Threads in the margin"), set once the threads are.
  const selectThreadRef = useRef<(id: string | null) => void>(() => {});
  // The editor as state too: the menus act on the one there is now.
  const [editorView, setEditorView] = useState<EditorView | null>(null);
  // The document tab the editor shows, and how another is shown (links-and-navigation.md "Document tabs in the outline").
  const [shownTab, setShownTab] = useState<string | null>(null);
  const showTab = useRef<(tab: string) => void>(() => {});
  const [tabsStore, setTabsStore] = useState<TextDocumentTabsStore | null>(null);
  // Ctrl+Shift+Page Down / Up in the writing, stepping to the next or previous tab.
  const stepTabs = useRef<(direction: 1 | -1) => boolean>(() => false);
  // Escape in the writing leaves full screen, last of its Escapes (editing-surface.md "Compact and full screen").
  const leaveFullScreen = useRef<() => boolean>(() => false);
  // The live state, for a download written in this browser.
  const liveDoc = useRef<Y.Doc | null>(null);
  // Collaborators' carets in this tab's writing (live-editing-and-storage.md "Presence"), drawn by the editor.
  const peers = useTextDocumentPeers(scope.tabId);
  const [state, setState] = useState<SurfaceState>('loading');
  // Its dialogs load on first use, fetched while idle once it is ready (performance.md "Loaded on first use").
  useLazyPartsPrefetch(state === 'ready', root);
  // What a failed opening says: a Viewer whose copy cannot be made is told so (review.md "What a Viewer receives").
  const [failure, setFailure] = useState('');
  const [attempt, setAttempt] = useState(0);
  const [limitReached, setLimitReached] = useState<TextDocumentLimit | null>(null);
  const [dropped, setDropped] = useState<DroppedSource | null>(null);
  const keptPlace = useRef<KeptPlace | null>(null);
  const clipboardLeftOut = useRef<(count: number) => void>(() => {});
  // Picture files pasted or dropped, taken by Insert > Image's placing (objects.md "Inserting") once it is made.
  const takePictureFiles = useRef<TakePictureFiles>(() => false);
  // A selected picture's handles (objects.md "Working with a picture"), sized by the hook made below.
  // Drawings' pictures drawn live (objects.md "Drawn"): their hosts, handed in by the pictures' node view; and how a
  // picture opens its drawing, made by the hook below.
  const [drawingHosts] = useState(drawingHostStore);
  const drawsDrawings = drawingTabs !== null;
  const openDrawingAt = useRef<OpenDrawing | null>(null);
  const pictureSizing = useRef<PictureSizingHooks>({
    can: () => false,
    room: () => ({ width: 0, height: 0 }),
    resize: () => {},
    crop: () => {},
    rotate: () => {},
    move: () => {},
  });
  // What the layout lays the writing onto (page-layout.md "Laying out"), read as it lays out; and the pages it made.
  const layout = useRef<{ setup: PageSetup; pages: boolean } | null>(null);
  const [pageList, setPageList] = useState<readonly PageGeometry[]>([]);
  // Each header's and footer's height at its width, as the pages draw them (page-layout.md "Headers and footers").
  const storyHeights = useRef(new Map<string, number>());
  // The person's typing aids, as the writing reads them (text-and-paragraphs.md "Typing aids").
  const typingAids = useRef<() => TypingAids>(TypingAids.defaults);
  // Insert emoji using the colon character (objects.md "Emoji"): the list under the caret, while the preference is on.
  const emojiColonList = useTextDocumentEmojiColon(() => typingAids.current().emojiColon);
  const emojiColonPlugin = emojiColonList.plugin;
  // The writing changed: what the outline listens to, so the surface does not draw again on every keystroke.
  const [changes] = useState(createTextDocumentChanges);
  // What the title row's save status reads (editing-surface.md "The title row"), once the writing is bound.
  const [saveFacts, setSaveFacts] = useState<SaveFactsSource | null>(null);
  const saveStatus = useTextDocumentSaveStatus(saveFacts, local);
  // The pages' zoom, this person's for this document (editing-surface.md "Zoom").
  const { zoom, scale } = useTextDocumentZoom(scope.documentId, scroller);
  // Pinch zoom on a touch screen is the browser's own (editing-surface.md "Zoom"; WCAG 1.4.4).
  useZoomablePage('text-document');
  const { ownerId, documentId, tabId, shareCode } = scope;
  // Pictures named in the gallery are read as this reader is served them (objects.md "Where the bytes live").
  const gallery = useMemo(
    () => galleryPicturesOf({ ownerId, documentId, shareCode }),
    [ownerId, documentId, shareCode],
  );
  // The latest sender and gate, read when an update goes out, so a new room connection never rebinds the editor.
  // This person's editing mode (review.md "Editing modes"): the writing takes edits only in Editing.
  const {
    mode,
    choice: modeChoice,
    actions: modeActions,
  } = useOfficeMode(level, TEXT_DOCUMENT_MODES, 'TextDocumentMode', scope.tabId, lock);
  // Viewing draws what a Viewer sees (review.md "Editing modes"): no comment, card or review panel, no one's caret, and
  // every pending suggestion rejected.
  const reviews = mode !== 'viewing';
  // Previewing the writing settled (review.md "Reviewing suggestions"), or Viewing, the body shows a copy: it takes no
  // edits.
  // The printing look, while a PDF is made from the pages or Print preview shows them (files-and-print.md).
  const [printing, setPrinting] = useState<PrintingLook>(null);
  const preview = useTextDocumentReviewPreview({
    doc: liveDoc,
    tab: shownTab ?? FIRST_DOCUMENT_TAB_ID,
    viewing: !reviews,
    printing: printing !== null,
  });
  const { bindBody } = preview;
  const writes = canEdit && mode === 'editing' && !preview.previewing;
  // While suggesting (review.md "While suggesting"), the writing takes edits as suggestions: typing, formatting and
  // paragraph formatting; lists and styles, which write beside the writing, stay an Editor's.
  const suggestsMode = mode === 'suggesting' && commenter !== null;
  const suggests = suggestsMode && !preview.previewing;
  const textWrites = writes || suggests;
  const listWrites = writes || (suggests && canEdit);
  // Spelling (tools.md "Spelling and grammar"): what the body's, the headers' and the notes' checks read.
  // File > Language (tools.md "Language"): spelling, the writing's lang and the downloads follow it.
  const giveWritingKeys = useCallback(() => editorView?.focus(), [editorView]);
  const language = useTextDocumentLanguage({
    liveDoc,
    ready: state === 'ready',
    canEdit,
    onClosed: giveWritingKeys,
  });
  // Extensions > Agents: how agents reach this document (editing-surface.md "Extensions holds Agents").
  const agents = useTextDocumentAgents({ documentId: scope.documentId, onClosed: giveWritingKeys });
  const spellingSource = useTextDocumentSpellingSource({ textWrites, language: language.language });
  const suggesting = useTextDocumentSuggesting({ suggests, commenter });
  // A Participant in Suggesting sees an Editor's menus, with only what can be suggested running (office-shell.md "Modes").
  const proposals = useMemo(() => proposalsInMode(TEXT_DOCUMENT_MODES, level, mode), [level, mode]);
  // The side panels (office-shell.md "Side panels"); closing one gives the writing the keyboard back. Line numbers is
  // an Editor's (page-layout.md "Line numbers").
  const panels = useOfficePanels({
    kind: 'TextDocument',
    panels: TEXT_DOCUMENT_PANELS,
    onFocusDocument: () => focusWriting(editor.current),
    writes,
    reviews,
    // The outline open on a wide window while nothing is remembered (links-and-navigation.md "The outline").
    first: () => textDocumentFirstPanels(window.innerWidth),
  });
  const live = useRef({
    offer,
    canEdit,
    writes,
    textWrites,
    format,
    commenter,
    suggesting: suggesting.dispatch,
  });
  useLayoutEffect(() => {
    live.current = {
      offer,
      canEdit,
      writes,
      textWrites,
      format,
      commenter,
      suggesting: suggesting.dispatch,
    };
  });
  // Changes the lock kept out stay in this browser, and go to the room once the tab is unlocked.
  const sendKept = useCallback(() => TextDocumentBus.resync(tabId), [tabId]);
  const { notice: lockNotice, refused: lockRefused } = useOfficeLockNotice(lock, sendKept);
  // Where the person was in this tab, back when they return to it.
  const { noteViewChanged } = useSurfaceView({
    documentId,
    tabId,
    ready: state === 'ready',
    scroller,
    readSelection: () => {
      const selection = editor.current?.state.selection;
      return selection ? { anchor: selection.anchor, head: selection.head } : null;
    },
    restoreSelection: (selection) => {
      const view = editor.current;
      if (!view) return;
      restoreSelectionIn(view, selection);
      // Back in the writing where it was left, as a word processor keeps its caret; focus never scrolls the page.
      if (live.current.writes) view.focus();
    },
  });
  const viewChanged = useRef(noteViewChanged);
  useLayoutEffect(() => {
    viewChanged.current = noteViewChanged;
  });

  useEffect(() => {
    let cancelled = false;
    let teardown = () => {};
    const where = { ownerId, documentId, tabId, shareCode };
    const started = performance.now();
    debugLog('[text-document] surface loading', { documentId, tabId, ownerId, shareCode });
    const gate = {
      get canEdit() {
        return live.current.canEdit;
      },
      // What goes to the room: the writing's changes for an Editor, a commenter's threads too (review.md, Who).
      get sends() {
        return live.current.canEdit || live.current.commenter !== null;
      },
    };
    // What the held state reaches this surface through, while it shows (it outlives the surface: the link is moved
    // to the next surface holding it).
    const link: HeldSurfaceLink = {
      get sends() {
        return gate.sends;
      },
      offer: (op) => live.current.offer(op),
      copyChanged: () => {
        debugLog('[text-document] viewer copy changed', { documentId, tabId });
        held.drop('reopened');
        setState('loading');
        setAttempt((n) => n + 1);
      },
      // The room refused a change of theirs and the state is held anew ("Refused edits"): the editor is made on it
      // before the next key, so nothing is typed into the old one, and the person stays where they were.
      renewed: () => {
        keptPlace.current = editor.current && KeptPlace.of(editor.current, scroller.current);
        flushSync(() => setAttempt((n) => n + 1));
      },
    };
    // Load, then bind: the editor never sees an empty state, so it never invents a first paragraph. The state and its
    // undo are held for the visit (live-editing-and-storage.md "Kept across tab switches"): coming back takes them.
    const held = holdTextDocument({
      documentId,
      tabId,
      fingerprint: `${ownerId ?? ''}|${shareCode ?? ''}|${local ? 'local' : 'room'}`,
      link,
      renewed: (to) => to.renewed(),
      open: (to, refused): Promise<LiveTabRoomBinding & Partial<RoomYjsBinding>> =>
        local
          ? openLocalYjs({
              documentId,
              tabId,
              get canEdit() {
                return to.current.sends;
              },
              load: () => offlineTextDocumentState(documentId, tabId),
              save: (update) => offlineSaveTextDocumentState(documentId, tabId, update),
            })
          : openRoomYjs({
              documentId,
              tabId,
              get canEdit() {
                return to.current.sends;
              },
              offer: (op) => to.current.offer(op),
              ...(refused?.past ? { past: refused.past() } : {}),
              post: (update) => apiPostTextDocumentUpdate(where, update),
              loadState: () => apiLoadTextDocumentState(where),
              // A Viewer whose copy the room let go opens the tab again from the new one (viewer-copy-reading.ts).
              loadSince: resettingOnCopyChange(
                (vector) => apiLoadTextDocumentStateSince(where, vector),
                () => to.current.copyChanged(),
              ),
              copies: textDocumentCopies(browserAccount()),
            }),
    });
    teardown = () => held.release();
    held.binding
      .then((binding) => {
        const { doc } = binding;
        if (cancelled || !mount.current) return;
        // A text document just made here starts in its maker's default styles and page setup (page-layout.md).
        startInMakersDefaults(doc, { tabId, format: live.current.format, canEdit: gate.canEdit });
        const readFormatting = () => ({
          styles: TextDocumentState.styles(doc, live.current.format),
          defaults: TextDocumentState.defaults(doc, live.current.format),
        });
        // New lists made by a paste or a typed marker, on the person's undo timeline.
        const listsAccess = {
          read: () => TextDocumentState.lists(doc),
          set: (id: string, list: ListDefinition) =>
            TextDocumentState.setList(doc, id, list, TEXT_DOCUMENT_LISTS_ORIGIN),
        };
        // The media a paste or a drop brings, written with the change that puts its pictures in.
        const pastedMedia = pendingMedia(() => doc);
        // The editor's plugins, bound to one document tab's body (links-and-navigation.md "Document tabs in the
        // outline"): built again for each tab shown.
        const pluginsFor = (body: Y.XmlFragment): Plugin[] => [
          // y-prosemirror types its plugin as any.
          ySyncPlugin(body, { onUndrawn: undrawnReporter() }) as Plugin,
          // The page's selection as the editor last left it, to tell the person's newer move (editing-surface.md
          // "The caret").
          pageSelectionPlugin(),
          // The emoji colon list takes Up, Down, Enter, Tab and Escape while it is shown, before any keymap.
          emojiColonPlugin,
          // The equation being written takes the keys inside its box, before any keymap (objects.md "Equations in
          // the editor").
          equationBoxPlugin(),
          // A picture cropped after a double-click or Crop image (objects.md "Working with a picture"): before the
          // keymaps, so Enter and Escape end cropping rather than reaching the writing.
          pictureCroppingPlugin({ can: () => pictureSizing.current.can() }),
          // A double-click on a drawing's picture opens its drawing (objects.md "Opening it again").
          drawingOpenPlugin(() => openDrawingAt.current),
          // Pictures placed out of their line, and the room the text keeps clear of (objects.md "In the editor").
          placedPicturesPlugin({
            columnWidth: (body, pos) =>
              Columns.width(
                sectionSetupAt(
                  body,
                  pos,
                  layout.current?.setup ??
                    TextDocumentState.section(doc, live.current.format).setup,
                ),
              ),
            sheetOf: (index) =>
              scroller.current?.querySelector(`[data-page-sheet="${index + 1}"]`) ?? null,
          }),
          // Columns and rows resized by dragging their borders (tables.md "Working in a table"): before the cells'
          // selecting, so a press on a border selects no cells.
          tableResizePlugin(),
          // Rows and columns moved by dragging their grips (tables.md "Working in a table").
          tableMovePlugin(),
          // Cells selected together, tables kept whole as they are edited (tables.md "In the editor").
          tableCellsPlugin({ mayRepair: () => live.current.canEdit }),
          changes.plugin,
          // The live body's undo manager is held with the state, so undo outlives this editor; a preview's copy has
          // its own.
          ...textDocumentUndoPlugins({
            undoManager:
              body.doc === doc
                ? held.undoFor(body, () =>
                    textDocumentUndoManager(body, () => live.current.canEdit),
                  )
                : null,
          }),
          textDocumentLimitPlugin({ onRefused: () => setLimitReached('characters') }),
          // Several stretches selected at once (text-and-paragraphs.md "Selection").
          stretchesPlugin(),
          // LiveDoc's own underlines where a dictionary ships, the browser's check elsewhere; code blocks never.
          spellingPlugin({
            ...spellingSource.source,
            skipped: (block) => codeBlockOf(block, readFormatting().styles) !== undefined,
          }),
          // Automatically correct spelling, seeing each word end before the typing aids take the key (tools.md).
          autocorrectPlugin({
            source: {
              ...spellingSource.source,
              skipped: (block) => codeBlockOf(block, readFormatting().styles) !== undefined,
            },
            enabled: () => typingAids.current().spelling,
          }),
          // The typing aids: smart quotes, substitutions, links, capitals, lists.
          typingAidsPlugin({
            read: () => typingAids.current(),
            lists: listsAccess,
            readStyles: () => readFormatting().styles,
          }),
          // Picture files pasted or dropped, before the clipboard reads the rest (objects.md "Inserting").
          picturePastePlugin((files, source) => takePictureFiles.current(files, source)),
          // Copy, cut and paste (text-and-paragraphs.md "Clipboard").
          clipboardPlugin({
            read: () => ({
              documentId,
              tabId,
              format: live.current.format,
              ...readFormatting(),
              lists: TextDocumentState.lists(doc),
            }),
            lists: listsAccess,
            markdown: () => typingAids.current().markdown,
            // A copied footnote's writing goes with its mark (page-layout.md "Footnotes").
            notes: footnoteClipboard(
              doc,
              () => live.current.format,
              () => editor.current?.state.doc ?? null,
            ),
            // A copied picture's media goes with it (objects.md "In the editor"), written in the change that pastes it
            // (review.md "Pictures").
            media: {
              read: (key) => TextDocumentState.media(doc, key),
              place: pastedMedia.queue,
            },
            onLeftOut: (count) => clipboardLeftOut.current(count),
          }),
          // Copy and paste text formatting, and the paint roller (text-and-paragraphs.md "Paint format").
          paintFormatPlugin(),
          // Adjacent paragraphs with the same borders share one box ("Borders and shading").
          paragraphBoxesPlugin(readFormatting),
          // Code blocks: Enter in one, and each drawn with its language's colours (objects.md "Code blocks").
          codeBlockKeysPlugin(() => readFormatting().styles),
          codeHighlightPlugin({ readStyles: () => readFormatting().styles }),
          // A press on a table of contents selects it whole (links-and-navigation.md "Table of contents").
          contentsPressPlugin(),
          // Alt+F10 from a selected table of contents to its bar.
          contentsBarKeys(),
          // Alt+F10 from a selected drawing's picture to its bar.
          pictureBarKeys(),
          // Lists: Enter, Backspace and Tab in an item, and the items drawn (lists.md).
          // Tab and Shift+Tab between a table's cells (tables.md "Working in a table").
          tableKeysPlugin(),
          listKeysPlugin(),
          // Tab types a tab, Shift+Enter breaks the line (text-and-paragraphs.md "Writing"), and each tab is
          // drawn to its stop ("Tab stops").
          writingKeysPlugin(readFormatting),
          tabStopsPlugin(readFormatting),
          nonPrintingPlugin(false),
          listMarkersPlugin(
            () => TextDocumentState.lists(doc),
            (listener) => subscribeLists(doc, listener),
          ),
          // Page and section breaks: their labels, and Backspace and Delete beside a page break.
          breaksPlugin(readFormatting),
          // Each section's writing at its own width (page-layout.md "Each page is drawn at its section's setup").
          sectionWidthsPlugin(
            () =>
              layout.current?.setup ?? TextDocumentState.section(doc, live.current.format).setup,
            // Columns are drawn only where pages are laid out (page-layout.md "Columns").
            () => layout.current?.pages ?? false,
          ),
          // Each footnote's mark told its number (page-layout.md "Footnotes").
          footnoteNumbersPlugin(),
          // The writing laid onto pages (page-layout.md "Laying out").
          paginationPlugin({
            readFormatting,
            read: () => {
              const first = TextDocumentState.section(doc, live.current.format);
              return {
                ...(layout.current ?? { setup: first.setup, pages: false }),
                headers: liveFirstHeaders(doc),
                numberStart: first.numberStart,
                lineNumbers: first.lineNumbers,
              };
            },
            heights: () => storyHeights.current,
            onPages: setPageList,
          }),
          // Ctrl+Shift+Page Down / Up: the next or previous document tab (links-and-navigation.md "Document tabs in the
          // outline").
          keymap({
            'Ctrl-Shift-PageDown': () => stepTabs.current(TAB_STEP_KEYS['move-to-next-tab']),
            'Ctrl-Shift-PageUp': () => stepTabs.current(TAB_STEP_KEYS['move-to-previous-tab']),
            Escape: () => leaveFullScreen.current(),
          }),
          keymap(baseKeymap),
          // A moved selection is part of the view remembered for this tab.
          new Plugin({
            view: () => ({
              update: (view, previous) => {
                if (!view.state.selection.eq(previous.selection)) viewChanged.current();
              },
            }),
          }),
          // Comment threads' stretches tinted, a press in one selecting it (review.md "Threads in the margin").
          threadHighlightPlugin({ onSelect: (id) => selectThreadRef.current(id) }),
          // A suggested paragraph break or join drawn as a pilcrow (review.md "While suggesting").
          suggestedBreaksPlugin(),
          textDocumentPeersPlugin({
            canEdit: () => live.current.textWrites,
            publish: (selection) => setLocalTextDocumentCaret(tabId, selection),
          }),
        ];
        const stateFor = (tab: string) =>
          EditorState.create({
            schema: textDocumentSchema,
            plugins: pluginsFor(TextDocumentState.tabBody(doc, tab)),
          });
        const firstTab = initialTab(liveTabList(doc), window.location.search, held.shownTab);
        const view = new EditorView(mount.current, {
          state: stateFor(firstTab),
          editable: () => live.current.textWrites,
          // Edits rewritten as suggestions while suggesting (review.md "While suggesting").
          // A change made on its own keeps the caret the person just moved (editing-surface.md "The caret").
          dispatchTransaction(this: EditorView, tr) {
            dispatchWithSuggesting(this, keepUnreadSelection(this, tr), {
              ...live.current.suggesting,
              alongside: pastedMedia,
            });
          },
          // Page numbers and page counts drawn as their page's (page-layout.md "Page numbers"); a table's columns drawn
          // again as its cells' widths change (tables.md "In the editor"); pictures from the state's media (objects.md).
          nodeViews: {
            ...FIELD_NODE_VIEWS,
            table: tableView,
            // A table of contents kept as one element (links-and-navigation.md "Table of contents").
            [CONTENTS]: contentsView,
            [EQUATION]: equationView,
            [PICTURE]: pictureView(
              {
                media: (key) => TextDocumentState.media(doc, key),
                ...galleryPicturesOf(where),
                drawing: drawsDrawings ? drawingHosts.attach : undefined,
                bar: true,
              },
              {
                can: () => pictureSizing.current.can(),
                room: () => pictureSizing.current.room(),
                resize: (pos, size) => pictureSizing.current.resize(pos, size),
                crop: (pos, next) => pictureSizing.current.crop(pos, next),
                rotate: (pos, rotation) => pictureSizing.current.rotate(pos, rotation),
                move: (pos, by) => pictureSizing.current.move(pos, by),
              },
            ),
          },
          // Read only in Viewing (or for a Viewer), yet still focusable: the keyboard reads it, and its shortcuts work.
          attributes: () => ({
            role: 'textbox',
            'aria-multiline': 'true',
            'aria-label': 'Document body',
            'aria-readonly': live.current.textWrites ? 'false' : 'true',
            tabindex: '0',
            // Spaces and line breaks show as typed; the caret is the focus mark, as in any word processor.
            class: 'text-document-body whitespace-pre-wrap break-words outline-none',
            // The document's default family and size (fonts.md "Substitution").
            style: documentTextStyle(TextDocumentState.defaults(doc, live.current.format).text),
          }),
        });
        editor.current = view;
        setEditorView(view);
        if (keptPlace.current) KeptPlace.restore(keptPlace.current, view, scroller.current);
        keptPlace.current = null;
        setShownTab(firstTab);
        held.showTab(firstTab);
        // Another document tab shown: the editor bound to its body, the caret at its start, its top in view.
        showTab.current = (tab) => {
          view.updateState(stateFor(tab));
          view.dispatch(view.state.tr.setSelection(Selection.atStart(view.state.doc)));
          scroller.current?.scrollTo?.({ top: 0 });
          changes.touch();
          setShownTab(tab);
          held.showTab(tab);
        };
        setSaveFacts(binding.saveFacts);
        setDropped(binding.dropped ?? null);
        const offWaits = binding.onWaitsForUnlock?.(lockRefused);
        liveDoc.current = doc;
        setTabsStore(textDocumentTabsStore(doc));
        // The body bound to another fragment of the same tab: a preview's settled copy, or the live writing again.
        // What reads the writing (cards, the outline) reads it again, as when another tab is shown.
        bindBody.current = (fragment) => {
          view.updateState(
            EditorState.create({ schema: textDocumentSchema, plugins: pluginsFor(fragment) }),
          );
          changes.touch();
        };
        teardown = () => {
          bindBody.current = () => {};
          showTab.current = () => {};
          editor.current = null;
          setEditorView(null);
          setSaveFacts(null);
          setDropped(null);
          offWaits?.();
          setTabsStore(null);
          liveDoc.current = null;
          view.destroy();
          held.release();
        };
        setState('ready');
        // The writing is in: what is fetched ahead may come now (lib/open-path/opened-content.ts).
        noteOpenedContentDrawn('text-document');
        debugLog('[text-document] surface ready', {
          documentId,
          tabId,
          ms: Math.round(performance.now() - started),
        });
      })
      .catch((error: unknown) => {
        if (cancelled) return;
        setFailure(openingFailure(error));
        setState('failed');
        debugLog('[text-document] surface failed', { documentId, tabId, error: String(error) });
      });
    return () => {
      cancelled = true;
      teardown();
    };
  }, [
    ownerId,
    documentId,
    tabId,
    shareCode,
    attempt,
    local,
    changes,
    emojiColonPlugin,
    drawsDrawings,
    drawingHosts,
    bindBody,
    spellingSource.source,
    lockRefused,
  ]);

  useEffect(() => {
    // Viewing draws no one's caret, as Google's (review.md "What a Viewer receives").
    if (state === 'ready' && editor.current)
      setTextDocumentPeers(editor.current, reviews ? peers : NO_PEERS);
  }, [peers, state, reviews]);

  // The page drawn at its setup, and the ruler that sets its margins, indents and tab stops (editing-surface.md
  // "The ruler", page-layout.md "Page setup").
  const page = useTextDocumentPageSetup({
    view: editorView,
    liveDoc,
    format,
    ready: state === 'ready',
    writes,
    ownerId,
    subscribeCaret: changes.subscribeCaret,
  });
  // Tools > Line numbers' panel (page-layout.md "Line numbers").
  const lineNumbers = useTextDocumentLineNumbers({
    view: editorView,
    liveDoc,
    format,
    writes,
    first: page.section,
    subscribe: changes.subscribeCaret,
  });
  // Format > Table > Table properties (tables.md "Table properties").
  const tableProperties = useTextDocumentTableProperties({
    view: editorView,
    writes,
    subscribe: changes.subscribeCaret,
    toggle: panels.actions[TABLE_PROPERTIES_ITEM],
  });
  const lengthUnit = useMemo(() => indentUnit(), []);
  // Pageless, the page is drawn as a column at the text width (page-layout.md "Pageless").
  // View > Text width, a person's own (page-layout.md "Pageless").
  const textWidth = useTextDocumentTextWidth(page.pageless);
  const column = usePagelessColumn(scroller, scale, page.pageless, textWidth.width);
  // Printed, a pageless document is laid on pages with the pages' setup (page-layout.md "Pageless").
  const drawn =
    page.pageless && printing === null
      ? pagelessSetup(page.section.setup, column)
      : page.section.setup;
  // Pages are laid out unless pageless or on a phone, where the writing flows to the window.
  const wide = useMediaQuery('(min-width: 640px)');
  // View > Show print layout, a person's own (page-layout.md "Print layout"): off, one sheet as on a phone.
  const printLayout = useTextDocumentViewToggle(PRINT_LAYOUT_TOGGLE);
  const paginated = printing !== null || (!page.pageless && wide && printLayout.shown);
  // Without pages, the footnotes under the writing (page-layout.md "Footnotes").
  const endNotes = useTextDocumentEndNotes(
    editorView,
    !paginated && state === 'ready',
    changes.subscribe,
  );
  // Headers, footers and footnotes drawn on the pages, and one edited in place (page-layout.md "Headers and footers",
  // "Footnotes"); while one is edited, the toolbar, the Format menu and Edit act on it.
  const headers = useTextDocumentPageStories({
    view: editorView,
    liveDoc,
    format,
    pages: paginated && state === 'ready' ? pageList : null,
    writes,
    suggests,
    makes: canEdit && !preview.previewing,
    suggesting: suggesting.dispatch,
    endNotes,
    heights: storyHeights,
    caret: changes.plugin,
    caretSection: page.caret.index,
    gallery,
    drawnDoc: preview.drawn,
    spelling: spellingSource.source,
  });
  const { activeView } = headers;
  // The context menu on a misspelt word, Tools > Spelling and grammar and the misspelling keys (tools.md).
  const spelling = useTextDocumentSpelling({
    spelling: spellingSource,
    view: editorView,
    activeView,
    textWrites,
    ownerId: scope.ownerId,
  });
  // Edit > Cut, Copy, Paste (text-and-paragraphs.md "Clipboard"); the editor's plugin tells it of a paste's losses.
  const clipboard = useTextDocumentClipboard(activeView, textWrites);
  // Tools > Preferences (tools.md "Preferences"); the writing reads the aids it keeps.
  const preferences = useTextDocumentPreferences(editorView, ownerId);
  useLayoutEffect(() => {
    typingAids.current = preferences.read;
  });
  useLayoutEffect(() => {
    clipboardLeftOut.current = clipboard.onLeftOut;
  });
  // Format > Text and the toolbar's text controls (text-and-paragraphs.md "Text formatting").
  const formatting = useTextDocumentFormatting(activeView, liveDoc, format, textWrites);
  // A family from Google Fonts that the text names loads from there (fonts.md "Substitution").
  useGoogleDocumentFonts(editorView, liveDoc, format, changes.subscribe);
  // Format > Paragraph styles and the Styles control, the paragraphs drawn in their styles.
  const paragraphStyles = useTextDocumentParagraphStyles(
    activeView,
    liveDoc,
    format,
    listWrites,
    ownerId,
  );
  // Format > Align & indent, the toolbar's Align and indent controls, and Indentation options.
  // Format > Bullets & numbering and the toolbar's list buttons (lists.md).
  const lists = useTextDocumentLists(activeView, liveDoc, listWrites);
  const paragraphs = useTextDocumentParagraphs(
    activeView,
    liveDoc,
    format,
    textWrites,
    lists.stepLevel,
  );
  // Format > Columns (page-layout.md "Columns").
  const columns = useTextDocumentColumns({
    view: editorView,
    liveDoc,
    format,
    writes,
    // Dimmed while a header, footer or footnote is edited, as breaks are.
    pageless: page.pageless || headers.editing !== null || headers.note !== null,
    caretSetup: page.caret.section.setup,
  });
  // The frame the pages need, each page at its section's size (page-layout.md "Laying out").
  const sheets = paginated && state === 'ready' ? sheetsFrame(pageList) : null;
  // The ruler shows the section the caret is in, and its margins set that section's.
  const rulerSetup = page.pageless ? drawn : page.caret.section.setup;
  useLayoutEffect(() => {
    layout.current = { setup: page.section.setup, pages: paginated };
    if (editorView && !editorView.isDestroyed) relayoutPages(editorView);
  }, [editorView, page.section.setup, paginated]);
  const ruler = useTextDocumentViewToggle(RULER_TOGGLE);
  // Hide the menus and View > Full screen (editing-surface.md "Compact and full screen").
  const compact = useTextDocumentViewToggle(COMPACT_TOGGLE);
  const fullScreen = useTextDocumentFullScreen({ root, focusWriting: giveWritingKeys });
  useEffect(() => {
    leaveFullScreen.current = fullScreen.leave;
  }, [fullScreen.leave]);
  // View > Show non-printing characters (text-and-paragraphs.md "Non-printing characters").
  const marks = useTextDocumentViewToggle(NON_PRINTING_TOGGLE);
  useEffect(() => {
    if (editorView && !editorView.isDestroyed) {
      setNonPrinting(editorView, marks.shown && printing === null);
      // Breaks shown take room on the page (page-layout.md "Breaks").
      relayoutPages(editorView);
    }
  }, [editorView, marks.shown, printing]);
  const readRulerFormatting = useCallback(
    () =>
      liveDoc.current
        ? {
            styles: TextDocumentState.styles(liveDoc.current, format),
            defaults: TextDocumentState.defaults(liveDoc.current, format),
          }
        : null,
    [format],
  );
  // Writing in the body: not in a header, a footer or a note (page-layout.md "Editing headers and footers"); suggesting
  // there; and either, for what goes in the writing as a suggestion too (review.md "Objects in a line").
  const bodyWrites = writes && headers.editing === null && headers.note === null;
  const bodySuggests = suggests && headers.editing === null && headers.note === null;
  const bodyInserts = bodyWrites || bodySuggests;
  // Insert > Break (page-layout.md "Breaks"); its page and column breaks while suggesting (review.md "Breaks and lines").
  const breakActions = useTextDocumentBreaks(
    editorView,
    liveDoc,
    format,
    bodyWrites,
    bodySuggests,
    page.pageless ? 1 : Columns.of(page.caret.section.setup).count,
  );
  // Insert > Horizontal line (objects.md "Horizontal line").
  const lineActions = useMemo(
    () => horizontalLineActions(editorView, bodyInserts),
    [editorView, bodyInserts],
  );
  // Insert > Symbols > Equation and View > Show equation toolbar (objects.md "Equations in the editor"), in the body;
  // an equation put in turns the toolbar on.
  const equationToolbar = useTextDocumentViewToggle(EQUATION_TOOLBAR_TOGGLE);
  const equationInsert = useMemo(
    () => ({
      ...equationActions(editorView, bodyInserts, () => showViewToggle(EQUATION_TOOLBAR_TOGGLE)),
      ...(bodyInserts ? equationToolbar.actions : {}),
    }),
    [editorView, bodyInserts, equationToolbar.actions],
  );
  // Insert > Bookmark, a bookmark's card, and going to one (links-and-navigation.md "Bookmarks"), in the body.
  const bookmarks = useTextDocumentBookmarks({
    view: editorView,
    writes: bodyInserts,
    ready: state === 'ready',
    documentId,
    subscribe: changes.subscribeCaret,
  });
  // The styles a heading's level is read through (the outline, heading links).
  const readStyles = useCallback(
    (): readonly Style[] =>
      liveDoc.current ? TextDocumentState.styles(liveDoc.current, format) : [],
    [format],
  );
  // The document tabs: the one shown, the others, adding and stepping (links-and-navigation.md "Document tabs in the
  // outline"); a new tab's one paragraph in Normal text.
  const normalStyle = useCallback(
    () =>
      Styles.idOfRole(readStyles(), 'normal') ?? Styles.idOfRole(Styles.builtIn(format), 'normal')!,
    [readStyles, format],
  );
  const tabs = useTextDocumentTabs({
    store: tabsStore,
    documentId,
    shown: shownTab,
    showTab,
    canEdit: writes,
    normalStyle,
  });
  useLayoutEffect(() => {
    stepTabs.current = tabs.step;
  }, [tabs.step]);
  const summary = useTextDocumentSummary({ liveDoc, ready: state === 'ready', canEdit: writes });
  // Copy heading link, the link editor's headings, and going to one (links-and-navigation.md "Heading links").
  const headingLinks = useTextDocumentHeadingLinks({
    view: editorView,
    writes: bodyWrites,
    ready: state === 'ready',
    documentId,
    readStyles,
    subscribe: changes.subscribeCaret,
    bookmarks: bookmarks.places,
  });
  // Insert > Link, the link card and Open link (links-and-navigation.md "Links"), in whichever writing has the caret.
  const links = useTextDocumentLinks({
    view: activeView,
    writes: textWrites,
    documents,
    subscribe: changes.subscribeCaret,
    showCard: preferences.aids.linkDetails,
    inDocument: headingLinks.places,
  });
  // Insert > Symbols > Special characters and Insert > Emoji (objects.md), in whichever writing has the caret.
  const characterDialogs = useTextDocumentCharacterDialogs(activeView, textWrites);
  // Comment threads, their keys and panel, and the suggestion cards (review.md); an Editor accepts and rejects in a mode
  // that shows suggestions, whoever suggests takes back their own.
  // The headers', footers' and notes' suggestions' cards (review.md "In a header, footer or note"); none while
  // previewing, as the body's.
  const { stories: drawnStories, open: openStory } = headers;
  const suggestionStories = useMemo(
    () =>
      preview.previewing || !reviews
        ? null
        : {
            writings: drawnStories.writings,
            subscribe: drawnStories.subscribe,
            reveal: drawnStories.reveal,
            open: openStory,
          },
    [preview.previewing, reviews, drawnStories, openStory],
  );
  const suggestionRights = useMemo(
    () => ({
      accepts: canEdit && mode !== 'viewing',
      ownKey: suggestsMode ? (commenter?.key ?? null) : null,
    }),
    [canEdit, mode, suggestsMode, commenter],
  );
  const {
    threads,
    threadKeys,
    commentsPanel,
    suggestions,
    panel: reviewPanel,
    actions: reviewActions,
    go: goToReview,
  } = useTextDocumentReview({
    view: editorView,
    activeView,
    doc: liveDoc,
    ready: state === 'ready',
    tab: shownTab ?? FIRST_DOCUMENT_TAB_ID,
    tabs: tabs.list,
    showTab: tabs.show,
    // No one comments while previewing (a thread would anchor in the copy) or in Viewing.
    commenter: preview.previewing || !reviews ? null : commenter,
    rights: suggestionRights,
    panelOpen: panels.open.right === COMMENTS_PANEL.id,
    arrival,
    subscribe: changes.subscribe,
    onMentioned: mentions?.onMentioned,
    onAssigned: mentions?.onAssigned,
    textWidth: Columns.width(page.caret.section.setup),
    preview,
    stories: suggestionStories,
    shown: reviews,
    notify: suggesting.notify,
  });
  useEffect(() => {
    selectThreadRef.current = threads.select;
  });
  // Insert > Table (tables.md "Inserting"), at the caret's section's column width.
  const tableActions = useTextDocumentTables(
    editorView,
    bodyInserts,
    Columns.width(page.caret.section.setup),
    bodySuggests,
  );
  // Insert > Building blocks (objects.md "Building blocks"), in the body, at the caret's text width.
  const buildingBlocks = useTextDocumentBuildingBlocks(
    editorView,
    liveDoc,
    format,
    bodyWrites,
    Columns.width(page.caret.section.setup),
  );
  // Insert > Table of contents (links-and-navigation.md "Table of contents").
  const contents = useTextDocumentContents({
    view: editorView,
    writes: bodyInserts,
    liveDoc,
    format,
    pageless: page.pageless,
    textWidth: Columns.width(page.caret.section.setup),
    subscribe: changes.subscribeCaret,
    openOptions: () => panels.reveal(TABLE_OF_CONTENTS_PANEL),
  });
  // Insert > Image, and picture files pasted or dropped, in the room the caret's text has (objects.md "Inserting").
  const pictureRoom = useMemo(
    () => roomForPictures(page.caret.section.setup),
    [page.caret.section.setup],
  );
  // The deployment's optional features: email (notifications), pictures fetched by address (By URL).
  const { emailEnabled, imagesByUrl } = useCapabilities();
  const pictures = useTextDocumentPictures({
    view: editorView,
    liveDoc,
    ownerId,
    documentId,
    // Suggested while suggesting, an Editor's and a Participant's alike (review.md "Pictures").
    canEdit: bodyInserts,
    room: pictureRoom,
    byUrl: imagesByUrl,
  });
  useLayoutEffect(() => {
    takePictureFiles.current = pictures.take;
  });
  // Insert > Watermark's panel, and the watermark every page draws (page-layout.md "Watermark").
  const watermark = useTextDocumentWatermark({
    view: editorView,
    liveDoc,
    ready: state === 'ready',
    writes,
    format,
    gallery,
    bring: pictures.bring,
  });
  // Who suggests in the body, for drawings put in or changed while suggesting (review.md "Drawings").
  const commenterKey = commenter?.key ?? null;
  const drawingSuggester = useMemo(
    () => (bodySuggests && commenterKey ? { key: commenterKey } : null),
    [bodySuggests, commenterKey],
  );
  // Insert > Drawing > New, and a drawing placed once made (objects.md "Drawings"): an Editor's, suggested while
  // suggesting.
  const drawings = useTextDocumentDrawings({
    view: editorView,
    tabId: scope.tabId,
    canEdit: bodyWrites || (bodySuggests && canEdit),
    suggester: drawingSuggester,
    shownTab,
    showTab,
    placing: pictures.placing,
    create: createDrawing,
    drawingTabs,
  });
  // Insert > Drawing > From a LiveDoc document: a canvas copied into a new drawing (objects.md "Inserting and editing").
  const drawingFrom = useTextDocumentDrawingFrom({
    ownerId: scope.ownerId,
    start: drawings.start,
    onClosed: giveWritingKeys,
  });
  useLayoutEffect(() => {
    openDrawingAt.current = drawings.open;
  });
  // A drawing's picture shown when a search hit or an address asks (objects.md "The document around it").
  useTextDocumentDrawingReveal({
    view: editorView,
    tabId: scope.tabId,
    ready: state === 'ready',
    liveDoc,
    shownTab,
    showTab,
  });
  // Drawings no picture names, removed once its writing has loaded (objects.md "Deleting").
  // An Editor's, in any mode: a suggestion is settled in Suggesting too (review.md "Drawings").
  useTextDocumentDrawingOrphans({
    ready: state === 'ready',
    canEdit,
    tabId: scope.tabId,
    liveDoc,
    drawingTabs,
  });
  const drawingPictures = useTextDocumentDrawingPictures({ store: drawingHosts });
  // The import report, once after opening a file and from File > Security limitations (files-and-print.md).
  const importReport = useTextDocumentReport({
    doc: tabsStore?.doc ?? null,
    documentId: scope.documentId,
    name: documentName,
  });
  // Focus back in the writing, after a dialog or a mode that took it.
  const focusBody = useCallback(() => focusWriting(editor.current), []);
  // File > Download > PDF document: the pages as laid out (files-and-print.md "Downloading").
  const pdf = useTextDocumentPdf({
    view: editorView,
    root: () => mount.current?.parentElement ?? null,
    pages: pageList,
    readStyles,
    name: documentName,
    printing,
    setPrinting,
    onDone: focusBody,
    place: { ownerId, documentId, local },
  });
  // File > Print, ⌘P and the toolbar's printer, and File > Print preview (files-and-print.md "Printing").
  const print = useTextDocumentPrint({
    make: pdf.make,
    printing,
    setPrinting,
    name: documentName,
    onDone: focusBody,
  });
  const previewing = printing === 'preview';
  // Format > Image and the context menu on a selected picture: Alt text, Replace image (objects.md).
  const pictureEditing = useTextDocumentPictureEditing({
    view: editorView,
    canEdit: bodyWrites,
    subscribe: changes.subscribeCaret,
    bring: pictures.bring,
  });
  // Format > Image > Image options and Reset image, and the handles' drag (objects.md "Working with a picture").
  const pictureSize = useTextDocumentPictureSize({
    view: editorView,
    liveDoc,
    canEdit: bodyWrites,
    subscribe: changes.subscribeCaret,
    toggle: panels.actions[IMAGE_OPTIONS_ITEM],
    room: pictureRoom,
  });
  // Image options' Text wrapping and Position (objects.md "In the editor").
  const picturePlacing = useTextDocumentPicturePlacing({
    view: editorView,
    canEdit: bodyWrites,
    subscribe: changes.subscribeCaret,
    paged: !page.pageless,
  });
  // The selected picture's bar: a drawing's Edit, the wraps and Image options (objects.md "The picture's bar").
  const pictureBar = useTextDocumentPictureBar({
    view: editorView,
    canEdit: bodyWrites,
    subscribe: changes.subscribeCaret,
    open: drawings.open,
    opens: drawingTabs?.opens ?? NO_DRAWING,
    wrap: picturePlacing.wrap,
    options: () => panels.reveal(IMAGE_OPTIONS_PANEL),
  });
  useLayoutEffect(() => {
    pictureSizing.current = {
      can: () => bodyWrites,
      room: () => pictureRoom,
      resize: (pos, size) => pictureSize.resize(pos, size, 'handle'),
      crop: pictureSize.crop,
      rotate: (pos, rotation) => pictureSize.rotate(pos, rotation, 'handle'),
      move: picturePlacing.drag,
    };
  });
  // Tools > Compare documents (review.md "Compare documents").
  const compare = useTextDocumentCompare({
    ownerId,
    documentId,
    tabId,
    shareCode,
    versions: canEdit,
    documentName,
    format,
    liveDoc,
    local,
    defaultName: commenter?.name ?? '',
  });
  // Tools > Notification settings (review.md "Notifications"): a signed-in account's, on a stored document, where
  // email is configured.
  const notifications = useTextDocumentNotifications({
    place: { ownerId, documentId, shareCode },
    offered: emailEnabled && !local && (mentions?.selfUserId ?? null) !== null,
    onClosed: focusBody,
  });
  // Tools > Word count and the count while typing (tools.md "Word count").
  const wordCount = useTextDocumentWordCount({
    view: editorView,
    activeView,
    subscribe: changes.subscribe,
    subscribeCaret: changes.subscribeCaret,
    pages: paginated && state === 'ready' ? pageList.length : null,
    ownerId,
  });
  // Screen reader support and the Accessibility menu (tools.md "Accessibility settings").
  const pagesLaidOut = paginated && state === 'ready' ? pageList.length : null;
  const screenReader = useTextDocumentScreenReader({
    view: editorView,
    activeView,
    liveDoc,
    format,
    pageAt: useCallback(
      (pos: number) =>
        editorView && pagesLaidOut !== null
          ? { page: pageIndexAt(editorView, pos) + 1, pages: pagesLaidOut }
          : null,
      [editorView, pagesLaidOut],
    ),
    threads,
    ownerId,
  });
  // Accessibility > Show live edits (tools.md "Accessibility settings"), read while its panel is open.
  const liveEdits = useTextDocumentLiveEdits({
    view: editorView,
    open: panels.open.right === LIVE_EDITS_PANEL.id,
  });
  const versionHistory = useTextDocumentVersionHistory({
    where: scope,
    local,
    tab: shownTab ?? FIRST_DOCUMENT_TAB_ID,
    format,
    onClosed: focusBody,
    documentName,
    ...(commenter ? { author: { name: commenter.name, color: commenter.colour } } : {}),
  });
  // File > Details (files-and-print.md "Details"), counted as it opens.
  const details = useTextDocumentDetails({
    view: editorView,
    doc: liveDoc,
    facts: chrome?.facts ?? null,
    format,
    pages: pagesLaidOut,
    where: scope,
    local,
    onDone: focusBody,
  });
  // Edit > Undo, Redo and Select all, run by the menus and the shortcut layer (keyboard-shortcuts.md).
  const editorActions = useMemo(
    () =>
      withAliasActions({
        // Undo, Redo and Delete while suggesting too: the undo is the person's own, Delete is rewritten as a suggestion.
        ...textDocumentEditorActions(activeView, { canEdit: textWrites }),
        ...clipboard.actions,
        ...preferences.actions,
        ...formatting.actions,
        ...paragraphStyles.actions,
        ...paragraphs.actions,
        ...lists.actions,
        ...modeActions,
        ...panels.actions,
        ...ruler.actions,
        ...compact.actions,
        ...fullScreen.actions,
        ...language.actions,
        ...marks.actions,
        ...textWidth.actions,
        [PRINT_LAYOUT_TOGGLE.item]: {
          ...printLayout.actions[PRINT_LAYOUT_TOGGLE.item]!,
          disabled: page.pageless,
        },
        ...page.actions,
        ...columns.actions,
        ...breakActions,
        ...lineActions,
        ...tabs.actions,
        ...equationInsert,
        ...characterDialogs.actions,
        ...reviewActions,
        ...compare.actions,
        ...versionHistory.actions,
        ...notifications.actions,
        ...wordCount.actions,
        ...screenReader.actions,
        ...spelling.actions,
        ...links.actions,
        ...bookmarks.actions,
        // Ctrl+Alt+E, P: the link's or bookmark's card takes the focus (office-shell.md "Shortcut layer").
        ...POPUP_FOCUS_ACTIONS,
        ...headingLinks.actions,
        ...tableActions,
        ...buildingBlocks,
        ...contents.actions,
        ...pictures.actions,
        ...drawings.actions,
        ...drawingFrom.actions,
        ...agents.actions,
        ...pictureEditing.actions,
        ...pictureSize.actions,
        ...tableProperties.actions,
        ...headers.actions,
        ...importReport.actions,
        ...pdf.actions,
        ...print.actions,
        ...details.actions,
        ...TEXT_DOCUMENT_NEW_ACTIONS,
      }),
    [
      importReport.actions,
      pdf.actions,
      print.actions,
      details.actions,
      breakActions,
      lineActions,
      tabs.actions,
      equationInsert,
      characterDialogs.actions,
      reviewActions,
      compare.actions,
      versionHistory.actions,
      notifications.actions,
      wordCount.actions,
      screenReader.actions,
      spelling.actions,
      links.actions,
      bookmarks.actions,
      headingLinks.actions,
      tableActions,
      buildingBlocks,
      contents.actions,
      pictures.actions,
      drawings.actions,
      drawingFrom.actions,
      agents.actions,
      pictureEditing.actions,
      pictureSize.actions,
      tableProperties.actions,
      columns.actions,
      headers.actions,
      page.actions,
      ruler.actions,
      compact.actions,
      fullScreen.actions,
      language.actions,
      marks.actions,
      textWidth.actions,
      printLayout.actions,
      page.pageless,
      activeView,
      textWrites,
      formatting.actions,
      paragraphStyles.actions,
      paragraphs.actions,
      lists.actions,
      modeActions,
      panels.actions,
      clipboard.actions,
      preferences.actions,
    ],
  );
  // The toolbar's choice controls: Styles, Align and spacing, the list buttons' grids and Insert image's list.
  const choices = useMemo(
    () =>
      paragraphStyles.choices || paragraphs.choices
        ? {
            ...paragraphStyles.choices,
            ...paragraphs.choices,
            ...lists.choices,
            ...pictures.choices,
          }
        : null,
    [paragraphStyles.choices, paragraphs.choices, lists.choices, pictures.choices],
  );
  // The caret, for the context menu on text.
  const caret = useMemo(
    () =>
      editorView
        ? {
            point: () => textDocumentCaretPoint(editorView),
            place: (point: { x: number; y: number }) => placeTextDocumentCaret(editorView, point),
          }
        : null,
    [editorView],
  );

  // The save status's details say the last edit, which opens version history (editing-surface.md "The title row").
  const { saveDetails } = versionHistory;
  const shownSaveStatus = useMemo(
    () => (saveDetails && saveStatus ? { ...saveStatus, details: saveDetails } : saveStatus),
    [saveStatus, saveDetails],
  );
  // A mode change re-reads whether the writing is editable.
  useEffect(() => {
    if (editorView && !editorView.isDestroyed) editorView.setProps({});
  }, [editorView, writes]);

  // File > Convert (standard-mapping.md "Conversion"): the body's undo manager holds the step, for an Editor.
  const conversion = useMemo(
    () => ({
      undoManager: () =>
        (editorView && yUndoPluginKey.getState(editorView.state)?.undoManager) ?? null,
      setFormat: canEdit ? setFormat : null,
    }),
    [editorView, canEdit, setFormat],
  );

  // Help > Report abuse (docs/specs/016-platform/abuse-reports.md): a hosted document's, read on opening; none in This
  // Browser, which no one else can see.
  const abusePlace = useMemo(
    () =>
      local
        ? null
        : () =>
            officeAbusePlace(
              scope,
              tabName,
              window.location.href,
              editor.current?.state.selection ?? null,
            ),
    [local, scope, tabName],
  );

  return (
    <div
      ref={root}
      className="office-shell flex min-h-0 flex-1 flex-col bg-(--office-ground)"
      data-text-document-surface={state}
    >
      {print.bar}
      {fullScreen.exitButton}
      {previewing ? null : (
        <TextDocumentTitleRow
          compact={compact.shown}
          fullScreen={fullScreen.on}
          scope={scope}
          documentName={documentName}
          format={format}
          level={levelInMode(TEXT_DOCUMENT_MODES, level, mode)}
          proposals={proposals}
          editorActions={editorActions}
          mode={modeChoice}
          caret={caret}
          keyScope={root}
          localDoc={local ? () => liveDoc.current : null}
          liveDoc={local ? null : () => liveDoc.current}
          drawDrawing={drawingTabs?.draw ?? null}
          chrome={chrome}
          // Only a session that may change nothing saves nothing, so shows no save status.
          saveStatus={canEdit || commenter ? shownSaveStatus : null}
          zoom={zoom}
          fontSize={formatting.fontSize}
          fontFamily={formatting.fontFamily}
          colours={formatting.colours}
          choices={choices}
          refresh={changes.subscribeCaret}
          screenReader={screenReader.on}
          conversion={conversion}
          abusePlace={abusePlace}
          onFollow={(personId) =>
            editorView ? scrollToTextDocumentPeer(editorView, personId) : false
          }
        />
      )}
      {versionHistory.mode}
      {paragraphs.dialog}
      {language.dialog}
      {drawingFrom.dialog}
      {agents.dialog}
      {clipboard.dialog}
      {pictures.dialog}
      {importReport.dialog}
      {pdf.dialog}
      {print.dialog}
      {pictureEditing.dialog}
      {preferences.dialog}
      {notifications.dialog}
      {page.dialog}
      {columns.dialog}
      {headers.optionsDialog}
      {headers.pageNumbersDialog}
      {lists.dialog}
      {characterDialogs.dialog}
      {links.editor}
      {links.card}
      {links.status}
      {bookmarks.card}
      {contents.bar}
      {drawingPictures}
      {pictureBar}
      {bookmarks.status}
      {headingLinks.status}
      {threads.status}
      <TextDocumentEmojiColonList view={editorView} list={emojiColonList} />
      <TextDocumentDroppedNotice source={dropped} onPutAway={() => editorView?.focus()} />
      {limitReached ? (
        <p
          role="status"
          className="border-b border-amber-300 bg-amber-50 px-4 py-2 text-center text-body text-amber-900 dark:border-amber-700 dark:bg-amber-950 dark:text-amber-100"
        >
          {TEXT_DOCUMENT_LIMIT_NOTICES[limitReached]}
        </p>
      ) : null}
      {lockNotice}
      {clipboard.notice}
      {suggesting.notice}
      {pictures.notice}
      {spelling.notice}
      {equationToolbar.shown && bodyInserts && state === 'ready' && editorView && !previewing ? (
        <TextDocumentEquationToolbar
          onNew={() => newEquationFromToolbar(editorView)}
          onPick={(node) => writeFromEquationToolbar(editorView, node)}
        />
      ) : null}
      <OfficePanelLayout
        left={
          !previewing && panels.open.left === 'outline' ? (
            <OfficePanel
              spec={OUTLINE_PANEL}
              onClose={() => panels.close('left')}
              focusNonce={panels.focusNonce}
            >
              <TextDocumentOutline
                view={editorView}
                changes={changes}
                readStyles={readStyles}
                tabs={tabs}
                summary={summary}
              />
            </OfficePanel>
          ) : null
        }
        right={
          previewing ? null : (
            <TextDocumentRightPanel
              panels={panels}
              liveEdits={liveEdits}
              lineNumbers={lineNumbers}
              watermark={watermark}
              tableProperties={{ ...tableProperties, unit: lengthUnit }}
              imageOptions={{
                picture: pictureSize.picture,
                unit: lengthUnit,
                apply: pictureSize.apply,
                turn: pictureSize.turn,
                reset: pictureSize.reset,
                colour: pictureSize.colour,
                placing: picturePlacing,
              }}
              contents={contents}
              comments={{
                ...commentsPanel,
                self: { key: commenter?.key ?? '', userId: mentions?.selfUserId ?? null },
                canComment: commenter !== null,
                go: goToReview,
                reopen: (id) => threads.resolve(id, false),
              }}
            />
          )
        }
      >
        <div className="relative flex min-h-0 flex-1 flex-col">
          {reviewPanel.open && state === 'ready' && !previewing ? (
            <TextDocumentReviewPanel {...reviewPanel.props} />
          ) : null}
          {compare.dialog}
          {state === 'ready' ? spelling.card : null}
          {spelling.dialog}
          {state === 'ready' && !previewing ? wordCount.box : null}
          {state === 'ready' ? wordCount.dialog : null}
          {state === 'ready' ? details.dialog : null}
          {screenReader.dialog}
          {screenReader.region}
          <div
            ref={scroller}
            // The pages are the main region, holding the body's text box (editing-surface.md "Accessibility").
            role="main"
            data-region="document"
            // The writing in the document's language, for screen readers and the browser's own check (WCAG 3.1.2).
            lang={language.language ?? undefined}
            // Pageless, the page's colour fills the document's whole area (page-layout.md "Pageless"). Its scroll padding
            // keeps what is scrolled into sight below the ruler standing over it.
            style={page.pageless ? pageBox(page.section.setup) : undefined}
            className={`min-h-0 flex-1 overflow-y-auto scroll-pt-8 ${page.pageless ? 'text-document-pageless-ground' : 'pb-6'}`}
          >
            {ruler.shown && state === 'ready' && !previewing && !fullScreen.on ? (
              <TextDocumentRuler
                view={editorView}
                readFormatting={readRulerFormatting}
                setup={rulerSetup}
                pageless={page.pageless}
                onSetup={page.setCaretSetup}
                scale={scale}
                canEdit={writes}
                refresh={changes.subscribeCaret}
                guideHeight={() => scroller.current?.clientHeight ?? 0}
              />
            ) : null}
            {state === 'failed' ? (
              <div
                role="alert"
                className="mx-auto mt-16 max-w-sm text-center text-body text-slate-700 dark:text-slate-200"
              >
                <p>{failure}</p>
                <Button
                  className="mt-3"
                  onClick={() => {
                    setState('loading');
                    setAttempt((n) => n + 1);
                  }}
                >
                  Try Again
                </Button>
              </div>
            ) : null}
            {/* The page: a fixed width and a page's height before the state arrives, so nothing shifts as it does. */}
            <TextDocumentMargin
              view={editorView}
              threads={threads}
              selfUserId={mentions?.selfUserId ?? null}
              keys={threadKeys}
              suggestions={suggestions}
              storyTop={drawnStories.topOf}
              commenter={reviews ? commenter : null}
              subscribe={changes.subscribe}
              subscribeCaret={changes.subscribeCaret}
            >
              <div
                // CSS zoom scales the page and its layout box alike, so the scroller scrolls the page as drawn. Its width and
                // margins are its setup's; a phone flows it to the window (editing-surface.md "Phone and tablet").
                style={{
                  zoom: scale,
                  ...pageBox(drawn),
                  ...(sheets
                    ? { '--pages-width': `${sheets.width}px`, minHeight: `${sheets.height}px` }
                    : { '--pages-width': 'var(--page-width)' }),
                }}
                data-page-format={page.pageless ? 'pageless' : 'pages'}
                data-editing-story={headers.editing?.kind}
                onDoubleClick={(event) => headers.onDoubleClick(event, scale)}
                data-pages={paginated ? pageList.length : undefined}
                data-laid-out={paginated ? 'pages' : 'flow'}
                data-printing={printing ?? undefined}
                className={`relative isolate mx-auto w-(--pages-width) max-w-full text-document-page px-6 py-10 text-[11pt] leading-[1.15] ${page.pageless ? '' : 'mt-6 min-h-(--page-height)'} ${state === 'failed' ? 'hidden' : ''}`}
              >
                <TextDocumentPaper
                  pages={paginated && state === 'ready' ? pageList : null}
                  shadow={!page.pageless}
                  watermark={watermarkLook(
                    watermark.watermark,
                    page.section.setup,
                    watermark.picture,
                  )}
                />
                {state === 'loading' ? (
                  <p className="text-(--office-muted)" aria-live="polite">
                    Loading the text document…
                  </p>
                ) : null}
                <div ref={mount} />
                <TextDocumentSheets
                  pages={paginated && state === 'ready' ? pageList : null}
                  storyHost={headers.storyHost}
                  editing={headers.editing}
                  editingBox={headers.box}
                  editingBar={headers.bar}
                />
                <TextDocumentPageNotes
                  pages={paginated && state === 'ready' ? pageList : null}
                  editing={headers.note}
                  box={headers.noteBox}
                  onPress={headers.onNotePress}
                />
                <TextDocumentEndNotes
                  notes={endNotes}
                  editing={headers.note}
                  box={headers.noteBox}
                  onPress={headers.onNotePress}
                />
              </div>
            </TextDocumentMargin>
          </div>
        </div>
      </OfficePanelLayout>
    </div>
  );
}
