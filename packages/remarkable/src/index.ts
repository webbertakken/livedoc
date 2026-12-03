// reMarkable notebooks (docs/specs/020-import-export/remarkable-import.md): a `.rmdoc` read into pages, each page a
// board scene the one landing (@livedoc/board-scene) turns into a tab. DOM-free: the editor and the CLI run it alike.
export {
  readNotebook,
  type ReadNotebookOptions,
  type RmNotebook,
  type RmNotebookRead,
} from './notebook';
export { notebookScenes, BLANK_PAGE_ID, type RmPageScene } from './notebook-scenes';
export {
  landNotebook,
  notebookReport,
  type RmLandedPage,
  type RmNotebookReport,
  type RmPageError,
  type RmPageTab,
} from './land-notebook';
export { pageScene, RM_NOTE } from './mapping';
export { readPage, type RmPage, type RmPageRead } from './page';
export { notebookDocumentName, UNTITLED_NOTEBOOK_NAME } from './name';
export {
  editedSinceImportCopy,
  RM_REJECTION_COPY,
  type RmFileRejection,
  type RmPageRejection,
  type RmRejection,
} from './rejections';
export {
  boardKeyText,
  LIVEDOC_BOARD_KEY,
  readBoardKey,
  SENT_PAGE_PIXELS,
  SENT_PAGE_POINTS,
  SENT_PAGE_UNITS,
  sentBoardRect,
  type BoardKey,
  type CanvasRect,
} from './board-key';
export { landBoardNotes, notesLayerName, RM_NOTES_LAYER, type RmBoardNotes } from './board-notes';
export { type RmFrame } from './mapping';
