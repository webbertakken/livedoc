// The page's side of the engine (docs/specs/035-pdf-documents/security.md "The boundary"): the engine's one interface
// over a worker thread. Nothing here parses a PDF; what comes back is typed, bounded values. The page holds the
// engine to a time and to a size: a worker that answers nothing for too long, or whose reader holds too much, is
// ended here, since a call cannot be stopped inside WebAssembly. A worker that stops (a trap, a crash, a call that
// threw, a limit passed) answers every call from then on as the engine's own refusals, never a rejection, and says
// so once (opening.md "Refusals": `pdf_stopped`).
import {
  PDF_ENGINE_TIMEOUT_MS,
  PDF_WORKER_MAX_BYTES,
  PDF_WORKER_PHONE_MAX_BYTES,
} from '@livedoc/pdf-documents';
import type {
  FileFieldProperties,
  FileFieldPlaceId,
  CalculatedField,
  ArtifactsFound,
  CommentsExported,
  Flattened,
  ScaledPages,
  Reduced,
  PdfComparison,
  ComparedObjects,
  PdfFileFacts,
  PdfsCombined,
  CommentsImported,
  BakeResult,
  EmbeddedFileRead,
  EmbeddedFiles,
  FileMark,
  FileThread,
  FileSignature,
  LaterChanges,
  SignatureCheck,
  HeadingsRead,
  HeaderFootersRead,
  WatermarksRead,
  BackgroundsRead,
  PdfFontsRead,
  PdfSecurityRead,
  PdfSizeRead,
  PdfXmpRead,
  InitialView,
  Outline,
  PlacesRead,
  PageBitmap,
  PageInfo,
  PageLabelPlace,
  PdfPropertiesRead,
  PagesPointedAt,
  PageBoxesRead,
  PageScan,
  Box,
  PageField,
  PageLink,
  PageMatrix,
  PageTags,
  PageObjects,
  PagePictures,
  PagePictureBytes,
  PageRules,
  PageTextBoxes,
  TextBoxLaidOut,
  TextLook,
  CopiedTextBox,
  AddedShapeEntry,
  PageText,
  PdfEngine,
  PdfLayer,
  PdfOpened,
  TextSelection,
  PdfProtectionRead,
  ProtectWritten,
  HiddenFound,
  HiddenRemoved,
  HiddenRemovalRefusal,
  RedactionsApplied,
} from '@livedoc/pdf-documents';
import { debugLog } from '@/lib/debug-log';
import { PdfDevice } from './pdf-device';
import type { PdfEngineMessage, PdfEngineMethod, PdfEngineRequest } from './pdf-engine-protocol';

/** The part of a Worker the client uses. */
export type PdfEngineWorker = {
  postMessage: (message: PdfEngineRequest, transfer: Transferable[]) => void;
  onmessage: ((event: { data: PdfEngineMessage }) => void) | null;
  onerror: ((event: unknown) => void) | null;
  terminate: () => void;
};

export type PdfEngineClient = PdfEngine & {
  /** Ends the worker; every call after answers as stopped. */
  terminate: () => void;
  /** Whether the worker stopped on its own, or was ended for a limit it passed. */
  readonly stopped: boolean;
};

/** Why a worker was ended (opening.md "Telemetry and observability"). */
export type PdfEngineStop = 'trap' | 'timeout' | 'memory';

/** What the page holds its engine to (opening.md "Limits"). */
export type PdfEngineLimits = { readonly timeoutMs: number; readonly maxBytes: number };

const BROWSER_LIMITS: PdfEngineLimits = {
  timeoutMs: PDF_ENGINE_TIMEOUT_MS,
  maxBytes: PDF_WORKER_MAX_BYTES,
};

/**
 * The most memory the engine's reader may hold on this device: a phone's ceiling where the device says it has little
 * memory, or says nothing and is touched, not pointed at (opening.md "Limits").
 */
export function pdfWorkerCeiling(device: PdfDevice): number {
  return PdfDevice.isPhone(device) ? PDF_WORKER_PHONE_MAX_BYTES : PDF_WORKER_MAX_BYTES;
}

// What each call answers once the worker has stopped.
const STOPPED = {
  open: { ok: false, refusal: 'pdf_stopped' } satisfies PdfOpened,
  unlock: { ok: false, refusal: 'pdf_stopped' } satisfies PdfOpened,
  arrangePages: null,
  pageScans: [] as readonly (PageScan | null)[],
  pageBoxes: [] as readonly (PageBoxesRead | null)[],
  whiteMargins: [] as readonly (Box | null)[],
  pointingAt: { bookmarks: 0, links: [] } satisfies PagesPointedAt,
  drawPage: null,
  drawTile: null,
  drawShrunkPage: null,
  pageMatrix: null,
  outline: { items: [], cut: false } satisfies Outline,
  headings: { source: 'none', headings: [], cut: false } satisfies HeadingsRead,
  places: { places: [], cut: false, skipped: 0 } satisfies PlacesRead,
  links: [] as readonly PageLink[],
  pageText: null,
  pageTags: null,
  pagePictures: null,
  pageRules: null,
  pageTextBoxes: null,
  showTextEdits: [] as readonly (TextBoxLaidOut | null)[],
  showHeaderFooters: undefined,
  showWatermarks: undefined,
  showBackgrounds: undefined,
  backgrounds: null,
  watermarks: null,
  headerFooters: null,
  artifactsFound: null,
  pageObjects: null,
  showObjectEdits: undefined,
  objectPicture: null,
  objectShape: null,
  layTextBox: null,
  copyTextBox: null,
  textLookAt: null,
  selectText: null,
  fileMarks: [] as readonly FileMark[],
  fileThreads: [] as readonly FileThread[],
  fields: [] as readonly PageField[],
  signatures: [] as readonly FileSignature[],
  checkSignature: 'unchecked' satisfies SignatureCheck,
  signatureCertificate: null,
  laterChanges: null,
  embeddedFiles: { files: [], cut: false } satisfies EmbeddedFiles,
  embeddedFile: { ok: false, refusal: 'unreadable' } satisfies EmbeddedFileRead,
  layers: [] as readonly PdfLayer[],
  layerView: false,
  hideMarks: undefined,
  showFieldValues: 0,
  canAppend: false,
  conformanceClaims: [] as readonly string[],
  calculationOrder: [] as readonly CalculatedField[],
  fileFieldProperties: new Map() as ReadonlyMap<FileFieldPlaceId, FileFieldProperties>,
  repaired: false,
  pageLabels: null,
  documentProperties: null,
  documentSecurity: null,
  documentFonts: null,
  documentSize: null,
  documentXmp: null,
  documentInitialView: null,
  bake: { ok: false, refusal: 'unreadable' } satisfies BakeResult,
  cutPages: null,
  keepPages: null,
  withoutComments: null,
  fileFacts: { kind: 'unreadable' } satisfies PdfFileFacts,
  plainFile: null,
  combinePdfs: { ok: false, file: null } satisfies PdfsCombined,
  flatten: null,
  scalePages: null,
  mergeLayers: null,
  reduceSize: null,
  protection: null,
  protect: { ok: false, why: 'unreadable' } satisfies ProtectWritten,
  findHidden: null,
  removeHidden: null,
  applyRedactions: { ok: false, why: 'unreadable' } satisfies RedactionsApplied,
  compareTexts: null,
  compareWholeTexts: null,
  comparedObjects: null,
  appendPdf: null,
  exportComments: null,
  importComments: { ok: false, refusal: 'format' } satisfies CommentsImported,
  givePixels: undefined,
  heldBytes: 0,
  close: undefined,
} as const;

export function pdfEngineClient(
  worker: PdfEngineWorker,
  onStopped: (reason: PdfEngineStop) => void = () => {},
  limits: PdfEngineLimits = BROWSER_LIMITS,
): PdfEngineClient {
  let nextId = 1;
  let stopped = false;
  // Until the engine has started the wait is the network's (its binary is fetched), and no time is counted.
  let ready = false;
  let silence: ReturnType<typeof setTimeout> | null = null;
  const pending = new Map<number, { method: PdfEngineMethod; settle: (value: unknown) => void }>();

  const unwatch = () => {
    if (silence !== null) clearTimeout(silence);
    silence = null;
  };

  /** Ends the worker. `reason`: why it stopped on its own or passed a limit; null where the surface closed it. */
  const stop = (reason: PdfEngineStop | null, detail = '') => {
    if (stopped) return;
    stopped = true;
    unwatch();
    for (const { method, settle } of pending.values()) settle(STOPPED[method]);
    pending.clear();
    worker.terminate();
    if (reason === null) return;
    debugLog(`[pdf] worker-restarted reason=${reason} detail=${detail}`);
    onStopped(reason);
  };

  /** Counts the worker's silence from now, for as long as a call waits on a started engine. */
  const watch = () => {
    unwatch();
    if (ready && pending.size > 0)
      silence = setTimeout(() => stop('timeout', 'Silence'), limits.timeoutMs);
  };

  worker.onmessage = ({ data }) => {
    if (stopped) return;
    // The engine's own lines, made of its own words: written here, where the page's logger is.
    if ('log' in data) {
      debugLog(data.log);
      // A worker that says something is not silent: long work says it goes on as each page is done.
      return watch();
    }
    if ('ready' in data) {
      ready = true;
      return watch();
    }
    const call = pending.get(data.id);
    if (!call) return;
    if (!data.ok) return stop('trap', data.error);
    if (data.held > limits.maxBytes) return stop('memory', `held=${data.held}`);
    pending.delete(data.id);
    call.settle(data.value);
    watch();
  };
  // A worker's own error event carries the thrown error's words, which may quote the file: none of it is kept.
  worker.onerror = () => stop('trap', 'WorkerError');

  const ask = <T>(request: Omit<PdfEngineRequest, 'id'>, transfer: Transferable[] = []) =>
    new Promise<T>((resolve) => {
      if (stopped) return resolve(STOPPED[request.method] as T);
      const id = nextId++;
      pending.set(id, { method: request.method, settle: resolve as (value: unknown) => void });
      worker.postMessage({ ...request, id } as PdfEngineRequest, transfer);
      // A call asked while another runs does not start the count again: a hung worker is not kept alive by asking.
      if (silence === null) watch();
    });

  return {
    // The bytes are handed over, not copied: the engine holds the stored file from here on, and a bake of no
    // changes answers it back.
    open: (bytes) => ask<PdfOpened>({ method: 'open', args: [bytes] }, [bytes.buffer]),
    // The password crosses once, to the worker that holds the file, and is kept nowhere on this side.
    unlock: (password) => ask<PdfOpened>({ method: 'unlock', args: [password] }),
    // The inserted and replaced pages' files are copied across: the surface keeps its own for the next file opened.
    arrangePages: (order, standing, written, files) =>
      ask<readonly PageInfo[] | null>({
        method: 'arrangePages',
        args: [order, standing, written, files],
      }),
    pageScans: (indexes) =>
      ask<readonly (PageScan | null)[]>({ method: 'pageScans', args: [indexes] }),
    pageBoxes: (indexes) =>
      ask<readonly (PageBoxesRead | null)[]>({ method: 'pageBoxes', args: [indexes] }),
    whiteMargins: (indexes) =>
      ask<readonly (Box | null)[]>({ method: 'whiteMargins', args: [indexes] }),
    pointingAt: (pages) => ask<PagesPointedAt>({ method: 'pointingAt', args: [pages] }),
    drawPage: (index, scale, turns, hidden, look) =>
      ask<PageBitmap | null>({ method: 'drawPage', args: [index, scale, turns, hidden, look] }),
    drawShrunkPage: (index, scale, set, shrink) =>
      ask<PageBitmap | null>({ method: 'drawShrunkPage', args: [index, scale, set, shrink] }),
    drawTile: (index, scale, turns, rect, hidden, look) =>
      ask<PageBitmap | null>({
        method: 'drawTile',
        args: [index, scale, turns, rect, hidden, look],
      }),
    outline: () => ask<Outline>({ method: 'outline', args: [] }),
    headings: () => ask<HeadingsRead>({ method: 'headings', args: [] }),
    places: () => ask<PlacesRead>({ method: 'places', args: [] }),
    pageMatrix: (index, turns) =>
      ask<PageMatrix | null>({ method: 'pageMatrix', args: [index, turns] }),
    links: (index) => ask<readonly PageLink[]>({ method: 'links', args: [index] }),
    pageText: (index) => ask<PageText | null>({ method: 'pageText', args: [index] }),
    pageTags: (index) => ask<PageTags | null>({ method: 'pageTags', args: [index] }),
    pagePictures: (index) => ask<PagePictures | null>({ method: 'pagePictures', args: [index] }),
    pageRules: (index) => ask<PageRules | null>({ method: 'pageRules', args: [index] }),
    pageTextBoxes: (index, claims) =>
      ask<PageTextBoxes | null>({ method: 'pageTextBoxes', args: [index, claims] }),
    showTextEdits: (edits) =>
      ask<readonly (TextBoxLaidOut | null)[]>({ method: 'showTextEdits', args: [edits] }),
    showHeaderFooters: (sets, hidden) =>
      ask<void>({ method: 'showHeaderFooters', args: [sets, hidden] }),
    showWatermarks: (watermarks, hidden, sources) =>
      ask<void>({ method: 'showWatermarks', args: [watermarks, hidden, sources] }),
    showBackgrounds: (backgrounds, hidden, sources) =>
      ask<void>({ method: 'showBackgrounds', args: [backgrounds, hidden, sources] }),
    backgrounds: () => ask<BackgroundsRead | null>({ method: 'backgrounds', args: [] }),
    watermarks: () => ask<WatermarksRead | null>({ method: 'watermarks', args: [] }),
    headerFooters: () => ask<HeaderFootersRead | null>({ method: 'headerFooters', args: [] }),
    artifactsFound: () => ask<ArtifactsFound | null>({ method: 'artifactsFound', args: [] }),
    layTextBox: (edit) => ask<TextBoxLaidOut | null>({ method: 'layTextBox', args: [edit] }),
    copyTextBox: (edit) => ask<CopiedTextBox | null>({ method: 'copyTextBox', args: [edit] }),
    pageObjects: (index) => ask<PageObjects | null>({ method: 'pageObjects', args: [index] }),
    showObjectEdits: (edits, added, pictures) =>
      ask<void>({ method: 'showObjectEdits', args: [edits, added, pictures] }),
    objectShape: (index, object) =>
      ask<AddedShapeEntry | null>({ method: 'objectShape', args: [index, object] }),
    objectPicture: (index, object) =>
      ask<PagePictureBytes | null>({ method: 'objectPicture', args: [index, object] }),
    textLookAt: (index, at) => ask<TextLook | null>({ method: 'textLookAt', args: [index, at] }),
    selectText: (index, from, to) =>
      ask<TextSelection | null>({ method: 'selectText', args: [index, from, to] }),
    fileMarks: (index) => ask<readonly FileMark[]>({ method: 'fileMarks', args: [index] }),
    fileThreads: () => ask<readonly FileThread[]>({ method: 'fileThreads', args: [] }),
    fields: (index) => ask<readonly PageField[]>({ method: 'fields', args: [index] }),
    signatures: () => ask<readonly FileSignature[]>({ method: 'signatures', args: [] }),
    checkSignature: (at) => ask<SignatureCheck>({ method: 'checkSignature', args: [at] }),
    laterChanges: (at) =>
      ask<LaterChanges | 'unreadable' | null>({ method: 'laterChanges', args: [at] }),
    signatureCertificate: (at) =>
      ask<Uint8Array<ArrayBuffer> | null>({ method: 'signatureCertificate', args: [at] }),
    embeddedFiles: () => ask<EmbeddedFiles>({ method: 'embeddedFiles', args: [] }),
    embeddedFile: (at) => ask<EmbeddedFileRead>({ method: 'embeddedFile', args: [at] }),
    layers: () => ask<readonly PdfLayer[]>({ method: 'layers', args: [] }),
    layerView: (hidden) => ask<boolean>({ method: 'layerView', args: [hidden] }),
    hideMarks: (ids, every = false) => ask<void>({ method: 'hideMarks', args: [ids, every] }),
    showFieldValues: (values, pictures) =>
      ask<number>({
        method: 'showFieldValues',
        args: pictures ? [values, pictures] : [values],
      }),
    canAppend: () => ask<boolean>({ method: 'canAppend', args: [] }),
    conformanceClaims: () => ask<readonly string[]>({ method: 'conformanceClaims', args: [] }),
    calculationOrder: () =>
      ask<readonly CalculatedField[]>({ method: 'calculationOrder', args: [] }),
    fileFieldProperties: () =>
      ask<ReadonlyMap<FileFieldPlaceId, FileFieldProperties>>({
        method: 'fileFieldProperties',
        args: [],
      }),
    repaired: () => ask<boolean>({ method: 'repaired', args: [] }),
    pageLabels: () => ask<readonly PageLabelPlace[] | null>({ method: 'pageLabels', args: [] }),
    documentProperties: () =>
      ask<PdfPropertiesRead | null>({ method: 'documentProperties', args: [] }),
    documentSecurity: () => ask<PdfSecurityRead | null>({ method: 'documentSecurity', args: [] }),
    documentFonts: () => ask<PdfFontsRead | null>({ method: 'documentFonts', args: [] }),
    documentSize: () => ask<PdfSizeRead | null>({ method: 'documentSize', args: [] }),
    documentXmp: () => ask<PdfXmpRead | null>({ method: 'documentXmp', args: [] }),
    documentInitialView: () => ask<InitialView | null>({ method: 'documentInitialView', args: [] }),
    bake: (liveChanges, pictures, options) =>
      ask<BakeResult>({
        method: 'bake',
        args: options
          ? [liveChanges, pictures ?? new Map(), options]
          : pictures
            ? [liveChanges, pictures]
            : [liveChanges],
      }),
    cutPages: (bytes, indexes) =>
      ask<Uint8Array<ArrayBuffer> | null>({ method: 'cutPages', args: [bytes, indexes] }),
    keepPages: (bytes, indexes) =>
      ask<Uint8Array<ArrayBuffer> | null>({ method: 'keepPages', args: [bytes, indexes] }),
    withoutComments: (bytes) =>
      ask<Uint8Array<ArrayBuffer> | null>({ method: 'withoutComments', args: [bytes] }),
    fileFacts: (bytes, password) =>
      ask<PdfFileFacts>({ method: 'fileFacts', args: [bytes, password] }),
    plainFile: (bytes, password) =>
      ask<{ readonly bytes: Uint8Array<ArrayBuffer>; readonly pages: number } | null>({
        method: 'plainFile',
        args: [bytes, password],
      }),
    combinePdfs: (sources, name) =>
      ask<PdfsCombined>({ method: 'combinePdfs', args: [sources, name] }),
    flatten: (bytes, target, options) =>
      ask<Flattened | null>({
        method: 'flatten',
        args: options ? [bytes, target, options] : [bytes, target],
      }),
    comparedObjects: (index) =>
      ask<ComparedObjects | null>({ method: 'comparedObjects', args: [index] }),
    compareTexts: (left, right) =>
      ask<PdfComparison | null>({ method: 'compareTexts', args: [left, right] }),
    compareWholeTexts: (left, right) =>
      ask<Extract<PdfComparison, { ok: true }> | null>({
        method: 'compareWholeTexts',
        args: [left, right],
      }),
    scalePages: (bytes, scaled, changes) =>
      ask<ScaledPages | null>({
        method: 'scalePages',
        args: changes ? [bytes, scaled, changes] : [bytes, scaled],
      }),
    reduceSize: (bytes, preset) =>
      ask<Reduced | null>({ method: 'reduceSize', args: [bytes, preset] }),
    protection: () => ask<PdfProtectionRead | null>({ method: 'protection', args: [] }),
    protect: (bytes, settings) =>
      ask<ProtectWritten>({ method: 'protect', args: [bytes, settings] }),
    findHidden: (bytes) => ask<HiddenFound | null>({ method: 'findHidden', args: [bytes] }),
    mergeLayers: (bytes, hidden) =>
      ask<Uint8Array<ArrayBuffer> | null>({ method: 'mergeLayers', args: [bytes, hidden] }),
    removeHidden: (bytes, removal) =>
      ask<HiddenRemoved | HiddenRemovalRefusal | null>({
        method: 'removeHidden',
        args: [bytes, removal],
      }),
    applyRedactions: (bytes) =>
      ask<RedactionsApplied>({ method: 'applyRedactions', args: [bytes] }),
    appendPdf: (first, more) =>
      ask<Uint8Array<ArrayBuffer> | null>({ method: 'appendPdf', args: [first, more] }),
    exportComments: (bytes, format, marks, pdfName) =>
      ask<CommentsExported | null>({
        method: 'exportComments',
        args: [bytes, format, marks, pdfName],
      }),
    importComments: (bytes, format) =>
      ask<CommentsImported>({ method: 'importComments', args: [bytes, format] }),
    // Handed over, not copied: the page keeps nothing of them. Pixels already handed over are not sent again.
    givePixels: async (pixels) => {
      if (pixels.buffer.byteLength === 0) return;
      await ask<void>({ method: 'givePixels', args: [pixels] }, [pixels.buffer]);
    },
    heldBytes: () => ask<number>({ method: 'heldBytes', args: [] }),
    close: () => ask<void>({ method: 'close', args: [] }),
    terminate: () => stop(null),
    get stopped() {
      return stopped;
    },
  };
}

/** The engine in a worker thread of its own, started on its first call, held to this device's limits. */
export function startPdfEngineWorker(onStopped?: (reason: PdfEngineStop) => void): PdfEngineClient {
  const worker = new Worker(new URL('./pdf-engine.worker.ts', import.meta.url), {
    type: 'module',
    name: 'pdf-engine',
  });
  const maxBytes = pdfWorkerCeiling(PdfDevice.current());
  return pdfEngineClient(worker as unknown as PdfEngineWorker, onStopped, {
    timeoutMs: PDF_ENGINE_TIMEOUT_MS,
    maxBytes,
  });
}
