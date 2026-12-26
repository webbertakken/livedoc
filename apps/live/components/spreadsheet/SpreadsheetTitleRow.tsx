'use client';

// The spreadsheet's title row (docs/specs/029-sheets/surface.md "Layout", "Menu bar"; files-and-print.md): the office
// shell's, filled with the spreadsheet's menus. File's items are bound here (Open, Download, Convert); Undo and Redo
// to the person's timeline; the grid's items come up from the open sheet through the bindings channel.
import type { WorkbookForm } from '@livedoc/sheets';
import { useManageForm } from './forms/useManageForm';
import { useMemo, useState, type RefObject } from 'react';
import type { AccessLevel } from '@livedoc/api-schema';
import { WorkbookRecord, type WorkbookFormat, type WorkbookSettings } from '@livedoc/sheets';
import { convertedFormat } from '@livedoc/sheets/files';
import type { ItemUndoStep } from '@/hooks/editor/item-undo-journal';
import { useEditorLines } from '@/components/chrome/lines/editor-lines-context';
import { OfficeTitleRow } from '@/components/office/OfficeTitleRow';
import { useOfficeAbusePlace } from '@/components/office/useOfficeAbusePlace';
import type { OfficeSaveStatusSource } from '@/components/office/office-save-status';
import type { OfficeZoom } from '@/components/office/OfficeZoomField';
import type { ShowFormulas } from '@/components/sheets/show-formulas';
import type { ShowProtected } from '@/components/sheets/show-protected';
import type { OfficeActions } from '@/lib/office/office-catalogue';
import type { WorkbookScope } from '@/lib/api/workbook';
import { apiDownloadWorkbook, type DownloadFormat } from '@/lib/api/workbook';
import { debugLog } from '@/lib/debug-log';
import { downloadBlob } from '@/lib/download-blob';
import {
  spreadsheetNameFor,
  openingNotice,
  openSpreadsheetFile,
  SPREADSHEET_FILE_ACCEPT,
  SPREADSHEET_FILE_TELEMETRY,
} from '@/lib/spreadsheet/open-spreadsheet-file';
import { UNTITLED_SPREADSHEET } from '@/lib/spreadsheet/spreadsheet-name';
import {
  isPdfFile,
  openPdfAsDocument,
  PDF_OPEN_ACCEPT,
} from '@/lib/pdf-document/open-pdf-as-document';
import {
  CONVERT_ITEM_ID,
  DOWNLOAD_ITEMS,
  SETTINGS_ITEM_ID,
  SHEET_DOWNLOAD_ITEMS,
  spreadsheetMenus,
} from '@/lib/spreadsheet/spreadsheet-menus';
import {
  historyBindings,
  type SpreadsheetHistory,
} from '@/lib/spreadsheet/spreadsheet-menu-bindings';
import { spreadsheetChoices } from '@/lib/spreadsheet/spreadsheet-choices';
import { bordersChoice } from './borders-choice';
import { SPREADSHEET_SHORTCUTS } from '@/lib/spreadsheet/spreadsheet-shortcuts';
import { SPREADSHEET_COMMENTS_PANEL } from '@/lib/spreadsheet/spreadsheet-panels';
import { SPREADSHEET_TOOLBAR } from '@/lib/spreadsheet/spreadsheet-toolbar';
import { zoomBindings } from '@/lib/spreadsheet/spreadsheet-zoom';
import { saveLocationOfNewFrom } from '@/lib/new-document/new-document-location';
import { track } from '@/lib/telemetry';
import { ConversionDialog } from './ConversionDialog';
import { SpreadsheetSettings } from './SpreadsheetSettings';
import { useChannelBindings, type OfficeBindingsChannel } from './office-bindings-channel';
import { useWorkbookConversion } from './useWorkbookConversion';
import { useSpreadsheetVersionHistory } from './version-history/useSpreadsheetVersionHistory';
import { useSpreadsheetNotifications } from './notifications/useSpreadsheetNotifications';
import { useSpreadsheetActivity } from './activity/useSpreadsheetActivity';
import { useCreateNewForm } from './forms/useCreateNewForm';
import type { SheetBarChanges } from './sheet-bar-actions';
import { useCapabilities } from '@/hooks/persistence/useCapabilities';
import { useSpreadsheetAccessibility } from './accessibility/useSpreadsheetAccessibility';
import { useSheetSuggestionControls } from '@/lib/spreadsheet/sheet-suggestion-controls';
import { suggestionControlActions } from '@/lib/spreadsheet/suggestion-control-actions';
import type { SpreadsheetPublishSource } from '@/lib/spreadsheet/publish-to-web';
import { usePublishToWeb } from './usePublishToWeb';
import { toggleFormulaBar, useFormulaBarShown } from '@/components/sheets/formula-bar-pref';
import { useSpreadsheetCompact } from './useSpreadsheetCompact';
import { useSpreadsheetDetails } from './useSpreadsheetDetails';
import { SPREADSHEET_NEW_ACTIONS } from '@/lib/spreadsheet/spreadsheet-new-actions';
import { spreadsheetSaveAction } from '@/lib/spreadsheet/spreadsheet-save-action';
import { useToast } from '@/hooks/ui/useToast';
import { SPREADSHEET_HELP_ACTIONS } from '@/lib/spreadsheet/spreadsheet-help-actions';

const FORMAT_PILL = { ods: '.ODS', fods: '.FODS', xlsx: '.XLSX' } as const;
const FORMAT_TITLE = {
  ods: 'OpenDocument format',
  fods: 'OpenDocument format, flat',
  xlsx: 'Excel format',
} as const;
/** The session's level from the sheet's two permissions: a Participant writes cells, an Editor shapes the sheet. */
export function spreadsheetLevel(canWrite: boolean, canShape: boolean): AccessLevel {
  if (!canWrite) return 'view';
  return canShape ? 'edit' : 'participate';
}

export function SpreadsheetTitleRow({
  scope,
  tabId,
  format,
  settings,
  documentName,
  level,
  history,
  channel,
  zoom,
  formulas,
  protectedRanges,
  onFullScreen,
  keyScope,
  onWorkbook,
  pushUndo,
  local,
  sheetBar = null,
  sheetNames = () => [],
  tabName = () => '',
  publish = null,
  manageForm = null,
  signedIn = false,
  saveStatus = null,
}: {
  scope: WorkbookScope;
  tabId: string;
  format: WorkbookFormat;
  // The workbook's settings: File › Settings opens on them, and the Number menu's examples are drawn in its locale.
  settings: WorkbookSettings;
  documentName: string;
  level: AccessLevel;
  // The person's one timeline; null before the editor has one.
  history: SpreadsheetHistory | null;
  channel: OfficeBindingsChannel;
  // The person's zoom on the grid (surface.md "Grid"): the toolbar's field and View › Zoom.
  zoom: OfficeZoom;
  // View › Show › Formulas (grid-and-editing.md "Formulas").
  formulas: ShowFormulas;
  // View › Show › Protected Ranges (data-tools.md "Protected ranges").
  protectedRanges: ShowProtected;
  // View › Full Screen (surface.md "Layout").
  onFullScreen: () => void;
  keyScope: RefObject<HTMLElement | null>;
  onWorkbook: ((workbook: WorkbookRecord) => void) | undefined;
  pushUndo: (step: ItemUndoStep) => void;
  // A spreadsheet in This Browser, which keeps no version history (review.md D558).
  local: boolean;
  // A signed-in account: Tools › Notification Settings are an account's (settings.md "Notification rules").
  signedIn?: boolean;
  // The save status, for whoever may edit (sheet-store.md "Leaving the page"); none for a Viewer.
  saveStatus?: OfficeSaveStatusSource | null;
  // The sheet bar's changes, an Editor's: Tools › Create a New Form's sheet (settings.md "Create a New Form").
  sheetBar?: Pick<SheetBarChanges, 'add' | 'withdraw'> | null;
  // The sheets' names now, for that sheet's number.
  sheetNames?: () => readonly string[];
  // The open sheet's name now, for Help > Report abuse (docs/specs/016-platform/abuse-reports.md "Where").
  tabName?: () => string;
  // File › Share › Publish to Web (files-and-print.md, D704): the links, for whoever may share, and the shown sheets.
  publish?: {
    source: SpreadsheetPublishSource;
    sheets: readonly { id: string; name: string }[];
  } | null;
  // Tools › Manage Form (settings.md "Manage Form", D821): the open sheet's form, and Unlink Form for an Editor.
  manageForm?: { form: WorkbookForm | null; unlink: (() => void) | null } | null;
}) {
  // The document's own parts in the shell's title row (office-shell.md "Title row").
  const chrome = useEditorLines()?.office ?? null;
  const [problem, setProblem] = useState<string | null>(null);
  const [opening, setOpening] = useState<string | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const { locale } = settings;
  // Help > Report abuse: a hosted workbook's sheet; none in This Browser.
  const abusePlace = useOfficeAbusePlace(local ? null : { ...scope, tabId }, tabName);
  const grid = useChannelBindings(channel);
  // Tools › Accessibility (settings.md "Accessibility settings"): the dialog, the key and the Accessibility menu.
  const accessibility = useSpreadsheetAccessibility({
    ownerId: scope.ownerId,
    onClosed: () => keyScope.current?.focus(),
  });
  const catalogue = useMemo(
    () =>
      spreadsheetMenus(
        format,
        locale,
        grid.recentCodes,
        grid.filterViews ?? null,
        accessibility.on,
      ),
    [format, locale, grid.recentCodes, grid.filterViews, accessibility.on],
  );
  const fontSize = useMemo(
    () => (grid.fontSize === null ? null : { read: () => grid.fontSize, set: grid.setFontSize }),
    [grid],
  );
  const fontFamily = useMemo(
    () =>
      grid.fontFamily === null
        ? null
        : { read: () => grid.fontFamily, set: grid.setFontFamily, telemetryKind: 'Spreadsheet' },
    [grid],
  );
  const download = async (asked: DownloadFormat) => {
    setProblem(null);
    try {
      const { blob, fileName } = await apiDownloadWorkbook(scope, asked, tabId);
      downloadBlob(blob, fileName);
      track('Spreadsheet', 'Exported', SPREADSHEET_FILE_TELEMETRY[asked]);
    } catch (error) {
      setProblem('The file could not be downloaded. Try again.');
      debugLog('[workbook] download failed', { format: asked, error: String(error) });
    }
  };
  const conversion = useWorkbookConversion({
    scope,
    format,
    onWorkbook,
    pushUndo,
    download,
    setProblem,
  });
  // File › Version History (review.md "Version history"): an Editor's, the mode drawn over the whole window.
  const versions = useSpreadsheetVersionHistory({
    scope,
    tabId,
    local,
    onClosed: () => keyScope.current?.focus(),
    pushUndo,
  });
  // Tools › Notification Settings (settings.md "Notification rules", D563, D569): where email is configured.
  const { emailEnabled } = useCapabilities();
  const notifications = useSpreadsheetNotifications({
    place: { ...scope, tabId },
    rulesOffered: emailEnabled && signedIn && !local && level === 'edit',
    commentsOffered: emailEnabled && signedIn,
    onClosed: () => keyScope.current?.focus(),
  });
  // Tools › Create a New Form and Activity Dashboard (settings.md "Create a New Form", "Activity Dashboard"): an
  // Editor's, as version history is.
  const newForm = useCreateNewForm({
    scope,
    local,
    bar: level === 'edit' ? sheetBar : null,
    sheetNames,
    copyFolderId: chrome?.copyFolderId ?? null,
    onWorkbook,
  });
  const managed = useManageForm({
    scope,
    form: manageForm?.form ?? null,
    unlink: manageForm?.unlink ?? null,
  });
  const activity = useSpreadsheetActivity({
    scope,
    local,
    onClosed: () => keyScope.current?.focus(),
  });
  // Tools › Suggestion Controls (settings.md "Suggestion controls"): the person's own switches.
  const suggestionControls = useSheetSuggestionControls();
  // View › Show › Formula Bar (surface.md "Formula bar", D801).
  const formulaBar = useFormulaBarShown();
  const toast = useToast();
  // Hide the Menus (surface.md "Layout", D808): the person's own.
  const compact = useSpreadsheetCompact();
  const publishing = usePublishToWeb(publish?.source ?? null, publish?.sheets ?? []);
  // File › Details (files-and-print.md "Copies, sharing and publishing"): anyone's, where the page hands its facts.
  const details = useSpreadsheetDetails({
    facts: chrome?.facts ?? null,
    format,
    sheets: () => sheetNames?.().length ?? 1,
    onDone: () => keyScope.current?.focus(),
  });
  const actions: OfficeActions = {
    // File › New (templates.md "Where they show"): anyone's, each in a new browser tab.
    ...SPREADSHEET_NEW_ACTIONS,
    // Ctrl+S: every change is already saved (D812).
    ...spreadsheetSaveAction(toast.info),
    // Help › Function List: the help centre's function reference.
    ...SPREADSHEET_HELP_ACTIONS,
    ...grid.actions,
    ...suggestionControlActions(suggestionControls, scope.ownerId),
    ...notifications.actions,
    ...accessibility.actions,
    ...publishing.actions,
    ...details.actions,
    ...managed,
    ...historyBindings(history, level !== 'view'),
    ...zoomBindings(zoom),
    'show-formula-bar': { run: toggleFormulaBar, checked: formulaBar },
    ...compact.actions,
    'show-formulas': { run: formulas.toggle, checked: formulas.shown },
    'show-protected-ranges': { run: protectedRanges.toggle, checked: protectedRanges.shown },
    'full-screen': { run: onFullScreen },
    ...Object.fromEntries(
      DOWNLOAD_ITEMS.map((item) => [
        item.id,
        {
          // The other standard is a converted copy, its losses listed first (files-and-print.md "Download").
          run: () =>
            WorkbookRecord.sameStandard(item.format, format)
              ? void download(item.format)
              : conversion.open('download', item.format),
        },
      ]),
    ),
    // The open sheet as CSV or TSV: no conversion, its values as shown (files-and-print.md "Download").
    ...Object.fromEntries(
      SHEET_DOWNLOAD_ITEMS.map((item) => [item.id, { run: () => void download(item.format) }]),
    ),
    // Convert is an Editor's (files-and-print.md "Who may do what"): bound only for one, so no one else sees it.
    ...(level === 'edit'
      ? {
          [CONVERT_ITEM_ID]: { run: () => conversion.open('convert', convertedFormat(format)) },
          [SETTINGS_ITEM_ID]: { run: () => setSettingsOpen(true) },
          ...versions.actions,
          ...newForm,
          ...activity.actions,
        }
      : {}),
  }; // The menus' choices, and the Borders panel for an Editor (formatting.md "Borders").
  const choices = {
    ...spreadsheetChoices(catalogue, actions),
    ...(grid.borders ? { borders: bordersChoice(grid.borders) } : {}),
  };

  const open = async (file: File) => {
    setProblem(null);
    // A PDF opens as a PDF document beside this one (035-pdf-documents/files-print-and-sync.md "Opening").
    if (isPdfFile(file)) {
      const from = { ownerId: scope.ownerId, documentId: scope.documentId, thisBrowser: local };
      const problem = await openPdfAsDocument(file, from, 'open');
      if (problem) setProblem(problem);
      return;
    }
    const name = spreadsheetNameFor(file.name);
    setOpening(openingNotice(name, 0));
    const where = await saveLocationOfNewFrom(scope.ownerId, scope.documentId);
    const opened = await openSpreadsheetFile(scope.ownerId, file, where, (share) =>
      setOpening(openingNotice(name, share)),
    );
    setOpening(null);
    if (!opened.ok) return setProblem(opened.message);
    track('Spreadsheet', 'Created', 'Import');
    track('Spreadsheet', 'Imported', SPREADSHEET_FILE_TELEMETRY[opened.imported]);
    window.location.assign(`/document/${opened.documentId}`);
  };
  return (
    <>
      <OfficeTitleRow
        name={documentName || UNTITLED_SPREADSHEET}
        format={FORMAT_PILL[format]}
        formatTitle={FORMAT_TITLE[format]}
        problem={problem}
        notice={opening}
        catalogue={catalogue}
        level={level}
        actions={actions}
        shortcuts={SPREADSHEET_SHORTCUTS}
        keyScope={keyScope}
        opening={{
          accept: `${SPREADSHEET_FILE_ACCEPT},${PDF_OPEN_ACCEPT}`,
          onFile: (file) => void open(file),
        }}
        telemetryKind="Spreadsheet"
        // Help › Help opens the spreadsheet's landing (contextual-help-links.md "Spreadsheets").
        helpArticle="spreadsheet"
        compact={compact.compact}
        chrome={chrome}
        // The title row's comment history opens the Comments panel (review.md "In the grid").
        commentHistoryItem={SPREADSHEET_COMMENTS_PANEL.item}
        // Start Spreadsheets Tour (spreadsheet-tour.md, D516).
        tourOffer
        tabId={tabId}
        toolbar={SPREADSHEET_TOOLBAR}
        fontSize={fontSize}
        fontFamily={fontFamily}
        colours={grid.colours}
        zoom={zoom}
        choices={choices}
        refresh={channel.subscribe}
        saveStatus={saveStatus}
        abusePlace={abusePlace}
      />
      {versions.mode}
      {notifications.dialog}
      {activity.dialog}
      {accessibility.dialog}
      {publishing.dialog}
      {details.dialog}
      {accessibility.region}
      <ConversionDialog
        state={conversion.state}
        onConfirm={conversion.confirm}
        onRetry={conversion.retry}
        onCancel={conversion.cancel}
      />
      {settingsOpen ? (
        <SpreadsheetSettings
          scope={scope}
          settings={settings}
          onWorkbook={onWorkbook}
          pushUndo={pushUndo}
          onClose={() => setSettingsOpen(false)}
        />
      ) : null}
    </>
  );
}
