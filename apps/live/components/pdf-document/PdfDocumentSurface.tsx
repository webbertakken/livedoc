'use client';

// A PDF document's surface (docs/specs/035-pdf-documents/reading-surface.md; opening.md; marks.md): the office
// shell's title row, menus and toolbar filled for a PDF, and under them the pages, or what is said when there are
// none to show. The pages are the engine's pictures, drawn in a worker; the chrome is the shell's tokens in both
// schemes, and a page is as its file says.
import type { BlobKey } from '@livedoc/document';
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type KeyboardEvent,
} from 'react';
import type { AccessLevel } from '@livedoc/api-schema';
import { Mark, type CustomStampRecord, type PageInfo } from '@livedoc/pdf-documents';
import type { OfficeChrome } from '@/components/office/office-chrome';
import { OfficePanelLayout } from '@/components/office/OfficePanel';
import { OfficeTitleRow } from '@/components/office/OfficeTitleRow';
import { useOfficeAbusePlace } from '@/components/office/useOfficeAbusePlace';
import type { PdfDocumentScope } from '@/lib/api/pdf-documents';
import type { OfficeActions } from '@/lib/office/office-catalogue';
import { levelInMode } from '@/lib/office/office-mode';
import { useOfficeMode } from '@/lib/office/useOfficeMode';
import { useOfficePanels } from '@/lib/office/useOfficePanels';
import { openEmbeddedPdf } from '@/lib/pdf-document/open-embedded-pdf';
import { UNTITLED_PDF } from '@/lib/pdf-document/open-pdf-file';
import { sendBlob } from '@/lib/blob-store/send-blob';
import { watchPdfBudget, type PdfStoredAsking } from '@/lib/pdf-document/pdf-budget-replacement';
import type { PdfStoredRoom } from '@/lib/pdf-document/pdf-stored-replacement';
import { usePdfFlatten } from '@/lib/pdf-document/usePdfFlatten';
import { customStampPicture } from '@/lib/pdf-document/custom-stamps';
import { usePdfCertificateSigning } from '@/lib/pdf-document/usePdfCertificateSigning';
import { usePdfTimeStampAuthority } from '@/lib/pdf-document/pdf-time-stamp-relay';
import { usePdfCertificatePlace } from '@/lib/pdf-document/usePdfCertificatePlace';
import { CHOOSE_PLACE_COPY } from '@/lib/pdf-document/certificate-signing-copy';
import { FLATTEN_WARNING, FLATTEN_WARNING_HERE } from '@/lib/pdf-document/pdf-flatten';
import { pdfLocalStoredRoom } from '@/lib/pdf-document/pdf-local-stored-room';
import { PdfStoredFiles } from '@/lib/pdf-document/pdf-document-bus';
import { startPdfEngineWorker } from '@/lib/pdf-document/pdf-engine-client';
import { pdfBlobSendOf, pdfReadsOf, type PdfHome } from '@/lib/pdf-document/pdf-home';
import { useCapabilities } from '@/hooks/persistence/useCapabilities';
import type { BindPdfLiveChanges } from '@/lib/pdf-document/pdf-live-binding';
import { pdfLocalBinding } from '@/lib/pdf-document/pdf-local-binding';
import { lookControls } from '@/lib/pdf-document/pdf-look-controls';
import { pdfChangeableStore } from '@/lib/pdf-document/pdf-changeable-marks';
import { pdfMarksStore } from '@/lib/pdf-document/pdf-marks-store';
import { usePdfFileMarksHidden } from '@/lib/pdf-document/usePdfFileMarksHidden';
import { usePdfFieldValues } from '@/lib/pdf-document/usePdfFieldValues';
import { usePdfFields } from '@/lib/pdf-document/usePdfFields';
import { droppedChangeCopy, lostChangesCopy } from '@/lib/pdf-document/pdf-surface-copy';
import { usePdfDownload } from '@/lib/pdf-document/usePdfDownload';
import { usePdfSurfacePrint } from '@/lib/pdf-document/usePdfSurfacePrint';
import { usePdfDarkPages } from '@/lib/pdf-document/usePdfDarkPages';
import { usePdfMarkRestyle } from '@/lib/pdf-document/usePdfMarkRestyle';
import { usePdfKeyPlacing } from '@/lib/pdf-document/usePdfKeyPlacing';
import { usePdfMarkSelection } from '@/lib/pdf-document/usePdfMarkSelection';
import { usePdfMarkTools } from '@/lib/pdf-document/usePdfMarkTools';
import { isFillTool } from '@/lib/pdf-document/pdf-fill-pick';
import { usePdfNoFieldsNotice } from '@/lib/pdf-document/usePdfNoFieldsNotice';
import { pdfXfaNotice } from '@/lib/pdf-document/pdf-notices';
import { usePdfMarkProperties } from '@/lib/pdf-document/usePdfMarkProperties';
import { usePdfMarkTurns } from '@/lib/pdf-document/usePdfMarkTurns';
import { usePdfFullScreen } from '@/lib/pdf-document/usePdfFullScreen';
import { PdfLookContext } from '@/lib/pdf-document/pdf-look';
import { PdfStampPicturesContext } from '@/lib/pdf-document/pdf-stamp-pictures';
import { usePdfReadMode } from '@/lib/pdf-document/usePdfReadMode';
import { pdfPresencePeersOf, usePdfPresencePeers } from '@/lib/pdf-document/pdf-presence-store';
import { usePdfPresencePlace } from '@/lib/pdf-document/usePdfPresencePlace';
import { settlePdfDrafts, usePdfDraftPeers } from '@/lib/pdf-document/pdf-draft-store';
import { usePdfDraftSend } from '@/lib/pdf-document/usePdfDraftSend';
import {
  DOWNLOAD_PDF,
  DOWNLOAD_PDF_FLATTENED,
  GO_TO_PAGE,
  PDF_MENUS,
  REDO,
  UNDO,
} from '@/lib/pdf-document/pdf-menus';
import { pdfLimitedLevel } from '@/lib/pdf-document/pdf-limits';
import { PDF_MODES } from '@/lib/pdf-document/pdf-modes';
import {
  FIELDS_PANEL,
  PDF_PANELS,
  SIGNATURES_PANEL,
  THUMBNAILS_PANEL,
} from '@/lib/pdf-document/pdf-panels';
import { signatureChip, signedNotice } from '@/lib/pdf-document/pdf-signatures';
import { usePdfSignatures } from '@/lib/pdf-document/usePdfSignatures';
import { PdfSignatureChip } from './PdfSignatureChip';
import { pdfRoomBinding, type PdfFrame } from '@/lib/pdf-document/pdf-room-binding';
import { OPEN_LEFT_PANEL, PDF_SHORTCUTS } from '@/lib/pdf-document/pdf-shortcuts';
import { pdfPillTitle } from '@/lib/pdf-document/pdf-pill';
import { pdfToolbar } from '@/lib/pdf-document/pdf-toolbar';
import { pdfViewActions } from '@/lib/pdf-document/pdf-view-actions';
import { usePdfPagesInput } from '@/lib/pdf-document/usePdfPagesInput';
import { usePdfColumnZoom } from '@/lib/pdf-document/usePdfColumnZoom';
import { usePdfLayerView } from '@/lib/pdf-document/usePdfLayerView';
import { usePdfLinks } from '@/lib/pdf-document/usePdfLinks';
import { usePdfView } from '@/lib/pdf-document/usePdfView';
import { usePdfViewHistory } from '@/lib/pdf-document/usePdfViewHistory';
import { usePdfReadingText } from '@/lib/pdf-document/usePdfReadingText';
import type { PdfUndoState } from '@/lib/pdf-document/pdf-undo';
import { usePdfThumbnail } from '@/lib/pdf-document/usePdfThumbnail';
import { usePdfDocument, type PdfDocumentDeps } from '@/lib/pdf-document/usePdfDocument';
import { useZoomablePage } from '@/lib/zoomable-page';
import { track } from '@/lib/telemetry';
import { PdfFileNotices } from './PdfFileNotices';
import { PdfNoticeBar } from './PdfNoticeBar';
import { PdfFieldDataDialog } from './PdfFieldDataDialog';
import { PdfOpenNotices } from './PdfOpenNotices';
import { PdfOpeningPage } from './PdfOpeningPage';
import { PdfViewerPageBar } from './PdfPageBar';
import { PdfPages } from './PdfPages';
import { PdfSelectionBar } from './PdfSelectionBar';
import { PdfLeftPanel } from './PdfLeftPanel';
import { CustomStampDialog } from './CustomStampDialog';
import { ManageSignaturesDialog } from './ManageSignaturesDialog';
import { SignatureDialog } from './SignatureDialog';
import { ManageStampsDialog } from './ManageStampsDialog';
import { usePdfStampIdentity } from '@/lib/pdf-document/usePdfStampIdentity';
import { PdfClearFieldsDialog } from './PdfClearFieldsDialog';
import { PdfLinkDialog } from './PdfLinkDialog';
import { PdfPrintDialog } from './PdfPrintDialog';
import { PdfFlattenDialog } from './PdfFlattenDialog';
import { CertificateSignatureDialog } from './CertificateSignatureDialog';
import { PdfFindBar } from './PdfFindBar';
import { PdfFindResults } from './PdfFindResults';
import { PdfMarkPropertiesPanel } from './PdfMarkPropertiesPanel';
import { PdfCommentsPanel } from './PdfCommentsPanel';
import { PdfThreadMargin } from './PdfThreadMargin';
import type { OfficeCommenter } from '@/lib/office/review/office-commenter';
import type { ArrivingThread } from '@/lib/office/review/useArrivingThread';
import type { CommentNotifySend } from '@/lib/office/review/useCommentNotify';
import { usePdfCommentFilters } from '@/lib/pdf-document/usePdfCommentFilters';
import { usePdfReading } from '@/lib/pdf-document/usePdfReading';
import { usePdfThreads } from '@/lib/pdf-document/usePdfThreads';
import { usePdfThreadArrival } from '@/lib/pdf-document/usePdfThreadArrival';
import { openThreadCounts, placedDraftOf } from '@/lib/pdf-document/pdf-page-threads';
import { usePdfLockedRefusals } from '@/lib/pdf-document/pdf-locked-refusals';
import { COMMENTS_PANEL } from '@/lib/pdf-document/pdf-panels';

const NO_STEPS: PdfUndoState = { canUndo: false, canRedo: false };
const NO_PAGES: readonly PageInfo[] = [];
const NO_IDS: readonly string[] = [];
const neverChanges = () => () => {};

const typesText = (target: EventTarget | null): boolean =>
  target instanceof HTMLElement &&
  (target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName));

export function PdfDocumentSurface({
  scope,
  documentName,
  tabName = '',
  level,
  canReview,
  author,
  authorKey,
  commenter = null,
  selfUserId = null,
  notify,
  arrival = null,
  chrome,
  present,
  sequence,
  home = 'room',
}: {
  scope: PdfDocumentScope;
  documentName: string;
  // The tab's name, for Help > Report abuse (docs/specs/016-platform/abuse-reports.md "Where").
  tabName?: string;
  // The level the surface is drawn for: no more than what the session may change on a PDF.
  level: AccessLevel;
  // Whether this session may change what Reviewing changes (`can.pdfReviews`).
  canReview: boolean;
  // The display name a mark made here carries.
  author: string;
  // The key a mark made here carries, which makes it this person's own (marks.md "Share roles"); none for no key.
  authorKey: string | null;
  // Who comments in this session (comments.md "How a thread is kept"); none reads the threads alone.
  commenter?: OfficeCommenter | null;
  // The reader's account: a thread assigned to them reads "Assigned to you".
  selfUserId?: string | null;
  // The emails a comment added here asks for (comments.md "Notifications"); none where the session sends none.
  notify?: CommentNotifySend;
  // An Inbox row's thread to go to (inbox.md §1.8); none in the other pane of a split.
  arrival?: ArrivingThread | null;
  // The document's own parts in the title row; null where another pane shows them.
  chrome: OfficeChrome | null;
  // Whether this is the tab the person is on: the other pane of a split says nothing of where they are.
  present: boolean;
  // One frame, or one replacement of the stored file, to the document's room; true once the room has stored it.
  sequence: (op: PdfFrame | PdfStoredAsking) => Promise<boolean>;
  // Where the PDF is: its document's room, or This Browser ("Offline and This Browser"). A surface is keyed by it.
  home?: PdfHome;
}) {
  const root = useRef<HTMLDivElement | null>(null);
  const [attempt, setAttempt] = useState(0);
  const { ownerId, documentId, tabId, shareCode } = scope;
  // Help > Report abuse: a hosted PDF's tab; none in This Browser.
  const abusePlace = useOfficeAbusePlace(home === 'this-browser' ? null : scope, () => tabName);
  // Read as the binding sends: a level that changes, or a room that reconnects, never binds again.
  const live = useRef({ canReview, sequence, level });
  useLayoutEffect(() => {
    live.current = { canReview, sequence, level };
  });
  const bind = useCallback<BindPdfLiveChanges>(
    (read) =>
      home === 'this-browser'
        ? pdfLocalBinding({ documentId, tabId })(read)
        : pdfRoomBinding({
            scope: { ownerId, documentId, tabId, shareCode },
            get canChange() {
              return live.current.canReview;
            },
            sequence: (op) => live.current.sequence(op),
          })(read),
    [home, ownerId, documentId, tabId, shareCode],
  );
  const deps = useMemo<PdfDocumentDeps>(
    () => ({ ...pdfReadsOf(home), startEngine: startPdfEngineWorker }),
    [home],
  );
  useZoomablePage('pdf');
  const open = usePdfDocument(scope, bind, attempt, deps);
  // A file that forbids changes is drawn for Viewing until its permissions password is given (opening.md).
  const drawnLevel = pdfLimitedLevel(level, open.phase === 'ready' ? open.permissions : null);
  const {
    mode,
    choice,
    actions: modeActions,
  } = useOfficeMode(drawnLevel, PDF_MODES, 'PdfDocumentMode');
  const [problem, setProblem] = useState<string | null>(null);
  const ready = open.phase === 'ready' ? open : null;
  // Marks are Reviewing's: in Viewing a tool that marks is neither offered nor in hand (editing-modes.md).
  const marking = canReview && mode !== 'viewing' && ready !== null;
  const marks = useMemo(() => (ready ? pdfMarksStore(ready.binding.doc) : null), [ready]);
  // "Changing a mark": the marks a person may change, the file's own among them, and those the pages are drawn without.
  const changeable = useMemo(
    () => (ready && marks ? pdfChangeableStore(ready.binding.doc, marks) : null),
    [ready, marks],
  );
  const marksHidden = usePdfFileMarksHidden(ready?.engine ?? null, ready?.binding.doc ?? null);
  // custom-stamps.md "Placing one": a custom stamp's picture, and a picture field's (fields.md
  // "Picture fields"), read from the document, as its stored file is.
  const readStampPicture = useCallback(
    (key: BlobKey) => deps.readBlob({ ownerId, documentId, tabId, shareCode }, key),
    [deps, ownerId, documentId, tabId, shareCode],
  );
  // fields.md "Filling": the values filled, drawn into the fields; another key, another drawer.
  const fieldsShown = usePdfFieldValues(
    ready?.engine ?? null,
    ready?.binding.doc ?? null,
    readStampPicture,
  );
  // "Dark pages": this person's look; "Layers": theirs too, and the drawer their pages are drawn with.
  const darkPages = usePdfDarkPages({ ownerId: scope.ownerId, onProblem: setProblem });
  const layerView = usePdfLayerView(
    ready?.engine ?? null,
    ready?.drawer ?? null,
    darkPages.look,
    marksHidden || fieldsShown ? `${marksHidden}|${fieldsShown}` : '',
  );

  // "Replacing the stored file": an Editor's idle surface replaces it for the budget. The room's alone: in This
  // Browser the stored file is not replaced.
  const storedRoom: PdfStoredRoom = useMemo(
    () => ({
      store: (key, bytes) => sendBlob(ownerId, key, bytes, { document: { documentId, shareCode } }),
      ask: (asking) => live.current.sequence(asking),
      onRefused: (listener) => PdfStoredFiles.onRefused(tabId, listener),
    }),
    [ownerId, documentId, shareCode, tabId],
  );
  useEffect(() => {
    if (!ready || home !== 'room') return undefined;
    const watch = watchPdfBudget({
      ...storedRoom,
      tabId,
      doc: ready.binding.doc,
      storedFile: ready.storedFile,
      pages: ready.pages.length,
      engine: ready.engine,
      readPicture: readStampPicture,
      canReplace: () => live.current.level === 'edit',
      isSaved: ready.binding.isSaved,
    });
    return watch.stop;
  }, [ready, home, storedRoom, readStampPicture, tabId]);
  // document-tools.md "Flattening": Tools > Flatten, an Editor's; in This Browser the stored file is replaced here
  // (live-editing-and-storage.md "Flattening here replaces the stored file").
  const localStoredRoom = useMemo(() => pdfLocalStoredRoom({ documentId }), [documentId]);
  const flatten = usePdfFlatten({
    deps: useMemo(
      () =>
        ready && level === 'edit'
          ? {
              ...(home === 'room' ? storedRoom : localStoredRoom),
              tabId,
              doc: ready.binding.doc,
              storedFile: ready.storedFile,
              pages: ready.pages.length,
              engine: ready.engine,
              readPicture: readStampPicture,
              isSaved: ready.binding.isSaved,
            }
          : null,
      [ready, home, level, storedRoom, localStoredRoom, readStampPicture, tabId],
    ),
    onProblem: setProblem,
  });

  usePdfThumbnail(ready, marks, scope, home, level);

  usePdfLockedRefusals(ready?.binding.doc ?? null, setProblem);
  const onDropped = ready?.onDropped ?? null;
  useEffect(
    () => onDropped?.((refusal) => setProblem(droppedChangeCopy(refusal, live.current.level))),
    [onDropped],
  );

  const onLost = ready?.onLost ?? null;
  useEffect(() => onLost?.((count) => setProblem(lostChangesCopy(count))), [onLost]);

  // "Undo": the person's own steps on these live changes; a step returning shows the page it was made on.
  const undo = ready?.undo ?? null;
  const steps = useSyncExternalStore(
    undo?.subscribe ?? neverChanges,
    () => undo?.get() ?? NO_STEPS,
    () => NO_STEPS,
  );
  const pages = ready?.pages ?? null;
  // "The pages", "The page bar": the person's own view of the pages, and what moves it.
  const viewer = usePdfView(pages ?? NO_PAGES, tabId);
  const pagesInput = usePdfPagesInput(viewer);
  const pageField = useRef<HTMLInputElement | null>(null);
  const labels = useMemo(() => (pages ?? NO_PAGES).map((page) => page.label), [pages]);
  // Go to > Page… puts the caret in the page bar's page field.
  const focusPageField = useCallback(() => pageField.current?.focus(), []);
  // "Previous view", "Next view": every jump keeps where the view was.
  const history = usePdfViewHistory(viewer);
  const { jump } = history;
  const viewChrome = useMemo(() => pdfViewActions({ ...viewer, goToPage: jump }), [viewer, jump]);
  const { showPage, goToPage, element: pagesElement } = viewer;
  const focusPagesElement = useCallback(() => pagesElement?.focus(), [pagesElement]);
  // "The left panel": the shell's, one open at a time, remembered for every PDF; closing it gives the pages the keys.
  const panels = useOfficePanels({
    kind: 'PdfDocument',
    panels: PDF_PANELS,
    onFocusDocument: () => pagesElement?.focus(),
  });
  const links = usePdfLinks({
    pages: pages ?? NO_PAGES,
    turns: viewer.view.turns,
    engine: ready?.engine ?? null,
    goTo: jump,
  });
  const { reveal } = panels;
  const leftOpen = panels.open.left;
  // The file's certificate signatures, checked once a stored file (signing.md "The signatures panel").
  const signatures = usePdfSignatures(ready?.engine ?? null, ready?.storedFile ?? null);
  const signed = signatures.read.phase === 'ready' ? signatures.read.signatures : [];
  const chipWords = signatureChip(signed);
  const revealSignatures = useCallback(() => reveal(SIGNATURES_PANEL), [reveal]);
  // ⌘⌥⇧T: focus in the left panel open, or Thumbnails opened.
  const revealLeft = useCallback(
    () => reveal(PDF_PANELS.find((panel) => panel.id === leftOpen) ?? THUMBNAILS_PANEL),
    [reveal, leftOpen],
  );
  useEffect(
    () =>
      undo?.onReturn((place) => {
        const at = (pages ?? []).findIndex((page) => page.name === place.page);
        if (at >= 0) showPage(at);
      }),
    [undo, pages, showPage],
  );

  // A press on a person in the title row goes to the page they are on; false where their page is not in this file.
  const goToPerson = useCallback(
    (personId: string): boolean => {
      const peer = pdfPresencePeersOf(tabId).find((person) => person.id === personId);
      const at = peer ? (pages ?? []).findIndex((page) => page.name === peer.place.page) : -1;
      if (at < 0) return false;
      goToPage(at);
      track('UI', 'Used', 'PdfDocumentFollow');
      return true;
    },
    [tabId, pages, goToPage],
  );

  const storedFile = 'storedFile' in open ? open.storedFile : null;
  // The stored file's bytes, read again from where they are held; Download and Print are offered only with one.
  const readStored = useMemo(
    () =>
      storedFile
        ? () => deps.readBlob({ ownerId, documentId, tabId, shareCode }, storedFile)
        : null,
    [deps, ownerId, documentId, tabId, shareCode, storedFile],
  );
  const download = usePdfDownload({
    engine: ready?.engine ?? null,
    doc: ready?.binding.doc ?? null,
    documentName,
    readStored,
    readPicture: readStampPicture,
    onProblem: setProblem,
  });

  // "Selecting text", "Copy", "Find", "The context menu": the person's own reading of the pages' text.
  const reading = usePdfReadingText({
    engine: ready?.engine ?? null,
    pages,
    page: viewer.page,
    turns: viewer.view.turns,
    pagesElement,
    mayCopy: ready?.permissions.copy ?? false,
    jump,
    follow: links.follow,
    step: history.step,
    onProblem: setProblem,
  });
  const { selection: textSelection, find } = reading;
  // "Making a mark": the tool in hand, and the text marks it makes.
  // "A mark as it is made": this person's Drawing stroke sent as it grows, and the others' drawn.
  const sendStroke = usePdfDraftSend({ tabId, pages });
  // custom-stamps.md "Where they are kept": a person's own stamps, where the deployment stores files.
  const { filesEnabled } = useCapabilities();
  const customStamps = useMemo(
    () =>
      filesEnabled
        ? {
            ownerId,
            send: (key: BlobKey, bytes: Uint8Array<ArrayBuffer>) =>
              pdfBlobSendOf(home)({ ownerId, documentId, tabId, shareCode }, key, bytes),
          }
        : null,
    [filesEnabled, home, ownerId, documentId, tabId, shareCode],
  );
  // marks.md "Stamps": the person's stamp identity, kept in their preferences.
  const stampIdentity = usePdfStampIdentity({ ownerId });
  const tools = usePdfMarkTools({
    custom: customStamps,
    identity: stampIdentity,
    ready,
    marking,
    author,
    authorKey,
    selected: textSelection.selected,
    clearSelection: textSelection.clear,
    focusPages: focusPagesElement,
    onProblem: setProblem,
    onStroke: sendStroke,
    engine: ready?.engine ?? null,
  });
  const noFields = usePdfNoFieldsNotice({
    documentId,
    noFields: ready?.form === 'none',
    filling: isFillTool(tools.inHand),
  });
  // "Changing a mark": the marks this person selected, moved and deleted.
  // "Share roles": an Editor changes any mark, a Participant their own.
  const mayChange = useCallback(
    (mark: Mark) => level === 'edit' || Mark.isOwn(mark, authorKey),
    [level, authorKey],
  );
  const markSelection = usePdfMarkSelection({
    ready,
    marks: changeable,
    marking,
    mayChange,
    textSelected: textSelection.selected,
    clearText: textSelection.clear,
    focusPages: focusPagesElement,
  });
  // signing.md "The visible appearance": Its graphic, one of the kept signatures the Sign control holds.
  const {
    kept: keptStamps,
    pictures: keptPictures,
    ownerId: keptOwner,
  } = tools.manageSignaturesDialog;
  // signing.md "The time stamp authority": the one the host names, offered when signing.
  const timeStampAuthority = usePdfTimeStampAuthority();
  const keptGraphics = useMemo(
    () => ({
      stamps: keptStamps,
      pictures: keptPictures,
      read: (stamp: CustomStampRecord) => customStampPicture(keptOwner, stamp),
    }),
    [keptStamps, keptPictures, keptOwner],
  );
  // signing.md "Certificate signatures": an Editor's and a Participant's, in Reviewing as Drawn signature is; a
  // Participant's signed file must be an addition to the stored file.
  const certificateSigning = usePdfCertificateSigning({
    deps: useMemo(
      () =>
        ready && marking
          ? {
              ...(home === 'room' ? storedRoom : localStoredRoom),
              tabId,
              doc: ready.binding.doc,
              storedFile: ready.storedFile,
              pages: ready.pages.length,
              engine: ready.engine,
              readPicture: readStampPicture,
              isSaved: ready.binding.isSaved,
              participant: level !== 'edit',
            }
          : null,
      [ready, marking, home, level, storedRoom, localStoredRoom, readStampPicture, tabId],
    ),
    lockable: ready?.form === 'fields',
    kept: keptGraphics,
    timeStampAuthority,
  });
  // signing.md "Choosing the place": while a visible signature's place is chosen, the pages take a drag, a press, Enter
  // and the signature fields' controls as the Sign tool's.
  const certificatePlace = usePdfCertificatePlace({
    signing: certificateSigning.signing,
    engine: ready?.engine ?? null,
  });
  // accessibility.md "Keyboard alone": Enter places the tool in hand's mark at the centre of the page in view.
  // The tool the pages work with: the Sign tool's placing while a certificate signature's place is chosen.
  const pageTool = certificatePlace ? 'sign' : tools.inHand;
  const keyPlacing = usePdfKeyPlacing({
    marking,
    inHand: pageTool,
    page: viewer.page,
    pages: pagesElement,
    pickTool: tools.pickTool,
  });
  // "Changing a mark": the selected marks' colour, fill, size and Format menu looks.
  // "Presence": the page in view, the mode and the mark held, said for the tab this person is on; the others' held marks.
  const presenceFocus = usePdfPresencePlace({
    tabId,
    present,
    pages,
    page: viewer.page,
    mode,
    chosen: markSelection.chosen,
    text: textSelection.selected,
    reviews: canReview,
  });
  const peers = usePdfPresencePeers(tabId);
  const drafts = usePdfDraftPeers(tabId);
  // A stroke ended stays until the marks next change: its finished mark has arrived.
  useEffect(() => changeable?.subscribe(() => settlePdfDrafts(tabId)), [changeable, tabId]);
  const markRestyle = usePdfMarkRestyle({
    ready,
    marks: changeable,
    marking,
    chosen: markSelection.chosen,
    focusPages: focusPagesElement,
  });
  // "Changing a mark": a mark's Properties, on the right, Find's results giving it up and taking it back.
  const findListShown = find.open && find.listOpen;
  const { setListOpen } = find;
  const markProperties = usePdfMarkProperties({
    ready,
    marks: changeable,
    marking,
    chosen: markSelection.chosen,
    covered: findListShown,
    onOpen: useCallback(() => setListOpen(false), [setListOpen]),
    readFile: readStampPicture,
  });
  const markTurns = usePdfMarkTurns({
    ready,
    marks: changeable,
    marking,
    chosen: markSelection.chosen,
  });
  // The Note's and the Insert text's tools as the threads see them (marks.md "Making a mark"): Comment with nothing
  // selected takes the Note.
  const { inHand, pickTool } = tools;
  const placingTools = useMemo(
    () => ({
      inHand: inHand === 'note' || inHand === 'insert' ? inHand : null,
      takeNote: () => pickTool('note'),
      done: () => pickTool('select'),
    }),
    [inHand, pickTool],
  );
  // comments.md: the comments panel's filters, kept while the PDF is open; ⌘8 clears them.
  const commentFilters = usePdfCommentFilters();
  // comments.md: the threads, Comment on the selection, the margin's card and the comments panel's rows.
  const threads = usePdfThreads({
    ready,
    commenter: marking ? commenter : null,
    marks: changeable,
    selectedText: textSelection.selected,
    clearSelection: textSelection.clear,
    chosen: markSelection.chosen?.ids ?? NO_IDS,
    showPage,
    onProblem: setProblem,
    tools: placingTools,
    texts: textSelection.texts,
    notify,
  });
  // comments.md "Threads": the reader's own read state and ticks, kept in this browser.
  const threadReading = usePdfReading({
    documentId,
    threads: threads.threads,
    selected: threads.selected,
    selfKey: marking ? (commenter?.key ?? '') : '',
    letGo: threads.letGo,
  });
  usePdfThreadArrival({
    arrival,
    doc: ready?.binding.doc ?? null,
    go: threads.go,
    onProblem: setProblem,
  });
  // "Printing", comments.md "Summary": Print, and the threads by page downloaded or printed after the pages.
  const { printing, summaryActions, panelSummary, panelImport } = usePdfSurfacePrint({
    ready,
    marks,
    readStored,
    readPicture: readStampPicture,
    threads,
    documentName,
    copyOut: chrome?.copyOut ?? true,
    onProblem: setProblem,
  });
  const { threads: threadList, selected: threadSelected, press: pressThread } = threads;
  const commenting = marking && commenter !== null;
  const pageThreads = useMemo(
    () => ({
      counts: openThreadCounts(threadList),
      selected: threadSelected,
      commenting,
      press: pressThread,
      placed: placedDraftOf(threads.draft),
    }),
    [threadList, threadSelected, commenting, pressThread, threads.draft],
  );
  // fields.md "Filling": the fields as controls, for a session that reviews, in Reviewing and Editing; their tab
  // order, Highlight fields and Next field.
  const fields = usePdfFields({
    ready,
    marking,
    editor: level === 'edit',
    author,
    authorKey,
    ownerId: scope.ownerId,
    onProblem: setProblem,
    sendPicture: customStamps?.send ?? null,
    listed: leftOpen === FIELDS_PANEL.id,
    pages: pagesElement,
    page: viewer.page,
    goToPage,
    focusPages: focusPagesElement,
    documentName,
  });
  const { filling } = fields;
  const zoomToColumn = usePdfColumnZoom(viewer, textSelection.texts);
  // "Read mode", "Full screen": one person's room for the pages.
  const readMode = usePdfReadMode();
  const [column, setColumn] = useState<HTMLDivElement | null>(null);
  const fullScreen = usePdfFullScreen({
    element: ready ? column : null,
    view: viewer.view,
    setWholeView: viewer.setWholeView,
  });

  const actions: OfficeActions = useMemo(
    () => ({
      ...modeActions,
      ...(storedFile
        ? {
            [DOWNLOAD_PDF]: { run: () => void download() },
            [DOWNLOAD_PDF_FLATTENED]: { run: () => void download('flattened') },
          }
        : {}),
      ...(ready ? summaryActions : {}),
      ...flatten.actions,
      ...certificateSigning.actions,
      ...(ready
        ? {
            ...viewChrome.actions,
            // In Read mode the panels are hidden, and their keys do nothing.
            ...(readMode.on ? {} : { ...panels.actions, [OPEN_LEFT_PANEL]: { run: revealLeft } }),
            ...history.actions,
            ...reading.actions,
            ...printing.actions,
            ...readMode.actions,
            ...darkPages.actions,
            ...fullScreen.actions,
            ...tools.actions,
            ...markSelection.actions,
            ...markRestyle.actions,
            ...tools.lineActions,
            ...markProperties.actions,
            ...markTurns,
            ...threads.actions,
            ...commentFilters.actions,
            ...fields.actions,
            [GO_TO_PAGE]: { run: focusPageField },
          }
        : {}),
      ...(marking && undo
        ? {
            [UNDO]: {
              run: () => {
                track('Pdf', 'Undone');
                undo.undo();
              },
              disabled: !steps.canUndo,
            },
            [REDO]: {
              run: () => {
                track('Pdf', 'Redone');
                undo.redo();
              },
              disabled: !steps.canRedo,
            },
          }
        : {}),
    }),
    [
      modeActions,
      storedFile,
      download,
      summaryActions,
      flatten.actions,
      certificateSigning.actions,
      ready,
      viewChrome,
      panels.actions,
      history.actions,
      reading.actions,
      printing.actions,
      readMode.on,
      readMode.actions,
      fullScreen.actions,
      darkPages.actions,
      revealLeft,
      focusPageField,
      marking,
      undo,
      steps,
      tools.actions,
      markSelection.actions,
      markRestyle.actions,
      tools.lineActions,
      markProperties.actions,
      markTurns,
      threads.actions,
      commentFilters.actions,
      fields.actions,
    ],
  );

  // The colours the toolbar offers now: the tool in hand's, or the selected marks' with Select in hand; and the look
  // controls Format opens or repeats (marks.md "Changing a mark").
  const lookColours = useMemo(
    () => (ready ? (tools.inHand === 'select' ? markRestyle.colours : tools.colours) : null),
    [ready, tools.inHand, markRestyle.colours, tools.colours],
  );
  const looked = useMemo(
    () => (ready && marking ? lookControls(actions, lookColours ?? {}) : null),
    [ready, marking, actions, lookColours],
  );
  const titleActions = useMemo(
    () => (looked ? { ...actions, ...looked.actions } : actions),
    [actions, looked],
  );

  // The tools' own keys, heard anywhere on the surface but a text field (keyboard-shortcuts.md "Tools").
  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (certificatePlace && event.key === 'Escape') {
      event.preventDefault();
      certificateSigning.signing.letPlaceGo();
      return;
    }
    if (printing.onKey(event)) return;
    if (typesText(event.target)) return;
    if (readMode.onKey(event)) return;
    if (reading.onKey(event)) return;
    if (fields.onKey(event)) return;
    if (keyPlacing.onKey(event)) return;
    tools.onKey(event);
  };

  const state = open.phase === 'refused' ? `refused:${open.refusal}` : open.phase;
  return (
    <div
      ref={root}
      className="office-shell flex min-h-0 flex-1 flex-col bg-(--office-ground)"
      data-pdf-surface={state}
      data-pdf-tool={pageTool}
      data-pdf-look={darkPages.look}
      onKeyDown={onKeyDown}
      onFocus={presenceFocus.onFocus}
      onBlur={presenceFocus.onBlur}
    >
      <OfficeTitleRow
        name={documentName || UNTITLED_PDF}
        format="PDF"
        formatTitle={pdfPillTitle(
          ready && {
            version: ready.version,
            pages: ready.pages.length,
            bytes: ready.bytes,
            protected: ready.protected,
          },
        )}
        problem={problem}
        catalogue={PDF_MENUS}
        level={levelInMode(PDF_MODES, drawnLevel, mode)}
        actions={titleActions}
        shortcuts={PDF_SHORTCUTS}
        keyScope={root}
        chrome={chrome}
        tabId={scope.tabId}
        onFollow={goToPerson}
        saveStatus={ready?.binding.saveStatus ?? null}
        toolbar={pdfToolbar(mode)}
        choices={ready ? { ...viewChrome.choices, ...tools.choices, ...looked?.choices } : null}
        colours={lookColours}
        fontSize={ready && tools.inHand === 'select' ? markRestyle.fontSize : null}
        fontFamily={ready && tools.inHand === 'select' ? markRestyle.fontFamily : null}
        mode={open.phase === 'ready' ? choice : null}
        contextMenu={ready ? reading.contextMenu : null}
        bare={readMode.on ? { leave: 'Leave read mode', onLeave: readMode.leave } : null}
        abusePlace={abusePlace}
        chip={chipWords ? <PdfSignatureChip words={chipWords} onOpen={revealSignatures} /> : null}
      />
      {ready ? (
        <PdfFileNotices
          permissions={ready.permissions}
          liftLimits={ready.liftLimits}
          repaired={ready.repaired}
          canChange={marking}
          noFields={noFields}
          xfa={pdfXfaNotice(ready.form, fields.listing.read.fields)}
          onTakeText={() => tools.pickTool('fill-text')}
          signed={signedNotice(signed)}
          onSignatures={revealSignatures}
        />
      ) : null}
      {certificatePlace ? (
        <PdfNoticeBar
          sentence={CHOOSE_PLACE_COPY}
          action="Back"
          onAction={certificateSigning.signing.letPlaceGo}
          onDismiss={certificateSigning.signing.letPlaceGo}
        />
      ) : null}
      {open.phase === 'opening' ? <PdfOpeningPage /> : null}
      {ready && marks && changeable ? (
        <PdfLookContext.Provider value={darkPages.look}>
          <PdfStampPicturesContext.Provider value={readStampPicture}>
            <OfficePanelLayout
              left={
                readMode.on ? null : (
                  <PdfLeftPanel
                    panels={panels}
                    tabId={tabId}
                    pages={ready.pages}
                    page={viewer.page}
                    engine={ready.engine}
                    drawer={layerView.drawer ?? ready.drawer}
                    marks={marks}
                    onGoTo={jump}
                    onFollow={links.follow}
                    onOpenPdf={(file) => openEmbeddedPdf(ownerId, home, file)}
                    layerView={layerView}
                    fields={fields.listing}
                    signatures={signatures}
                  />
                )
              }
              right={
                readMode.on ? null : panels.open.right === COMMENTS_PANEL.id ? (
                  <PdfCommentsPanel
                    panels={panels}
                    threads={threads}
                    filters={commentFilters}
                    reading={threadReading}
                    choosing={markSelection.choosing}
                    doc={ready.binding.doc}
                    pages={ready.pages}
                    commenter={marking ? commenter : null}
                    selfUserId={selfUserId}
                    summary={panelSummary}
                    onImport={panelImport}
                  />
                ) : findListShown ? (
                  <PdfFindResults find={find} pages={ready.pages} focusNonce={0} />
                ) : markProperties.open ? (
                  <PdfMarkPropertiesPanel properties={markProperties} threads={threads.threads} />
                ) : null
              }
            >
              <div
                ref={setColumn}
                className="relative flex min-h-0 min-w-0 flex-1 flex-col bg-(--office-ground)"
              >
                <PdfPages
                  attach={viewer.attach}
                  layout={viewer.layout}
                  scale={viewer.scale}
                  turns={viewer.view.turns}
                  viewStore={viewer.viewStore}
                  sized={viewer.viewport.width > 0}
                  onKeyDown={pagesInput.onKeyDown}
                  pages={ready.pages}
                  engine={ready.engine}
                  drawer={layerView.drawer ?? ready.drawer}
                  marks={changeable}
                  tool={pageTool}
                  onMark={tools.make}
                  ink={certificatePlace ? null : tools.ink}
                  shaping={certificatePlace?.shaping ?? tools.shaping}
                  stamping={certificatePlace?.stamping ?? tools.stamping ?? threads.placing}
                  erasing={certificatePlace ? null : tools.erasing}
                  typing={certificatePlace ? null : tools.typing}
                  selection={textSelection.selected}
                  chosen={markSelection.chosen}
                  choosing={markSelection.choosing}
                  onText={textSelection.gesture}
                  texts={textSelection.texts}
                  onFollow={links.follow}
                  found={find.tints}
                  onDoubleTap={zoomToColumn}
                  peers={peers}
                  drafts={drafts}
                  threads={pageThreads}
                  filling={filling}
                  keyPlacing={keyPlacing.keys}
                />
                <PdfThreadMargin
                  threads={threads}
                  reading={threadReading}
                  commenter={marking ? commenter : null}
                  selfUserId={selfUserId}
                  pages={pagesElement}
                  view={viewer.viewStore}
                  onExit={focusPagesElement}
                />
                <PdfSelectionBar
                  selected={textSelection.selected}
                  actions={actions}
                  pages={pagesElement}
                  view={viewer.viewStore}
                />
                {find.open ? (
                  <PdfFindBar find={find} onClosed={() => pagesElement?.focus()} />
                ) : null}
                {fullScreen.on ? null : (
                  <PdfViewerPageBar
                    viewer={viewer}
                    labels={labels}
                    onGoTo={jump}
                    pageField={pageField}
                  />
                )}
              </div>
            </OfficePanelLayout>
          </PdfStampPicturesContext.Provider>
        </PdfLookContext.Provider>
      ) : null}
      <PdfOpenNotices
        open={open}
        onTryAgain={() => setAttempt((n) => n + 1)}
        onDownload={() => void download()}
      />
      <PdfLinkDialog asked={links.asked} onClose={links.close} />
      <PdfClearFieldsDialog clearing={fields.clearing} />
      <PdfFieldDataDialog exporting={fields.exporting} />
      <CustomStampDialog {...tools.customStampDialog} />
      <ManageStampsDialog {...tools.manageStampsDialog} />
      <SignatureDialog {...tools.signatureDialog} />
      <ManageSignaturesDialog {...tools.manageSignaturesDialog} />
      <PdfPrintDialog {...printing.dialog} count={pages?.length ?? 0} current={viewer.page} />
      <CertificateSignatureDialog signing={certificateSigning.signing} />
      <PdfFlattenDialog
        flattening={flatten.flattening}
        count={pages?.length ?? 0}
        current={viewer.page}
        warning={home === 'room' ? FLATTEN_WARNING : FLATTEN_WARNING_HERE}
      />
    </div>
  );
}
