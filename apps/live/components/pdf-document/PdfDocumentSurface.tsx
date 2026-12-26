'use client';

// A PDF document's surface (docs/specs/035-pdf-documents/reading-surface.md; opening.md; marks.md): the office
// shell's title row, menus and toolbar filled for a PDF, and under them the pages, or what is said when there are
// none to show. The pages are the engine's pictures, drawn in a worker; the chrome is the shell's tokens in both
// schemes, and a page is as its file says.
import type { BlobKey } from '@livedoc/document';
import { useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import type { AccessLevel } from '@livedoc/api-schema';
import {
  Mark,
  type FileSignature,
  type PageInfo,
  type PageName,
  type PdfStoredRoom,
  UNTITLED_PDF,
} from '@livedoc/pdf-documents';
import type { OfficeChrome } from '@/components/office/office-chrome';
import { OfficePanelLayout } from '@/components/office/OfficePanel';
import { OfficeTitleRow } from '@/components/office/OfficeTitleRow';
import { useOfficeLockNotice } from '@/components/office/useOfficeLockNotice';
import { useOfficeAbusePlace } from '@/components/office/useOfficeAbusePlace';
import { debugLog } from '@/lib/debug-log';
import type { PdfDocumentScope } from '@/lib/api/pdf-documents';
import { levelInMode } from '@/lib/office/office-mode';
import { useOfficeMode } from '@/lib/office/useOfficeMode';
import { useOfficePanels } from '@/lib/office/useOfficePanels';
import { openEmbeddedPdf } from '@/lib/pdf-document/open-embedded-pdf';
import { sendBlob } from '@/lib/blob-store/send-blob';
import type { PdfStoredAsking } from '@/lib/pdf-document/pdf-budget-replacement';
import { usePdfBudgetWatch } from '@/lib/pdf-document/usePdfBudgetWatch';
import { usePdfFlatten } from '@/lib/pdf-document/usePdfFlatten';
import { usePdfRedactPages } from '@/lib/pdf-document/usePdfRedactPages';
import { usePdfRedactFind } from '@/lib/pdf-document/usePdfRedactFind';
import { usePdfReduce } from '@/lib/pdf-document/usePdfReduce';
import { usePdfProtect } from '@/lib/pdf-document/usePdfProtect';
import { usePdfHiddenInformation } from '@/lib/pdf-document/usePdfHiddenInformation';
import { usePdfReplaceFile } from '@/lib/pdf-document/usePdfReplaceFile';
import { usePdfRedactionsApply } from '@/lib/pdf-document/usePdfRedactionsApply';
import { pdfPagesStore } from '@/lib/pdf-document/pdf-pages-documents';
import { usePdfCompare } from '@/lib/pdf-document/usePdfCompare';
import { usePdfDocumentProperties } from '@/lib/pdf-document/usePdfDocumentProperties';
import { usePdfInitialView } from '@/lib/pdf-document/usePdfInitialView';
import { usePdfBookmarkChanging } from '@/lib/pdf-document/usePdfBookmarkChanging';
import { usePdfBookmarksFromHeadings } from '@/lib/pdf-document/usePdfBookmarksFromHeadings';
import { usePdfHeaderFooters, withEveryPage } from '@/lib/pdf-document/usePdfHeaderFooters';
import { usePdfWatermarks } from '@/lib/pdf-document/usePdfWatermarks';
import { usePdfBackgrounds } from '@/lib/pdf-document/usePdfBackgrounds';
import { usePdfEmbeddedFiles } from '@/lib/pdf-document/usePdfEmbeddedFiles';
import { usePdfSurfaceSigning } from '@/lib/pdf-document/usePdfSurfaceSigning';
import { CHOOSE_PLACE_COPY } from '@/lib/pdf-document/certificate-signing-copy';
import { FLATTEN_WARNING, FLATTEN_WARNING_HERE } from '@/lib/pdf-document/pdf-flatten';
import { pdfLocalStoredRoom } from '@/lib/pdf-document/pdf-local-stored-room';
import { PdfStoredFiles } from '@/lib/pdf-document/pdf-document-bus';
import { pdfBlobSendOf, type PdfHome } from '@/lib/pdf-document/pdf-home';
import { useCapabilities } from '@/hooks/persistence/useCapabilities';
import { useSaveLocationOfNew } from '@/hooks/persistence/useSaveLocationOfNew';
import { lookControls } from '@/lib/pdf-document/pdf-look-controls';
import { pdfChangeableStore } from '@/lib/pdf-document/pdf-changeable-marks';
import { marksOnPage, pdfMarksStore } from '@/lib/pdf-document/pdf-marks-store';
import { usePdfFileMarksHidden } from '@/lib/pdf-document/usePdfFileMarksHidden';
import { usePdfFieldValues } from '@/lib/pdf-document/usePdfFieldValues';
import { usePdfPageFollow } from '@/lib/pdf-document/usePdfPageFollow';
import { usePdfTextEdits } from '@/lib/pdf-document/usePdfTextEdits';
import { usePdfPageOrganising } from '@/lib/pdf-document/usePdfPageOrganising';
import { usePdfDeletedHere } from '@/lib/pdf-document/usePdfDeletedHere';
import { usePdfTextFormat } from '@/lib/pdf-document/usePdfTextFormat';
import { usePdfTextGrouping } from '@/lib/pdf-document/usePdfTextGrouping';
import { usePdfTextSpacing } from '@/lib/pdf-document/usePdfTextSpacing';
import { usePdfFields } from '@/lib/pdf-document/usePdfFields';
import { usePdfFieldBuilding } from '@/lib/pdf-document/usePdfFieldBuilding';
import { usePdfFileFieldProperties } from '@/lib/pdf-document/usePdfFileFieldProperties';
import { usePdfCalculationOrder } from '@/lib/pdf-document/usePdfCalculationOrder';
import { usePdfFieldDetection } from '@/lib/pdf-document/usePdfFieldDetection';
import { usePdfFieldPreview } from '@/lib/pdf-document/usePdfFieldPreview';
import { usePdfChangeProblems } from '@/lib/pdf-document/usePdfChangeProblems';
import { usePdfDownloads } from '@/lib/pdf-document/usePdfDownloads';
import { usePdfOpenAsText } from '@/lib/pdf-document/usePdfOpenAsText';
import { usePdfOpening } from '@/lib/pdf-document/usePdfOpening';
import { PdfPagesDropDialog } from './PdfPagesDropDialog';
import { PdfDownloadDialogs } from './PdfDownloadDialogs';
import { usePdfIncludeRecognised } from '@/lib/pdf-document/usePdfIncludeRecognised';
import { PdfIncludeRecognisedDialog } from './PdfIncludeRecognisedDialog';
import { usePdfRecognisedReview } from '@/lib/pdf-document/usePdfRecognisedReview';
import { PdfRecognisedReviewDialog } from './PdfRecognisedReviewDialog';
import {
  PdfScanReadingContext,
  recognisedPlaces,
  scanReadingOf,
} from '@/lib/pdf-document/pdf-scan-reading';
import { usePdfPagesOut } from '@/lib/pdf-document/usePdfPagesOut';
import { usePdfSurfacePrint } from '@/lib/pdf-document/usePdfSurfacePrint';
import { usePdfDarkPages } from '@/lib/pdf-document/usePdfDarkPages';
import { usePdfMarkRestyle } from '@/lib/pdf-document/usePdfMarkRestyle';
import { caretSpot, usePdfKeyPlacing } from '@/lib/pdf-document/usePdfKeyPlacing';
import { usePdfMarkClipboard } from '@/lib/pdf-document/usePdfMarkClipboard';
import { usePdfMarkOrder } from '@/lib/pdf-document/usePdfMarkOrder';
import { usePdfPaste } from '@/lib/pdf-document/usePdfPaste';
import { usePdfFieldClipboard } from '@/lib/pdf-document/usePdfFieldClipboard';
import { usePdfTextBoxClipboard } from '@/lib/pdf-document/usePdfTextBoxClipboard';
import { usePdfMarkSelection } from '@/lib/pdf-document/usePdfMarkSelection';
import { usePdfUndoSelection } from '@/lib/pdf-document/usePdfUndoSelection';
import { usePdfMarkTools } from '@/lib/pdf-document/usePdfMarkTools';
import { isFillTool } from '@/lib/pdf-document/pdf-fill-pick';
import { usePdfNoFieldsNotice } from '@/lib/pdf-document/usePdfNoFieldsNotice';
import { pdfXfaNotice } from '@/lib/pdf-document/pdf-notices';
import { usePdfMarkProperties } from '@/lib/pdf-document/usePdfMarkProperties';
import { usePdfMarkTurns } from '@/lib/pdf-document/usePdfMarkTurns';
import { usePdfTextBoxToolAction } from '@/lib/pdf-document/usePdfTextBoxToolAction';
import { usePdfObjects } from '@/lib/pdf-document/usePdfObjects';
import { usePdfFullScreen } from '@/lib/pdf-document/usePdfFullScreen';
import { PdfLookContext } from '@/lib/pdf-document/pdf-look';
import { PdfStampPicturesContext } from '@/lib/pdf-document/pdf-stamp-pictures';
import { usePdfReadMode } from '@/lib/pdf-document/usePdfReadMode';
import { pdfPresencePeersOf, usePdfPresencePeers } from '@/lib/pdf-document/pdf-presence-store';
import { usePdfPresencePlace } from '@/lib/pdf-document/usePdfPresencePlace';
import { usePdfTextBoxHold } from '@/lib/pdf-document/usePdfTextBoxHold';
import { settlePdfDrafts, usePdfDraftPeers } from '@/lib/pdf-document/pdf-draft-store';
import { usePdfDraftSend } from '@/lib/pdf-document/usePdfDraftSend';
import { ORGANISE_PAGES, PDF_MENUS, PREVIOUS_VERSIONS } from '@/lib/pdf-document/pdf-menus';
import { usePdfSurfaceActions } from '@/lib/pdf-document/usePdfSurfaceActions';
import { pdfLimitedLevel } from '@/lib/pdf-document/pdf-limits';
import { PDF_MODES } from '@/lib/pdf-document/pdf-modes';
import {
  EMBEDDED_FILES_PANEL,
  FIELDS_PANEL,
  OUTLINE_PANEL,
  PDF_PANELS,
  SIGNATURES_PANEL,
  THUMBNAILS_PANEL,
} from '@/lib/pdf-document/pdf-panel-specs';
import { signatureChip, signedNotice } from '@/lib/pdf-document/pdf-signatures';
import { usePdfSignatures } from '@/lib/pdf-document/usePdfSignatures';
import { usePdfSignedVersion } from '@/lib/pdf-document/usePdfSignedVersion';
import { PdfSignedFieldsContext, usePdfSignedFields } from '@/lib/pdf-document/pdf-signed-fields';
import type { PdfDocumentDeps } from '@/lib/pdf-document/pdf-document-deps';
import type { PdfVersion } from '@/lib/pdf-document/pdf-version';
import { PdfSignedVersionView } from './PdfSignedVersionView';
import { usePdfVersionHistory } from './usePdfVersionHistory';
import type { PdfEarlierSignedSource } from './PdfEarlierSignedVersions';
import { earlierSignedRows } from '@/lib/pdf-document/pdf-earlier-signed';
import { apiListPdfVersions } from '@/lib/api/pdf-versions';
import { PdfVersionChangesContext } from '@/lib/pdf-document/pdf-version-changes';
import {
  usePdfVersionChangeSteps,
  type PdfVersionChangesDrawing,
} from '@/lib/pdf-document/usePdfVersionChangeSteps';
import { PdfSignatureChip } from './PdfSignatureChip';
import { isSingleKey, PDF_SHORTCUTS } from '@/lib/pdf-document/pdf-shortcuts';
import { editingKeyItem, editTextActions } from '@/lib/pdf-document/pdf-edit-text';
import { useShortcutsEnabled } from '@/hooks/ui/useShortcutsEnabled';
import { pdfPillTitle } from '@/lib/pdf-document/pdf-pill';
import { pdfToolbar } from '@/lib/pdf-document/pdf-toolbar';
import { pdfViewActions } from '@/lib/pdf-document/pdf-view-actions';
import { usePdfHandPan } from '@/lib/pdf-document/usePdfHandPan';
import { usePdfZoomArea } from '@/lib/pdf-document/usePdfZoomArea';
import { usePdfTabOrder } from '@/lib/pdf-document/usePdfTabOrder';
import { SNAPSHOT_COPIED_SAID, usePdfSnapshot } from '@/lib/pdf-document/usePdfSnapshot';
import { usePdfMarksShown, usePdfMarksWake } from '@/lib/pdf-document/usePdfMarksShown';
import { usePdfPagesInput } from '@/lib/pdf-document/usePdfPagesInput';
import { usePdfColumnZoom } from '@/lib/pdf-document/usePdfColumnZoom';
import { usePdfLayerView } from '@/lib/pdf-document/usePdfLayerView';
import { usePdfLinks } from '@/lib/pdf-document/usePdfLinks';
import { usePdfNamedPlaces } from '@/lib/pdf-document/usePdfNamedPlaces';
import { usePdfView } from '@/lib/pdf-document/usePdfView';
import { usePdfViewHistory } from '@/lib/pdf-document/usePdfViewHistory';
import { usePdfReadingText } from '@/lib/pdf-document/usePdfReadingText';
import { usePdfScans } from '@/lib/pdf-document/usePdfScans';
import { usePdfRecognition } from '@/lib/pdf-document/usePdfRecognition';
import { withRecognisedText } from '@/lib/pdf-document/pdf-recognised-text';
import { usePdfThumbnail } from '@/lib/pdf-document/usePdfThumbnail';
import { usePdfDocument } from '@/lib/pdf-document/usePdfDocument';
import { usePdfSurfaceBinding, type PdfOffer } from '@/lib/pdf-document/usePdfSurfaceBinding';
import { useZoomablePage } from '@/lib/zoomable-page';
import { track } from '@/lib/telemetry';
import { PdfFileNotices } from './PdfFileNotices';
import { PdfNoticeBar } from './PdfNoticeBar';
import { PdfReplaceFile } from './PdfReplaceFile';
import { PdfRecognitionProgress } from './PdfRecognitionProgress';
import { PdfRecogniseDialog } from './PdfRecogniseDialog';
import { PdfFieldDataDialog } from './PdfFieldDataDialog';
import { PdfOpenNotices } from './PdfOpenNotices';
import { PdfOpeningPage } from './PdfOpeningPage';
import { PdfViewerPageBar } from './PdfPageBar';
import { PdfPages } from './PdfPages';
import { PdfSelectionBar } from './PdfSelectionBar';
import { PdfLeftPanel } from './PdfLeftPanel';
import { PdfOrganiseView } from './PdfOrganiseView';
import { CustomStampDialog } from './CustomStampDialog';
import { ManageSignaturesDialog } from './ManageSignaturesDialog';
import { SignatureDialog } from './SignatureDialog';
import { ManageStampsDialog } from './ManageStampsDialog';
import { usePdfStampIdentity } from '@/lib/pdf-document/usePdfStampIdentity';
import { PdfClearFieldsDialog } from './PdfClearFieldsDialog';
import { PdfPageMoveDialogs } from './PdfPageMoveDialogs';
import { PdfPageDeleteDialogs } from './PdfPageDeleteDialogs';
import { PdfPageTurnDialogs } from './PdfPageTurnDialogs';
import { PdfFieldGridDialog } from './PdfFieldGridDialog';
import { PdfFieldsAcrossDialog } from './PdfFieldsAcrossDialog';
import { PdfPageCropDialogs } from './PdfPageCropDialogs';
import { PdfPageResizeDialogs } from './PdfPageResizeDialogs';
import { PdfReplacePagesDialogs } from './PdfReplacePagesDialogs';
import { PdfPageLabelsDialogs } from './PdfPageLabelsDialogs';
import { PdfPageExtractDialogs } from './PdfPageExtractDialogs';
import { PdfPageSplitDialogs } from './PdfPageSplitDialogs';
import { PdfCombineFilesDialogs } from './PdfCombineFilesDialogs';
import { PdfPageInsertDialogs } from './PdfPageInsertDialogs';
import { PdfInsertFromPdfDialog } from './PdfInsertFromPdfDialog';
import { PdfPictureDialogs } from './PdfPictureDialogs';
import { PdfLinkDialog } from './PdfLinkDialog';
import { PdfPrintDialog } from './PdfPrintDialog';
import { PdfFlattenDialog } from './PdfFlattenDialog';
import { PdfRedactPagesDialog } from './PdfRedactPagesDialog';
import { PdfRedactFindPanel } from './PdfRedactFindPanel';
import { PdfReduceDialog } from './PdfReduceDialog';
import { PdfProtectDialogs } from './PdfProtectDialogs';
import { PdfHiddenInformationDialog } from './PdfHiddenInformationDialog';
import { PdfRedactionsApplyDialog } from './PdfRedactionsApplyDialog';
import { PdfCompareDialog } from './PdfCompareDialog';
import { PdfCompareView } from './PdfCompareView';
import { PdfHeadingsDialog } from './PdfHeadingsDialog';
import { PdfHeaderFooterDialogs } from './PdfHeaderFooterDialogs';
import { PdfWatermarkDialogs } from './PdfWatermarkDialogs';
import { PdfBackgroundDialogs } from './PdfBackgroundDialogs';
import { PdfPropertiesDialog } from './PdfPropertiesDialog';
import { CertificateSignatureDialog } from './CertificateSignatureDialog';
import { TimeStampDialog } from './TimeStampDialog';
import { PdfFindBar } from './PdfFindBar';
import { PdfFindResults } from './PdfFindResults';
import { PdfMarkPropertiesPanel } from './PdfMarkPropertiesPanel';
import { PdfFieldPropertiesPanel } from './PdfFieldPropertiesPanel';
import { PdfLinkPropertiesPanel } from './PdfLinkPropertiesPanel';
import { PdfTextSpacingPanel } from './PdfTextSpacingPanel';
import { PdfCommentsPanel } from './PdfCommentsPanel';
import { PdfThreadMargin } from './PdfThreadMargin';
import { PdfAreaBox } from './PdfAreaBox';
import type { OfficeLock } from '@/lib/office/office-lock';
import type { OfficeCommenter } from '@/lib/office/review/office-commenter';
import type { ArrivingThread } from '@/lib/office/review/useArrivingThread';
import type { CommentNotifySend } from '@/lib/office/review/useCommentNotify';
import type { LinkDocument } from '@/lib/text-document/text-document-links';
import { usePdfCommentFilters } from '@/lib/pdf-document/usePdfCommentFilters';
import { usePdfReading } from '@/lib/pdf-document/usePdfReading';
import { usePdfThreads } from '@/lib/pdf-document/usePdfThreads';
import { usePdfThreadArrival } from '@/lib/pdf-document/usePdfThreadArrival';
import {
  openThreadComments,
  openThreadCounts,
  placedDraftOf,
} from '@/lib/pdf-document/pdf-page-threads';
import { usePdfChangeRefusals } from '@/lib/pdf-document/pdf-certified-refusals';
import { usePdfUndoSteps } from '@/lib/pdf-document/usePdfUndoSteps';
import { usePdfReplace, usePdfReplaceSource } from '@/lib/pdf-document/usePdfReplace';
import { COMMENTS_PANEL } from '@/lib/pdf-document/pdf-panel-specs';

const NO_PAGES: readonly PageInfo[] = [];
const NO_IDS: readonly string[] = [];
// A PDF drops what the room refused, so nothing waits for an unlock.
const nothingKept = () => {};
// A version shown read-only sends nothing to a room.
const NO_ROOM = () => Promise.resolve(false);
const NO_ANSWER = () => Promise.resolve('unanswered' as const);
const NO_DOCUMENTS: readonly LinkDocument[] = [];

const typesText = (target: EventTarget | null): boolean =>
  target instanceof HTMLElement &&
  (target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName));

export function PdfDocumentSurface({
  scope,
  documentName,
  tabName = '',
  level,
  canReview,
  lock = null,
  author,
  authorKey,
  commenter = null,
  selfUserId = null,
  notify,
  arrival = null,
  chrome,
  present,
  sequence,
  offer,
  home = 'room',
  version = null,
  early = null,
  titleRow = true,
  versionChanges = null,
  documents = NO_DOCUMENTS,
}: {
  scope: PdfDocumentScope;
  documentName: string;
  // The tab's name, for Help > Report abuse (docs/specs/016-platform/abuse-reports.md "Where").
  tabName?: string;
  // The level the surface is drawn for: no more than what the session may change on a PDF.
  level: AccessLevel;
  // Whether this session may change what Reviewing changes (`can.pdfReviews`).
  canReview: boolean;
  // The tab's lock, where it holds this session back (docs/specs/006-document/locked-tabs.md "In the editor").
  lock?: OfficeLock | null;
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
  sequence: (op: PdfStoredAsking) => Promise<boolean>;
  offer: PdfOffer;
  // Where the PDF is: its document's room, or This Browser ("Offline and This Browser"). A surface is keyed by it.
  home?: PdfHome;
  // A version read in place of the tab's state and stored file, shown read-only (signing.md "View signed version").
  version?: PdfVersion | null;
  // The PDF as the first pages opened it (performance.md "The first pages"), taken over rather than opened again.
  early?: PdfDocumentDeps | null;
  // Whether the title row is drawn: none inside version history's own frame (version-history.md "The mode").
  titleRow?: boolean;
  // What the version drawn changed, and where its keys' step goes (version-history.md "Show changes"); none elsewhere.
  versionChanges?: PdfVersionChangesDrawing | null;
  // The person's LiveDoc documents, which the Link tool offers to link to (objects.md "Links").
  documents?: readonly LinkDocument[];
}) {
  const root = useRef<HTMLDivElement | null>(null);
  const [attempt, setAttempt] = useState(0);
  const { ownerId, documentId, tabId, shareCode } = scope;
  // Help > Report abuse: a hosted PDF's tab; none in This Browser.
  const abusePlace = useOfficeAbusePlace(home === 'this-browser' ? null : scope, () => tabName);
  // Where its live changes and stored file come from, and what reads them.
  const { bind, deps, live } = usePdfSurfaceBinding({
    ...{ scope, home, version, early },
    // On a locked tab the comments still go to the room.
    ...{ canReview: canReview || lock !== null, sequence, offer, level },
  });
  useZoomablePage('pdf');
  const open = usePdfDocument(scope, bind, attempt, deps);
  // A file that forbids changes is drawn for Viewing until its permissions password is given (opening.md).
  const drawnLevel = pdfLimitedLevel(level, open.phase === 'ready' ? open.permissions : null);
  const {
    mode: heldIn,
    choice,
    actions: modeActions,
  } = useOfficeMode(drawnLevel, PDF_MODES, 'PdfDocumentMode', undefined, lock);
  // Locked is drawn as Viewing is, but for the comments (`speaker`).
  const mode = heldIn === 'locked' ? 'viewing' : heldIn;
  // Said as a lock arrives; a change it kept out is said as any the room refused is (droppedChangeCopy).
  const { notice: lockNotice } = useOfficeLockNotice(lock, nothingKept);
  const [problem, setProblem] = useState<string | null>(null);
  const ready = open.phase === 'ready' ? open : null;
  // Marks are Reviewing's: in Viewing a tool that marks is neither offered nor in hand (editing-modes.md).
  const marking = canReview && mode !== 'viewing' && ready !== null;
  // Threads are Reviewing's too, but a lock leaves them: what stands on the pages is still talked about, nothing new is
  // put on them (docs/specs/006-document/locked-tabs.md "What a lock leaves").
  const speaker = marking || (heldIn === 'locked' && ready !== null) ? commenter : null;
  const marks = useMemo(() => (ready ? pdfMarksStore(ready.binding.doc) : null), [ready]);
  // "Changing a mark": the marks a person may change, the file's own among them, and those the pages are drawn without.
  const changeable = useMemo(
    () => (ready && marks ? pdfChangeableStore(ready.binding.doc, marks) : null),
    [ready, marks],
  );
  // reading-surface.md "View": Marks, every mark shown or hidden for this person.
  const marksShown = usePdfMarksShown(ready !== null);
  const marksHidden = usePdfFileMarksHidden(
    ready?.engine ?? null,
    ready?.binding.doc ?? null,
    !marksShown.shown,
  );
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
  // editing-text.md "Typing", "Together": the boxes edited, drawn in every mode; written where page text may change.
  const textEdits = usePdfTextEdits(ready, drawnLevel === 'edit');
  const textFormat = usePdfTextFormat(textEdits, mode === 'editing');
  const textBoxTool = usePdfTextBoxToolAction(textEdits, mode === 'editing');
  // editing-text.md "Split and Join": the caret's box split, the boxes chosen joined, shared at once.
  const textGrouping = usePdfTextGrouping(
    ready,
    textEdits,
    mode === 'editing' && drawnLevel === 'edit',
  );
  // editing-text.md "Find and replace": the boxes' words, while this person may replace them.
  const replaceSource = usePdfReplaceSource(
    ready,
    textEdits,
    mode === 'editing' && drawnLevel === 'edit',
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
      log: debugLog,
    }),
    [ownerId, documentId, shareCode, tabId, live],
  );
  // document-tools.md "Flattening": Tools > Flatten, an Editor's; in This Browser the stored file is replaced here
  // (live-editing-and-storage.md "Flattening here replaces the stored file"), and so it is for the budget.
  const localStoredRoom = useMemo(() => pdfLocalStoredRoom({ documentId }), [documentId]);
  usePdfBudgetWatch(ready, home === 'room' ? storedRoom : localStoredRoom, {
    ...{ tabId, readPicture: readStampPicture, live },
  });
  // document-tools.md "Reducing file size": Tools > Reduce file size, an Editor's rewrite as Flattening is.
  const rewriteDeps = useMemo(
    () =>
      ready && level === 'edit'
        ? {
            ...(home === 'room' ? storedRoom : localStoredRoom),
            tabId,
            doc: ready.binding.doc,
            storedFile: ready.storedFile,
            storedBytes: ready.bytes,
            pages: ready.pages.length,
            engine: ready.engine,
            readPicture: readStampPicture,
            isSaved: ready.binding.isSaved,
          }
        : null,
    [ready, home, level, storedRoom, localStoredRoom, readStampPicture, tabId],
  );
  const flatten = usePdfFlatten({ deps: rewriteDeps, onProblem: setProblem });
  const reduce = usePdfReduce({ deps: rewriteDeps, onProblem: setProblem });
  const protect = usePdfProtect({
    deps: rewriteDeps,
    isProtected: ready?.protected ?? false,
    onProblem: setProblem,
  });
  const hidden = usePdfHiddenInformation({ deps: rewriteDeps, onProblem: setProblem });
  // files-print-and-sync.md "Replacing": File > Replace file, in the room alone, where version history keeps the earlier file.
  const replaceFile = usePdfReplaceFile({
    deps: home === 'room' ? rewriteDeps : null,
    onProblem: setProblem,
  });
  // redaction-and-protection.md "Applying": a redacted copy filed beside this one, or this PDF redacted.
  const redactDeps = useMemo(
    () =>
      rewriteDeps
        ? { ...rewriteDeps, documentName, storeCopy: pdfPagesStore(ownerId, home, documentId) }
        : null,
    [rewriteDeps, documentName, ownerId, home, documentId],
  );
  const redact = usePdfRedactionsApply({ deps: redactDeps, onProblem: setProblem });

  usePdfThumbnail(ready, marks, scope, home, level);

  usePdfChangeProblems(ready, live, setProblem);

  // "Undo": the person's own steps on these live changes; a step returning shows the page it was made on.
  const undo = ready?.undo ?? null;
  const steps = usePdfUndoSteps(undo);
  const pages = ready?.pages ?? null;
  // "The pages", "The page bar": the person's own view of the pages, and what moves it.
  const viewer = usePdfView(pages ?? NO_PAGES, tabId);
  const pagesInput = usePdfPagesInput(viewer);
  // accessibility.md "Keyboard": Tab walks each page's marks and links in reading order, then its fields.
  usePdfTabOrder(viewer.element);
  usePdfInitialView(ready, viewer);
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
  const changesShown = usePdfVersionChangeSteps({
    drawing: versionChanges,
    engine: ready?.engine ?? null,
    pages,
    goToPage,
  });
  // "The left panel": the shell's, one open at a time, remembered for every PDF; closing it gives the pages the keys.
  const panels = useOfficePanels({
    kind: 'PdfDocument',
    panels: PDF_PANELS,
    onFocusDocument: () => pagesElement?.focus(),
  });
  // objects.md "Named places": listed for the Places tab, the link editor and following; changed in Editing.
  const namedPlaces = usePdfNamedPlaces(
    ready,
    { placeInView: viewer.placeInView, turns: viewer.view.turns },
    mode === 'editing' && drawnLevel === 'edit',
  );
  const links = usePdfLinks({
    pages: pages ?? NO_PAGES,
    turns: viewer.view.turns,
    engine: ready?.engine ?? null,
    places: namedPlaces.places.listed,
    goTo: jump,
  });
  const { reveal } = panels;
  const leftOpen = panels.open.left;
  // The file's certificate signatures, checked once a stored file (signing.md "The signatures panel").
  const signatures = usePdfSignatures(ready?.engine ?? null, ready?.storedFile ?? null);
  const signed = signatures.read.phase === 'ready' ? signatures.read.signatures : [];
  usePdfChangeRefusals(ready?.binding.doc ?? null, signatures.read, setProblem);
  const chipWords = signatureChip(signed);
  const revealSignatures = useCallback(() => reveal(SIGNATURES_PANEL), [reveal]);
  const signedFields = usePdfSignedFields(signatures, revealSignatures);
  // ⌘⌥⇧T: focus in the left panel open, or Thumbnails opened.
  const revealLeft = useCallback(
    () => reveal(PDF_PANELS.find((panel) => panel.id === leftOpen) ?? THUMBNAILS_PANEL),
    [reveal, leftOpen],
  );
  // organising-pages.md "Together": the view kept on its page, and moved on, said so, when another deletes it.
  const deletedHere = usePdfDeletedHere(ready?.binding.doc ?? null);
  const followPage = usePdfPageFollow({ undo, pages, view: viewer, ...deletedHere });

  // custom-stamps.md "Where they are kept": a person's own stamps, where the deployment stores
  // files; and a PDF inserted (organising-pages.md "Inserting"), kept as the stamps' pictures are.
  const { filesEnabled } = useCapabilities();
  const keeps = useSaveLocationOfNew(ownerId, home === 'this-browser');
  const customStamps = useMemo(
    () =>
      filesEnabled
        ? {
            ownerId,
            keeps,
            send: (key: BlobKey, bytes: Uint8Array<ArrayBuffer>) =>
              pdfBlobSendOf(home)({ ownerId, documentId, tabId, shareCode }, key, bytes),
          }
        : null,
    [filesEnabled, home, ownerId, keeps, documentId, tabId, shareCode],
  );
  const organising = mode === 'editing' && drawnLevel === 'edit';
  // document-tools.md "Properties": everyone reads them; an Editor in Editing changes them.
  const documentProperties = usePdfDocumentProperties({
    ready,
    editing: organising,
    name: documentName,
  });
  const insertPlace = useMemo(() => ({ ownerId, documentId }), [ownerId, documentId]);
  const copyOut = chrome?.copyOut ?? true;
  const pagesHere = useMemo(
    () => ({ ownerId, documentId, tabId, shareCode, name: documentName, copyOut }),
    [ownerId, documentId, tabId, shareCode, documentName, copyOut],
  );
  const pageOrganising = usePdfPageOrganising({
    ready,
    editing: organising,
    page: viewer.page,
    author,
    places: namedPlaces.places.listed,
    onLanded: followPage,
    onOpenPage: jump,
    sendFile: customStamps?.send ?? null,
    place: insertPlace,
    here: pagesHere,
    scaling: rewriteDeps,
  });
  // files-print-and-sync.md "From an open PDF document": File > Open, and a PDF dropped on the pages.
  const pdfOpening = usePdfOpening({
    ownerId,
    documentId,
    home,
    pagesElement,
    insert: pageOrganising.fromPdf,
    onProblem: setProblem,
  });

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
  // signing.md "The signatures panel": View signed version, over the whole window; a version offers none of its own.
  const signedVersion = usePdfSignedVersion({ readStored, onProblem: setProblem });
  const { open: openSignedVersion } = signedVersion;
  const viewVersion = useCallback(
    (signature: FileSignature) => void openSignedVersion(signature),
    [openSignedVersion],
  );
  // document-tools.md "Comparing": this PDF now, its bake, with another, over the whole window.
  const compareNow = useMemo(
    () =>
      ready && readStored
        ? {
            engine: ready.engine,
            doc: ready.binding.doc,
            documentName,
            readStored,
            readPicture: readStampPicture,
          }
        : null,
    [ready, readStored, documentName, readStampPicture],
  );
  const compare = usePdfCompare({
    now: compareNow,
    startEngine: deps.startEngine,
    readStored,
    place: insertPlace,
  });

  // organising-pages.md "Deleting, extracting and replacing", "Splitting", "Combining files": new PDF documents.
  const {
    extracts,
    splits,
    combines,
    actions: pageActions,
  } = usePdfPagesOut({
    ready,
    mayCopyOut: canReview && (chrome?.copyOut ?? true) && version === null,
    organising: pageOrganising,
    page: viewer.page,
    ...{ documentName, readStored, readPicture: readStampPicture },
    place: { ownerId, home, documentId },
    onProblem: setProblem,
  });

  // "Selecting text", "Copy", "Find", "The context menu": the person's own reading of the pages' text.
  // scans.md: which pages are scans, and the words recognised on them, which are such a page's text.
  const scans = usePdfScans(ready?.engine ?? null, pages, ready?.binding.doc ?? null);
  const readingEngine = useMemo(
    () => (ready ? withRecognisedText(ready.engine, ready.pages, scans.recognised) : null),
    [ready, scans.recognised],
  );
  const pageNames = useMemo(() => ready?.pages.map((page) => page.name) ?? [], [ready]);
  // files-print-and-sync.md "Downloading": File > Download's every item, the pages read as they stand.
  const shownPages = useMemo(
    () => (ready && readingEngine ? { pages: ready.pages, reading: readingEngine } : null),
    [ready, readingEngine],
  );
  const downloads = usePdfDownloads({
    engine: ready?.engine ?? null,
    doc: ready?.binding.doc ?? null,
    shown: shownPages,
    marks,
    documentName,
    readStored,
    readPicture: readStampPicture,
    layersHidden: layerView.hidden,
    onProblem: setProblem,
  });
  // files-print-and-sync.md "Other kinds meeting a PDF": File > Open as a text document, a copy.
  const openAsText = usePdfOpenAsText({
    ownerId,
    home,
    engine: ready?.engine ?? null,
    doc: ready?.binding.doc ?? null,
    documentName,
    readStored,
    readPicture: readStampPicture,
    onProblem: setProblem,
  });
  // version-history.md "The mode": File > Version history, each version drawn read-only as any PDF is drawn.
  const renderVersion = useCallback(
    (shown: PdfVersion, key: string, changes: PdfVersionChangesDrawing | null) => (
      <PdfDocumentSurface
        key={key}
        // Under a name of its own: nothing of the tab's live session (presence, drafts, its kept view) reaches it.
        scope={{ ...scope, tabId: `${tabId}:version` }}
        documentName={documentName}
        level="view"
        canReview={false}
        author={author}
        authorKey={null}
        chrome={null}
        present={false}
        sequence={NO_ROOM}
        offer={NO_ANSWER}
        home={home}
        version={shown}
        titleRow={false}
        versionChanges={changes}
      />
    ),
    [scope, tabId, documentName, author, home],
  );
  const versionHistory = usePdfVersionHistory({
    scope,
    local: home === 'this-browser',
    level,
    author: { name: author },
    renderVersion,
    onClosed: focusPagesElement,
    onCompare: compare.comparing.compareVersion,
  });
  // signing.md "Changes after a signature": the signed versions a rewrite left behind, read as the signatures panel
  // opens, each opening version history on itself; none in This Browser, which keeps no versions, nor in a version.
  const { openVersion } = versionHistory;
  const earlierSigned = useMemo<PdfEarlierSignedSource | null>(
    () =>
      home === 'this-browser' || version !== null || !storedFile || !readStored
        ? null
        : {
            read: async () => {
              const list = await apiListPdfVersions(scope);
              const read = await earlierSignedRows({
                versions: list.versions,
                stored: storedFile,
                readStored,
                readBlob: (key) => deps.readBlob(scope, key),
              });
              if (read.unread > 0) debugLog(`[pdf] earlier-signed-unread count=${read.unread}`);
              return read.rows;
            },
            onView: openVersion,
          },
    [home, version, storedFile, readStored, scope, deps, openVersion],
  );
  // The save status's details say the last edit, which opens version history (version-history.md "The mode").
  const { saveDetails } = versionHistory;
  const saveStatus = ready?.binding.saveStatus ?? null;
  const shownSaveStatus = useMemo(
    () => (saveDetails && saveStatus ? { ...saveStatus, details: saveDetails } : saveStatus),
    [saveStatus, saveDetails],
  );
  const copyingOut = useMemo(
    () => ({ ...downloads.actions, ...openAsText, ...versionHistory.actions }),
    [downloads.actions, openAsText, versionHistory.actions],
  );
  // scans.md "What recognition gives": the pages waiting, and those read from recognised words, for the tree and Find.
  const { scans: judged, recognised: recognisedWords, waiting: scansWaiting } = scans;
  const scanReading = useMemo(
    () => scanReadingOf({ scans: judged, recognised: recognisedWords, waiting: scansWaiting }),
    [judged, recognisedWords, scansWaiting],
  );
  const recognisedFound = useMemo(
    () => recognisedPlaces(scanReading, pageNames),
    [scanReading, pageNames],
  );
  // scans.md "Reviewing recognised text": Tools > Review recognised text, a reviewer's.
  const recognisedReview = usePdfRecognisedReview({
    doc: ready?.binding.doc ?? null,
    recognised: recognisedWords,
    pages: pageNames,
    canReview,
  });
  // scans.md "Writing it into the file": Tools > Include recognised text, an Editor's rewrite as Reducing is.
  const includeRecognised = usePdfIncludeRecognised({
    deps: rewriteDeps,
    holdsRecognised: scans.recognised.size > 0,
    onProblem: setProblem,
  });
  const recognition = usePdfRecognition({
    engine: ready?.engine ?? null,
    doc: ready?.binding.doc ?? null,
    pages,
    scans,
    page: viewer.page,
    may: canReview && version === null,
    onProblem: setProblem,
  });
  const reading = usePdfReadingText({
    engine: readingEngine,
    pages,
    page: viewer.page,
    turns: viewer.view.turns,
    pagesElement,
    mayCopy: ready?.permissions.copy ?? false,
    jump,
    follow: links.follow,
    step: history.step,
    onProblem: setProblem,
    boxes: replaceSource,
  });
  const { selection: textSelection, find } = reading;
  // document-tools.md "Changing bookmarks": the Bookmarks tab's changes in Editing, and Insert > Bookmark.
  const selectedText = useCallback(
    () => textSelection.selected?.text ?? '',
    [textSelection.selected],
  );
  const revealOutline = useCallback(() => reveal(OUTLINE_PANEL), [reveal]);
  const revealEmbeddedFiles = useCallback(() => reveal(EMBEDDED_FILES_PANEL), [reveal]);
  const bookmarks = usePdfBookmarkChanging({
    live: ready,
    view: { placeInView: viewer.placeInView, turns: viewer.view.turns, zoom: viewer.view.zoom },
    offered: organising,
    selectedText,
    revealOutline,
  });
  // "Making bookmarks from headings": Insert > Bookmarks from headings.
  const headings = usePdfBookmarksFromHeadings({ ready, editing: organising, revealOutline });
  // "Headers and footers": Insert > Header and footer.
  const headerFooters = usePdfHeaderFooters({
    ready,
    editing: organising,
    documentName,
    scaling: rewriteDeps,
  });
  // "Watermarks": Insert > Watermark.
  const watermarks = usePdfWatermarks({
    ...{ ready, editing: organising, readPicture: readStampPicture },
    send: customStamps?.send ?? null,
  });
  // "Backgrounds": Insert > Background.
  const backgrounds = usePdfBackgrounds({
    ...{ ready, editing: organising, readPicture: readStampPicture },
    send: customStamps?.send ?? null,
  });
  // "Embedded files": the panel's list, and Insert > Embedded file.
  const embeddedFiles = usePdfEmbeddedFiles({
    live: ready,
    offered: organising,
    readBlob: readStampPicture,
    send: customStamps?.send ?? null,
    reveal: revealEmbeddedFiles,
  });
  const everyDrawn = headerFooters.drawn + watermarks.drawn + backgrounds.drawn;
  const replace = usePdfReplace({ find, source: replaceSource, edits: textEdits });
  // "Making a mark": the tool in hand, and the text marks it makes.
  // "A mark as it is made": this person's Drawing stroke sent as it grows, and the others' drawn.
  const sendStroke = usePdfDraftSend({ tabId, pages });
  // objects.md: the pictures and shapes placed, deleted and added, drawn in every mode; changed with the Object tool.
  const objects = usePdfObjects(
    ready,
    textEdits,
    {
      writable: drawnLevel === 'edit',
      editing: mode === 'editing',
      documents,
      places: namedPlaces.places.listed,
      selection: textSelection,
      tab: tabId,
      mayCopy: ready?.permissions.copy ?? false,
    },
    {
      ...{
        page: viewer.page,
        turns: viewer.view.turns,
        pagesElement,
        send: customStamps?.send ?? null,
        copyOut: chrome?.copyOut ?? true,
      },
      ...{ readPicture: readStampPicture, documentName, onProblem: setProblem },
    },
  );
  // What each page was drawn again for: its objects and text, and every set of headers and footers and watermark.
  const drawings = useMemo(
    () => withEveryPage(objects.drawings, pages?.length ?? 0, everyDrawn),
    [objects.drawings, pages, everyDrawn],
  );
  // marks.md "Stamps": the person's stamp identity, kept in their preferences.
  const stampIdentity = usePdfStampIdentity({ ownerId });
  const tools = usePdfMarkTools({
    custom: customStamps,
    identity: stampIdentity,
    ready,
    marking,
    redacting: organising,
    author,
    authorKey,
    selected: textSelection.selected,
    clearSelection: textSelection.clear,
    focusPages: focusPagesElement,
    onProblem: setProblem,
    onStroke: sendStroke,
    engine: ready?.engine ?? null,
    toContent: objects.toContent,
  });
  // reading-surface.md "The toolbar": the Hand, taken or Space held, drags the pages; the Zoom tool's drag zooms, as
  // does View > Zoom > Zoom to selection.
  const hand = usePdfHandPan(viewer, tools.pointer === 'hand');
  const { takePointer } = tools;
  const takeSnapshotTool = useCallback(() => takePointer('snapshot'), [takePointer]);
  // reading-surface.md "Edit": a snapshot draws the live marks only while View > Marks shows them.
  const snapshotMarksOn = useCallback(
    (page: PageInfo) => (marks && marksShown.shown ? marksOnPage(marks.get(), page.name) : []),
    [marks, marksShown.shown],
  );
  const zoomArea = usePdfZoomArea({
    viewer,
    active: tools.pointer === 'zoom',
    textSelected: textSelection.selected !== null,
  });
  // reading-surface.md "Edit": Take a snapshot copies a dragged area of a page as a picture.
  const snapshot = usePdfSnapshot({
    element: viewer.element,
    taken: tools.pointer === 'snapshot',
    take: takeSnapshotTool,
    mayCopy: ready?.permissions.copy ?? false,
    engine: ready?.engine ?? null,
    pages: shownPages?.pages ?? null,
    turns: viewer.view.turns,
    hidden: layerView.hidden,
    marksOn: snapshotMarksOn,
    onProblem: setProblem,
  });
  // redaction-and-protection.md "Marking": Tools > Redact > Mark pages…, an Editor's in Editing.
  const redactPages = usePdfRedactPages({
    ready,
    offered: organising,
    texts: textSelection.texts,
    author,
    authorKey,
    onProblem: setProblem,
  });
  const noFields = usePdfNoFieldsNotice({
    documentId,
    noFields: ready?.form === 'none',
    filling: isFillTool(tools.inHand),
  });
  // "Changing a mark": the marks this person selected, moved and deleted.
  // "Share roles": an Editor changes any mark, a Participant their own; a redaction mark only an Editor, in Editing
  // (redaction-and-protection.md "A redaction mark").
  const mayChange = useCallback(
    (mark: Mark) =>
      mark.kind === 'redaction' ? organising : level === 'edit' || Mark.isOwn(mark, authorKey),
    [level, authorKey, organising],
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
  // "Changing a mark": Arrange, the selected marks among their page's.
  const markOrder = usePdfMarkOrder({
    ready,
    marks: changeable,
    chosen: markSelection.chosen,
    marking,
    takesFileMarks: level === 'edit',
    focusPages: focusPagesElement,
  });
  const { pickTool: pickMarkTool } = tools;
  const selectTool = useCallback(() => pickMarkTool('select'), [pickMarkTool]);
  // "Changing a mark": Copy, cut, paste, duplicate; objects.md "Arranging": Paste, for marks and objects alike.
  const markClipboard = usePdfMarkClipboard({
    ready,
    marks: changeable,
    chosen: markSelection.chosen,
    marking,
    ...{ tab: tabId, page: viewer.page, turns: viewer.view.turns, pagesElement },
    ...{ author, authorKey, readPicture: readStampPicture, send: customStamps?.send ?? null },
    select: markSelection.select,
    takeSelect: selectTool,
    onProblem: setProblem,
  });
  // editing-text.md "Boxes as objects": Copy, cut, paste, duplicate of the box selected, in Editing.
  const textBoxClipboard = usePdfTextBoxClipboard({
    live: ready,
    edits: textEdits,
    ...{ tab: tabId, page: viewer.page },
    editing: mode === 'editing' && drawnLevel === 'edit',
    mayCopy: ready?.permissions.copy ?? false,
    onProblem: setProblem,
  });
  // signing.md "Certificate signatures", "A time stamp alone": signing with a certificate, a time stamp alone, and a
  // visible signature's place.
  const { certificateSigning, timeStamping, certificatePlace, verificationAdding } =
    usePdfSurfaceSigning({
      ready,
      marking,
      participant: level !== 'edit',
      stored: home === 'room' ? storedRoom : localStoredRoom,
      tabId,
      readPicture: readStampPicture,
      kept: tools.manageSignaturesDialog,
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
  // live-editing-and-storage.md "Undo": a step taken back or made again puts back what was selected as it began, the
  // marks' keys on the first of them, as a press would leave them.
  usePdfUndoSelection({
    undo,
    pages,
    selecting: {
      marks: { ...markSelection, focus: marking ? keyPlacing.keys.placed : null },
      objects: objects.edits.selection,
      textBox: textEdits.selection,
      organise: pageOrganising.organise,
    },
  });
  // "Changing a mark": the selected marks' colour, fill, size and Format menu looks.
  // "Presence": the page in view, the mode and the mark held, said for the tab this person is on; the others' held marks.
  // editing-text.md "Together": the box typed in is this person's while they type.
  const boxHeld = usePdfTextBoxHold(textEdits.caret, pages);
  const presenceFocus = usePdfPresencePlace({
    tabId,
    present,
    pages,
    page: viewer.page,
    mode,
    chosen: markSelection.chosen,
    text: textSelection.selected,
    reviews: canReview,
    box: boxHeld,
  });
  const peers = usePdfPresencePeers(tabId);
  // editing-modes.md "What the others see": each person's avatar names their mode ("Ada, editing").
  const peopleDoing = useMemo(
    () => new Map(peers.map((peer) => [peer.id, peer.place.mode])),
    [peers],
  );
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
  const closeFindList = useCallback(() => setListOpen(false), [setListOpen]);
  // redaction-and-protection.md "Finding text to redact": its panel on the right, Find's results giving it up,
  // and Properties opening closing it.
  const redactFind = usePdfRedactFind({
    ready,
    offered: organising,
    texts: textSelection.texts,
    marks: changeable,
    author,
    authorKey,
    jump: { engine: ready?.engine ?? null, turns: viewer.view.turns, jump },
    covered: findListShown,
    onOpen: closeFindList,
    onProblem: setProblem,
  });
  const { close: closeRedactFind } = redactFind.finding;
  const closeFindAndRedactFind = useCallback(() => {
    closeFindList();
    closeRedactFind();
  }, [closeFindList, closeRedactFind]);
  const markProperties = usePdfMarkProperties({
    ready,
    marks: changeable,
    marking,
    chosen: markSelection.chosen,
    covered: findListShown || redactFind.finding.open,
    onOpen: closeFindAndRedactFind,
    readFile: readStampPicture,
  });
  // editing-text.md "The Spacing panel": the caret's box's spacing, on the right above the comments panel; Find's
  // results or the comments panel opening close it.
  const textSpacing = usePdfTextSpacing({
    edits: textEdits,
    editing: mode === 'editing',
    covered: findListShown || panels.open.right === COMMENTS_PANEL.id,
    onOpen: closeFindList,
  });
  const textActions = useMemo(
    () => ({
      ...textFormat.actions,
      ...textSpacing.actions,
      ...textBoxTool,
      ...textGrouping,
      ...objects.actions,
      ...textBoxClipboard.actions,
    }),
    [
      textFormat.actions,
      textSpacing.actions,
      textBoxTool,
      textGrouping,
      objects.actions,
      textBoxClipboard.actions,
    ],
  );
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
    commenter: speaker,
    marks: changeable,
    selectedText: marking ? textSelection.selected : null,
    clearSelection: textSelection.clear,
    chosen: markSelection.chosen?.ids ?? NO_IDS,
    showPage,
    onProblem: setProblem,
    tools: marking ? placingTools : null,
    texts: textSelection.texts,
    notify,
  });
  // comments.md "Threads": the reader's own read state and ticks, kept in this browser.
  const threadReading = usePdfReading({
    documentId,
    threads: threads.threads,
    selected: threads.selected,
    selfKey: speaker?.key ?? '',
    letGo: threads.letGo,
  });
  usePdfThreadArrival({
    arrival,
    doc: ready?.binding.doc ?? null,
    go: threads.go,
    onProblem: setProblem,
  });
  // View > Marks: a mark tool taken, or a thread chosen, shows the marks again.
  usePdfMarksWake(tools.inHand !== 'select' ? tools.inHand : threads.selected, marksShown.show);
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
  const commenting = speaker !== null;
  const pageThreads = useMemo(
    () => ({
      counts: openThreadCounts(threadList),
      comments: openThreadComments(threadList),
      selected: threadSelected,
      commenting,
      press: pressThread,
      placed: placedDraftOf(threads.draft),
    }),
    [threadList, threadSelected, commenting, pressThread, threads.draft],
  );
  // fields.md "Filling": the fields as controls, for a session that reviews, in Reviewing and Editing; their tab
  // order, Highlight fields and Next field.
  // building-fields.md "The field tools": field building on, which reads the form for its names.
  const [buildingFields, setBuildingFields] = useState(false);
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
    building: buildingFields && mode === 'editing',
    pages: pagesElement,
    page: viewer.page,
    goToPage,
    focusPages: focusPagesElement,
    documentName,
  });
  const { filling } = fields;
  // building-fields.md "A field of the file": its Look, read from the stored file while fields are built.
  const fileProperties = usePdfFileFieldProperties({
    engine: ready?.engine ?? null,
    building: buildingFields && mode === 'editing' && drawnLevel === 'edit',
  });
  const fieldBuilding = usePdfFieldBuilding({
    live: ready ? { doc: ready.binding.doc, pages: ready.pages, undo: ready.undo } : null,
    offered: mode === 'editing' && drawnLevel === 'edit',
    on: buildingFields,
    setOn: setBuildingFields,
    fileFields: fields.listing.read.fields,
    fileProperties,
    pageInView: viewer.page,
  });
  // building-fields.md "Tab order and calculation order": By hand and the calculation order, from the Fields panel
  // while building.
  const calculation = usePdfCalculationOrder({
    engine: ready?.engine ?? null,
    doc: ready?.binding.doc ?? null,
    building: fieldBuilding.building !== null,
    pages: ready?.pages ?? NO_PAGES,
    fields: fields.listing.read.fields,
    write: fieldBuilding.write,
  });
  // building-fields.md "Detecting fields": More ▸ Detect fields, its proposals shown on their pages.
  const detection = usePdfFieldDetection({
    engine: ready?.engine ?? null,
    building: fieldBuilding.building !== null,
    pages: ready?.pages ?? NO_PAGES,
    copy: fieldBuilding.copy,
  });
  const fieldsListing = useMemo(
    () => ({
      ...fields.listing,
      reorder: fieldBuilding.reorder,
      calculation,
      detection,
      onGoToPage: goToPage,
    }),
    [fields.listing, fieldBuilding.reorder, calculation, detection, goToPage],
  );
  // building-fields.md "The field tools": Preview shows the pages as they fill, building drawn over none of them.
  const fieldPreview = usePdfFieldPreview(fieldBuilding.building !== null);
  const pageBuilding = useMemo(() => {
    const building = fieldPreview.previewing ? null : fieldBuilding.building;
    if (!building || !detection?.open) return building;
    const at = new Map((ready?.pages ?? NO_PAGES).map(({ name }, index) => [name, index]));
    return { ...building, proposed: (page: PageName) => detection.onPage(at.get(page) ?? -1) };
  }, [fieldBuilding.building, fieldPreview.previewing, detection, ready?.pages]);
  // building-fields.md "Arranging fields": Copy and paste of the fields built selected, in Editing.
  const fieldClipboard = usePdfFieldClipboard({
    live: ready,
    target: fieldBuilding.clip,
    ...{ tab: tabId, page: viewer.page },
    editing: mode === 'editing' && drawnLevel === 'edit',
    onProblem: setProblem,
  });
  const paste = usePdfPaste({
    landing: {
      objects: objects.land,
      marks: markClipboard.land,
      boxes: textBoxClipboard.land,
      fields: fieldClipboard.land,
    },
    pagesElement,
    onProblem: setProblem,
  });
  const markSelectionActions = useMemo(
    () => ({ ...markSelection.actions, ...markOrder, ...markClipboard.actions, ...paste }),
    [markSelection.actions, markOrder, markClipboard.actions, paste],
  );
  const zoomToColumn = usePdfColumnZoom(viewer, textSelection.texts);
  // "Read mode", "Full screen": one person's room for the pages.
  const readMode = usePdfReadMode();
  const [column, setColumn] = useState<HTMLDivElement | null>(null);
  const fullScreen = usePdfFullScreen({
    element: ready ? column : null,
    view: viewer.view,
    setWholeView: viewer.setWholeView,
  });

  const viewActions = useMemo(
    () => ({
      ...viewChrome.actions,
      ...zoomArea.actions,
      ...snapshot.actions,
      ...marksShown.actions,
    }),
    [viewChrome.actions, zoomArea.actions, snapshot.actions, marksShown.actions],
  );
  const surfaceActions = usePdfSurfaceActions({
    mode: modeActions,
    downloads: copyingOut,
    ready: ready !== null,
    summary: summaryActions,
    flatten: flatten.actions,
    certificate: certificateSigning.actions,
    timeStamp: timeStamping.actions,
    view: viewActions,
    panels: readMode.on ? null : panels.actions,
    revealLeft,
    history: history.actions,
    reading: reading.actions,
    printing: printing.actions,
    readMode: readMode.actions,
    darkPages: darkPages.actions,
    fullScreen: fullScreen.actions,
    tools: tools.actions,
    selection: markSelectionActions,
    restyle: markRestyle.actions,
    text: textActions,
    lines: tools.lineActions,
    properties: markProperties.actions,
    documentTools: {
      ...documentProperties.actions,
      ...reduce.actions,
      ...includeRecognised.actions,
      ...recognisedReview.actions,
      ...protect.actions,
      ...hidden.actions,
      ...replaceFile.actions,
      ...redact.actions,
      ...compare.actions,
      ...recognition.actions,
      ...redactPages.actions,
      ...redactFind.actions,
      ...bookmarks.actions,
      ...headings.actions,
      ...headerFooters.actions,
      ...watermarks.actions,
      ...backgrounds.actions,
      ...embeddedFiles.actions,
      ...fieldBuilding.actions,
      ...fieldPreview.actions,
      ...fieldClipboard.actions,
    },
    turns: markTurns,
    threads: threads.actions,
    filters: commentFilters.actions,
    fields: fields.actions,
    pages: pageActions,
    focusPageField,
    undo: marking ? undo : null,
    steps,
  });
  // reading-surface.md "Edit": Edit text, checked while no other tool is in hand, puts each down.
  const editing = mode === 'editing' && drawnLevel === 'edit';
  const actions = useMemo(
    () => ({ ...surfaceActions, ...editTextActions(surfaceActions, editing) }),
    [surfaceActions, editing],
  );

  // The colours the toolbar offers now: the selected shape's, the tool in hand's, or the selected marks' with Select in
  // hand; and the look controls Format opens or repeats (marks.md "Changing a mark").
  const lookColours = useMemo(
    () =>
      ready
        ? (objects.colours ?? (tools.inHand === 'select' ? markRestyle.colours : tools.colours))
        : null,
    [ready, objects.colours, tools.inHand, markRestyle.colours, tools.colours],
  );
  const looked = useMemo(
    () => (ready && marking ? lookControls(actions, lookColours ?? {}) : null),
    [ready, marking, actions, lookColours],
  );
  const titleActions = useMemo(
    () => (looked ? { ...actions, ...looked.actions } : actions),
    [actions, looked],
  );

  const { enabled: shortcutsOn } = useShortcutsEnabled();
  // The tools' own keys, heard anywhere on the surface but a text field (keyboard-shortcuts.md "Tools").
  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (certificatePlace && event.key === 'Escape') {
      event.preventDefault();
      certificateSigning.signing.letPlaceGo();
      return;
    }
    if (printing.onKey(event)) return;
    if (typesText(event.target)) return;
    // keyboard-shortcuts.md "Rules": Settings > Keyboard off, no key of one character is a shortcut.
    if (!shortcutsOn && isSingleKey(event)) return;
    if (readMode.onKey(event)) return;
    if (textBoxClipboard.onKey(event)) return;
    if (objects.onKey(event)) return;
    if (markClipboard.onKey(event)) return;
    if (reading.onKey(event, pageTool === 'select')) return;
    if (fields.onKey(event)) return;
    if (fieldClipboard.onKey(event)) return;
    if (fieldPreview.onKey(event)) return;
    if (!fieldPreview.previewing && fieldBuilding.onKey(event)) return;
    if (keyPlacing.onKey(event, caretSpot(textSelection.caret))) return;
    if (pageOrganising.crops.onKey(event)) return;
    if (editing) {
      const item = editingKeyItem(event);
      const action = item ? actions[item] : undefined;
      if (action && !action.disabled) {
        event.preventDefault();
        return action.run();
      }
    }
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
      {titleRow ? (
        <OfficeTitleRow
          name={documentName || UNTITLED_PDF}
          format="PDF"
          helpArticle="pdfDocument"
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
          opening={pdfOpening.opening}
          level={levelInMode(PDF_MODES, drawnLevel, mode)}
          actions={titleActions}
          shortcuts={PDF_SHORTCUTS}
          keyScope={root}
          chrome={chrome}
          tabId={scope.tabId}
          onFollow={goToPerson}
          peopleDoing={peopleDoing}
          saveStatus={shownSaveStatus}
          toolbar={pdfToolbar(mode)}
          choices={
            ready
              ? {
                  ...viewChrome.choices,
                  ...tools.choices,
                  ...fieldBuilding.choices,
                  ...looked?.choices,
                  ...textFormat.choices,
                }
              : null
          }
          colours={textFormat.colours ?? lookColours}
          fontSize={
            textFormat.fontSize ??
            (ready ? (tools.inHand === 'select' ? markRestyle.fontSize : tools.lookFontSize) : null)
          }
          fontFamily={
            textFormat.fontFamily ??
            (ready
              ? tools.inHand === 'select'
                ? markRestyle.fontFamily
                : tools.lookFontFamily
              : null)
          }
          mode={open.phase === 'ready' ? choice : null}
          contextMenu={ready ? reading.contextMenu : null}
          bare={readMode.on ? { leave: 'Leave read mode', onLeave: readMode.leave } : null}
          abusePlace={abusePlace}
          chip={chipWords ? <PdfSignatureChip words={chipWords} onOpen={revealSignatures} /> : null}
        />
      ) : null}
      {lockNotice}
      {ready ? (
        <PdfFileNotices
          permissions={ready.permissions}
          liftLimits={ready.liftLimits}
          repaired={ready.repaired}
          claims={ready.conformanceClaims}
          canChange={marking}
          noFields={noFields}
          xfa={pdfXfaNotice(ready.form, fields.listing.read.fields)}
          onTakeText={() => tools.pickTool('fill-text')}
          signed={version ? null : signedNotice(signed, mode)}
          onSignatures={revealSignatures}
          scans={
            canReview &&
            version === null &&
            scans.waiting.length > 0 &&
            !recognition.recognising.progress
          }
          onRecognise={recognition.recognising.open}
        />
      ) : null}
      <PdfRecognitionProgress recognising={recognition.recognising} />
      <PdfReplaceFile
        replacing={replaceFile.replacing}
        onPreviousVersions={() => versionHistory.actions[PREVIOUS_VERSIONS]?.run()}
      />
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
          <PdfVersionChangesContext.Provider value={changesShown}>
            <PdfScanReadingContext.Provider value={scanReading}>
              <PdfStampPicturesContext.Provider value={readStampPicture}>
                <PdfSignedFieldsContext.Provider value={signedFields}>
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
                          drawings={drawings}
                          marks={marks}
                          onGoTo={jump}
                          onFollow={links.follow}
                          onOpenPdf={(file) => openEmbeddedPdf(ownerId, home, file)}
                          embeddedFiles={embeddedFiles}
                          layerView={layerView}
                          fields={fieldsListing}
                          signatures={signatures}
                          verificationAdding={verificationAdding}
                          onViewVersion={version ? null : viewVersion}
                          onCompareVersion={version ? null : compare.comparing.compareSigned}
                          earlierSigned={earlierSigned}
                          places={namedPlaces.places}
                          placeEditing={namedPlaces.editing}
                          liveChanges={ready.binding.doc}
                          bookmarkChanging={bookmarks.changing}
                          pageActions={pageOrganising.thumbnails}
                          onWiden={
                            pageOrganising.organise.open
                              ? null
                              : (pageOrganising.organise.actions[ORGANISE_PAGES]?.run ?? null)
                          }
                        />
                      )
                    }
                    right={
                      readMode.on ? null : textSpacing.open ? (
                        <PdfTextSpacingPanel spacing={textSpacing} />
                      ) : panels.open.right === COMMENTS_PANEL.id ? (
                        <PdfCommentsPanel
                          panels={panels}
                          threads={threads}
                          filters={commentFilters}
                          reading={threadReading}
                          choosing={markSelection.choosing}
                          doc={ready.binding.doc}
                          pages={ready.pages}
                          commenter={speaker}
                          selfUserId={selfUserId}
                          summary={panelSummary}
                          onImport={marking ? panelImport : null}
                        />
                      ) : findListShown ? (
                        <PdfFindResults
                          find={find}
                          pages={ready.pages}
                          recognised={recognisedFound}
                          focusNonce={0}
                        />
                      ) : redactFind.finding.open ? (
                        <PdfRedactFindPanel finding={redactFind.finding} pages={ready.pages} />
                      ) : markProperties.open ? (
                        <PdfMarkPropertiesPanel
                          properties={markProperties}
                          threads={threads.threads}
                          ownerId={ownerId}
                        />
                      ) : objects.linkProperties.open ? (
                        <PdfLinkPropertiesPanel properties={objects.linkProperties} />
                      ) : fieldBuilding.properties.open ? (
                        <PdfFieldPropertiesPanel properties={fieldBuilding.properties} />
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
                        hand={hand}
                        areaTool={
                          tools.pointer === 'zoom' || tools.pointer === 'snapshot'
                            ? tools.pointer
                            : null
                        }
                        marksShown={marksShown.shown}
                        pages={ready.pages}
                        engine={ready.engine}
                        drawer={layerView.drawer ?? ready.drawer}
                        marks={changeable}
                        tool={pageTool}
                        onMark={tools.make}
                        areas={tools.areas}
                        ink={certificatePlace ? null : tools.ink}
                        shaping={certificatePlace?.shaping ?? tools.shaping}
                        stamping={certificatePlace?.stamping ?? tools.stamping ?? threads.placing}
                        erasing={certificatePlace ? null : tools.erasing}
                        typing={certificatePlace ? null : tools.typing}
                        selection={textSelection.selected}
                        caret={textSelection.caret}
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
                        editing={mode === 'editing'}
                        textEdits={textEdits}
                        objectEdits={objects.edits}
                        everyDrawn={everyDrawn}
                        linkEdits={objects.linkEdits}
                        linking={objects.linking}
                        building={pageBuilding}
                        cropping={pageOrganising.crops.cropping}
                      />
                      {pageOrganising.organise.open ? (
                        <PdfOrganiseView
                          tabId={tabId}
                          pages={ready.pages}
                          drawer={layerView.drawer ?? ready.drawer}
                          drawings={drawings}
                          marks={marks}
                          organise={pageOrganising.organise}
                          actions={pageActions}
                          pageActions={pageOrganising.thumbnails}
                        />
                      ) : null}
                      {/* View > Marks: hidden, the margin's cards go with them. */}
                      {marksShown.shown ? (
                        <PdfThreadMargin
                          threads={threads}
                          reading={threadReading}
                          commenter={speaker}
                          selfUserId={selfUserId}
                          pages={pagesElement}
                          view={viewer.viewStore}
                          onExit={focusPagesElement}
                        />
                      ) : null}
                      <PdfAreaBox box={zoomArea.box} tool="zoom" />
                      <PdfAreaBox box={snapshot.dragging} tool="snapshot" />
                      <PdfAreaBox
                        box={snapshot.copied}
                        tool="snapshot"
                        done={SNAPSHOT_COPIED_SAID}
                      />
                      <PdfSelectionBar
                        selected={textSelection.selected}
                        actions={actions}
                        pages={pagesElement}
                        view={viewer.viewStore}
                      />
                      {find.open ? (
                        <PdfFindBar
                          find={find}
                          replace={replaceSource ? replace : null}
                          scans={{
                            waiting: scans.waiting.length,
                            recognise: canReview ? recognition.recognising.open : null,
                          }}
                          onClosed={() => pagesElement?.focus()}
                        />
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
                </PdfSignedFieldsContext.Provider>
              </PdfStampPicturesContext.Provider>
            </PdfScanReadingContext.Provider>
          </PdfVersionChangesContext.Provider>
        </PdfLookContext.Provider>
      ) : null}
      <PdfOpenNotices
        open={open}
        onTryAgain={() => setAttempt((n) => n + 1)}
        onDownload={() => void downloads.download()}
      />
      <PdfLinkDialog asked={links.asked} onClose={links.close} />
      <PdfDownloadDialogs downloads={downloads} current={viewer.page} labels={labels} />
      <PdfIncludeRecognisedDialog including={includeRecognised.including} />
      <PdfRecognisedReviewDialog
        reviewing={recognisedReview.reviewing}
        engine={ready?.engine ?? null}
      />
      {objects.linkEditor}
      <PdfClearFieldsDialog clearing={fields.clearing} />
      <PdfPageMoveDialogs moves={pageOrganising.moves} />
      <PdfPageDeleteDialogs deletes={pageOrganising.deletes} />
      <PdfPageTurnDialogs turns={pageOrganising.turns} />
      <PdfFieldGridDialog grid={fieldBuilding.grid} />
      <PdfFieldsAcrossDialog across={fieldBuilding.across} />
      <PdfPageCropDialogs crops={pageOrganising.crops} />
      <PdfPageResizeDialogs resizes={pageOrganising.resizes} keepsVersions={home === 'room'} />
      <PdfReplacePagesDialogs replace={pageOrganising.replace} />
      <PdfPageLabelsDialogs labels={pageOrganising.labels} />
      <PdfPageExtractDialogs extracts={extracts} />
      <PdfPageSplitDialogs splits={splits} />
      <PdfCombineFilesDialogs combines={combines} />
      <PdfPageInsertDialogs
        inserts={pageOrganising.inserts}
        fromClipboard={pageOrganising.fromClipboard}
      />
      <PdfInsertFromPdfDialog fromPdf={pageOrganising.fromPdf} />
      <PdfPagesDropDialog drop={pdfOpening.drop} />
      <PdfPictureDialogs pictures={objects.pictures} />
      <PdfFieldDataDialog exporting={fields.exporting} />
      <CustomStampDialog {...tools.customStampDialog} />
      <ManageStampsDialog {...tools.manageStampsDialog} />
      <SignatureDialog {...tools.signatureDialog} />
      <ManageSignaturesDialog {...tools.manageSignaturesDialog} />
      <PdfPrintDialog
        {...printing.dialog}
        count={pages?.length ?? 0}
        current={viewer.page}
        labels={pages?.map(({ label }) => label)}
      />
      <CertificateSignatureDialog signing={certificateSigning.signing} />
      <TimeStampDialog stamping={timeStamping.stamping} />
      <PdfPropertiesDialog properties={documentProperties} pages={pages ?? NO_PAGES} />
      <PdfHeadingsDialog headings={headings} pages={pages ?? NO_PAGES} />
      <PdfHeaderFooterDialogs
        ownerId={ownerId}
        headerFooters={headerFooters}
        engine={ready?.engine ?? null}
        pages={pages ?? NO_PAGES}
        page={viewer.page}
        keepsVersions={home === 'room'}
      />
      <PdfWatermarkDialogs
        watermarks={watermarks}
        engine={ready?.engine ?? null}
        pages={pages ?? NO_PAGES}
        page={viewer.page}
      />
      <PdfBackgroundDialogs
        backgrounds={backgrounds}
        engine={ready?.engine ?? null}
        pages={pages ?? NO_PAGES}
        page={viewer.page}
      />
      <p aria-live="polite" aria-atomic="true" className="sr-only" data-pdf-bookmark-said="">
        {bookmarks.said}
      </p>
      <p aria-live="polite" aria-atomic="true" className="sr-only" data-pdf-caret-said="">
        {textSelection.said}
      </p>
      <p aria-live="polite" aria-atomic="true" className="sr-only" data-pdf-snapshot-said="">
        {snapshot.copied ? SNAPSHOT_COPIED_SAID : ''}
      </p>
      <PdfFlattenDialog
        flattening={flatten.flattening}
        count={pages?.length ?? 0}
        current={viewer.page}
        warning={home === 'room' ? FLATTEN_WARNING : FLATTEN_WARNING_HERE}
      />
      <PdfRedactPagesDialog
        redacting={redactPages.redactingPages}
        count={pages?.length ?? 0}
        current={viewer.page}
        labels={labels}
      />
      <PdfRecogniseDialog
        recognising={recognition.recognising}
        count={pages?.length ?? 0}
        current={viewer.page}
        labels={labels}
      />
      <PdfReduceDialog reducing={reduce.reducing} readSize={documentProperties.readSize} />
      {ready ? (
        <PdfProtectDialogs protecting={protect.protecting} liftLimits={ready.liftLimits} />
      ) : null}
      <PdfHiddenInformationDialog removing={hidden.removing} />
      <PdfRedactionsApplyDialog applying={redact.applying} />
      <PdfCompareDialog comparing={compare.comparing} />
      <PdfCompareView comparing={compare.comparing} />
      {versionHistory.mode}
      <PdfSignedVersionView shown={signedVersion.shown} onBack={signedVersion.close}>
        {(shown) => (
          <PdfDocumentSurface
            // Under a name of its own: nothing of the tab's live session (presence, drafts, its kept view) reaches it.
            scope={{ ...scope, tabId: `${tabId}:signed-version` }}
            documentName={documentName}
            level="view"
            canReview={false}
            author={author}
            authorKey={null}
            chrome={null}
            present={false}
            sequence={NO_ROOM}
            offer={NO_ANSWER}
            home={home}
            version={shown}
          />
        )}
      </PdfSignedVersionView>
    </div>
  );
}
