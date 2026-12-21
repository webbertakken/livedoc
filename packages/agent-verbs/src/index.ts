// @livedoc/agent-verbs: the verbs the CLI and the MCP are front doors to
// (docs/specs/015-api/cli.md "One catalogue for the CLI and the MCP").
export {
  fetchTeamLibraries,
  listAllDocuments,
  matchDocuments,
  readLibraries,
  type FoundDocument,
  type Libraries,
} from './find-documents';
export {
  defineVerb,
  VerbRefusal,
  type CliProjection,
  type Verb,
  type VerbBehaviour,
  type VerbContext,
} from './define';
export { REF_MIN_PREFIX, shortestUniquePrefixes } from './refs';
export {
  folderChoices,
  folderLines,
  matchFolders,
  resolveFolderRef,
  ROOT_FOLDER,
  type FolderChoice,
} from './folders';
export {
  notebookImportAnswer,
  notebookSendAnswer,
  type NotebookImportAnswer,
  type NotebookSendAnswer,
} from './verbs/notebook';
export {
  AddressError,
  parseDocumentUrl,
  resolveDocument,
  resolveTab,
  type AddressCandidate,
  type AddressFailure,
  type ResolvedDocument,
  type TabSummary,
} from './addressing';
export {
  COMMAND_ALIASES,
  countedVerbs,
  RESOURCE_ALIASES,
  RESOURCES,
  TOP_LEVEL,
  VERBS,
  verbById,
  verbsOf,
} from './catalogue';
export { argvToOperationLine } from './argv-line';
export { baseFromCopy, readPlainTab, recordCopy, type ReadCopies, type ReadCopy } from './copies';
export { classifySource } from './source-kind';
export { HELD_RETRY_INTERVAL_MS, submitChangeset, type WriteFlags } from './write';
export { GUIDE_TOPIC_NAMES, GUIDE_TOPICS, isGuideTopic } from './guides';
export { renderSkill, SKILL_DESCRIPTION, SKILL_DIRECTORIES, SKILL_NAME } from './skill';
export {
  documentOf,
  itemsPath,
  LIST_DEFAULT_LIMIT,
  LIST_MAX_LIMIT,
  tabOf,
  tabPath,
  WAIT_DEFAULT_TIMEOUT_S,
  WAIT_MAX_TIMEOUT_S,
} from './verbs/shared';
export { graphLint, graphOfSource } from './verbs/graph';
export { tabListOf } from './verbs/tab';
export { isDrawableTabKind } from './drawable-tab';
export { EXPORT_FORMATS } from './verbs/local';
export { documentListText, documentRows, type ListedDocument } from './verbs/document';
export { MIRROR_LEVELS, STATUS_ORDER, SYNC_WATCH_TYPE, type StatusRow } from './verbs/link';
export { workbenchNameOf, workbenchOriginOf } from './verbs/workbench';
export {
  addBoard,
  apiRefusalOf,
  changeBoard,
  resolveBoard,
  resolveDashboardInput,
  type DashboardInput,
  type DashboardTabRef,
  applyItemChanges,
  bringBoardCardTypes,
  changeCardTypes,
  FIELD_HINT,
  NO_BOARD_HINT,
  planListing,
  planPath,
  resolveListingFilter,
  readPlanState,
  type ItemChange,
  type PlanState,
} from './plan';
export {
  addSheet,
  NOT_SPREADSHEET_ADD,
  buildSheetChange,
  changeSheet,
  chartsReadLive,
  formatPatchOf,
  listSheets,
  createSpreadsheet,
  convertSpreadsheet,
  fileTooLarge,
  importSpreadsheet,
  replaceSpreadsheet,
  mergeSpreadsheet,
  spreadsheetRowsOf,
  SYNC_MERGE_ATTEMPTS,
  SPREADSHEET_FILE_BYTES_MAX,
  readSheet,
  readSheets,
  resolveSheet,
  SHEET_READ_CHARS_MAX,
  SHEET_REFUSAL_WORDS,
  sheetsPath,
  type ReadCell,
  type SheetChange,
  type SheetFormatInput,
  type SheetRead,
  type SheetRefusal,
  type ReplacedSpreadsheet,
  type MergedSpreadsheet,
  type MergeSpreadsheetInput,
} from './sheets';
export * from './forms';
export * from './storm';
export * from './images';
export {
  createTextDocument,
  openTextDocument,
  textDocumentFileTooLarge,
  textDocumentRefusalWords,
  TEXT_DOCUMENT_FILE_BYTES_MAX,
  type OpenedTextDocument,
} from './text-documents/open-text-document';
export { textDocumentTabOf, TEXT_DOCUMENT_DOWNLOAD_FORMATS } from './verbs/text-document';
export {
  editTextDocument,
  readTextDocumentView,
  textDocumentTabIn,
  type TextDocumentEdited,
  type TextDocumentTabRef,
} from './text-documents/text-document-calls';
export { pdfTabOf } from './verbs/pdf';
export {
  editPdf,
  PDF_VIEWS,
  PDF_VIEW_REFUSAL_WORDS,
  pdfFileName,
  pdfTabIn,
  pdfTabPath,
  readPdfPreview,
  readPdfView,
  type PdfEdited,
  type PdfEditInput,
  type PdfPreviewRead,
  type PdfTabRef,
  type PdfView,
  type PdfViewRead,
} from './pdf-documents/pdf-document-calls';
export {
  importPdf,
  pdfBytesOfBase64,
  PDF_IMPORT_REFUSAL_WORDS,
  type ImportedPdf,
  type ImportPdfInput,
} from './pdf-documents/import-pdf';
export { sendBlob } from './files/send-blob';
