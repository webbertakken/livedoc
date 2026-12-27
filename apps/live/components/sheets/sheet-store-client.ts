// The editor's sheet store (docs/specs/029-sheets/sheet-store.md), in the
// lazy sheet chunk: per sheet, the server's confirmed state and this person's pending writes laid over it (what
// they see), one workbook per tab, writes sent one at a time per sheet in order, undo steps, and the room's ops
// merged by rev. Writes land on ids, so pending writes rebase cleanly over anyone else's.
import { subscribeOfflineIds } from '@/lib/offline/offline-store';
import { errorNameToken } from '@livedoc/api-schema';
import type {
  SheetCellDto,
  SheetCreateRequest,
  SheetsRoomOp,
  SheetWriteResponse,
} from '@livedoc/api-schema';
import {
  SheetLimits,
  ITERATION_OFF,
  sameIteration,
  type Iteration,
  type NamedFunction,
  type WorkbookRecalc,
  Workbook,
  EnginePort,
  applyLayoutChange,
  applySheetWrite,
  cellKey,
  cellsWithPage,
  workbookRuleChecks,
  inverseLayoutChanges,
  inverseSheetWrite,
  mergeSheetChange,
  sheetFromJson,
  sheetToJson,
  restoreShrunkFunctions,
  shrinkReadersOf,
  shrinkLayoutSourcesOf,
  splitWrite,
  undoReadsNow,
  uniqueSheetTitle,
  validateWrite,
  writeForRules,
  withTableGrowth,
  type Sheet,
  type SheetJson,
  type SheetLayout,
  type SheetPerson,
  type SheetRejection,
  type SheetWrite,
  type WriteCheck,
  type ImportAccess,
  type ImportAsk,
  type FileMeaning,
  type SpreadsheetTheme,
  Protection,
  protectionsTouched,
  type ProtectionCaller,
} from '@livedoc/sheets';
import { functionsShrinkOf, type FunctionsChange } from './functions-shrink';
import { sheetRefusalMessage, writeRefusalMessage } from './sheet-refusals';
import { engineLink, type EngineLink } from './sheet-engine-link';
import type { CardsHeld } from './sheet-engine-hosts';
import { VolatileTicker, volatileTickMs } from './volatile-ticker';
import { StoreImports } from './sheet-store-imports';
import { fetchSheetImport } from '@/lib/api/sheet-imports';
import { debugLog } from '@/lib/debug-log';
import type { SheetsBridge } from '@/hooks/sheets/useSheetsBridge';
import { ApiError } from '@/lib/api/core';
import { reportLoadFailure } from '@/lib/api/error-report';
import { errorStatus, isTransientWriteError, sheetWriteRetryMs } from './sheet-write-retry';
import { noteWritesTaken, writesHeldForMs, writesPausedUntil } from '@/lib/writes-paused';
import {
  createSheet,
  deleteSheet,
  fetchSheetCells,
  fetchSheets,
  fetchWorkbook,
  writeSheet,
  type SheetsScope,
} from '@/lib/api/sheets';
import { RowPages } from './sheet-row-pages';
import { SendBatch, type PendingWrite, type SendFlags } from './sheet-send-batch';
import { SheetWriteKeeper } from './sheet-write-keeper';
import { sheetSaveStatus, type SheetWriteWait } from './sheet-save-status';
import type { LiveTabCopyStore } from '@/lib/live-tab/live-tab-copies';
import type { ItemUndoStep } from '@/hooks/editor/item-undo-journal';

// How a write is made: `undoable` false for an undo or redo itself (`undo` true then); `alongside`, a change outside
// the sheet made with it (Clear Sheet taking the Sheet's charts), undone and redone with it as one step.
// `unchecked`: written as it is, past the validation rules (an import, a template's start;
// data-validation.md "Where values are checked").
type WriteOpts = {
  undoable?: boolean;
  undo?: boolean;
  unchecked?: boolean;
  alongside?: ItemUndoStep;
};

// A new tab's sheet waiting for the tab to be saved: retried this many times, this much longer each time
// (docs/specs/029-sheets/sheet-store.md "Changing a sheet"). Safe range 2..6 and 300..2000 ms.
const CREATE_TAB_RETRIES = 4;
const CREATE_TAB_RETRY_MS = 800;

type SheetStoreDeps = {
  scope: SheetsScope;
  // A spreadsheet: every sheet tab's sheet is one workbook, loaded and evaluated together
  // (docs/specs/029-sheets/spreadsheet.md "The workbook shape"); absent, each tab's sheets are their own.
  oneWorkbook?: boolean;
  // A spreadsheet's iterative calculation (settings.md "Calculation"); absent, off.
  iteration?: Iteration;
  // A spreadsheet's named functions (formulas.md "Named functions"); absent, none.
  functions?: readonly NamedFunction[];
  // A change to the named functions that a layout change of this person's makes (D301): a deletion's shrink, its undo
  // and its redo. Worked out against the list as it is when saved; null leaves it.
  changeFunctions?: (change: FunctionsChange) => void;
  // A spreadsheet's Recalculation (settings.md "Calculation"): how often volatile formulas tick; absent, on change.
  recalc?: WorkbookRecalc;
  self: () => SheetPerson | null;
  locale: string;
  // A spreadsheet's time zone (formulas.md "Locale"); absent, this browser's.
  timeZone?: string;
  // A spreadsheet's meaning (formulas.md, the file's meaning): a standard's for one opened from a file; absent, Google's.
  meaning?: FileMeaning;
  pushUndo: (step: ItemUndoStep) => void;
  toast: (message: string) => void;
  // Injected in tests.
  api?: {
    fetchSheets: typeof fetchSheets;
    fetchWorkbook: typeof fetchWorkbook;
    fetchSheetCells: typeof fetchSheetCells;
    createSheet: typeof createSheet;
    writeSheet: typeof writeSheet;
    deleteSheet: typeof deleteSheet;
  };
  // The wait before a write is sent again; injected in tests.
  wait?: (ms: number) => Promise<void>;
  // When the writes made in one moment go, merged (sheet-send-batch.ts): the next task; injected in tests.
  later?: (go: () => void) => void;
  // Where formulas are worked out (sheet-engine-link.ts): a Web Worker, or in place without one; injected in tests.
  engine?: () => EngineLink;
  // A spreadsheet's imports (docs/specs/029-sheets/imports.md): whether they may fetch (allowed, not yet, or not while
  // the document is in This Browser); absent, they read their refusal (a Plan document). Fetching is injected in tests.
  importAccess?: ImportAccess;
  // The spreadsheets its IMPORTRANGEs may read (formulas.md "Connecting two spreadsheets").
  rangeSources?: readonly string[];
  fetchImport?: typeof fetchSheetImport;
  // Where unsent writes are kept in this browser (sheet-store.md "Leaving the page"); injected in tests.
  writeCopies?: LiveTabCopyStore;
};

type Pending = PendingWrite;
// `onRefused` may take a create's refusal over (returning true): the default says it in a toast.
export type CreateOpts = { onRefused?: (code: string | null) => boolean; onCreated?: () => void };
// One sheet's part of an undo step; a deletion's also keeps the layout it was made on and what it did, to be undone
// against the sheet as it is at the undo.
type Inverse = { sheetId: string; write: SheetWrite; before?: SheetLayout; applied?: SheetWrite };
type Entry = { confirmed: Sheet; pending: Pending[]; view: Sheet };
export type TabStatus = 'loading' | 'ready' | 'error';
// Why the store refused a write: the engine's reasons, a sheet still loading rows the write reaches, or a protection's
// warning waiting on the person (the write lands if they go on).
export type StoreRejection = SheetRejection | 'sheet_loading' | 'protection_warning';

/** Asks before a write under warning protections (data-tools.md "Protected ranges"): `proceed` writes it. */
export type ProtectionWarnHost = (protections: readonly Protection[], proceed: () => void) => void;

const NOBODY: SheetPerson = { id: '', name: 'Someone', color: '#94a3b8' };
export const SHEET_REFETCH_DEBOUNCE_MS = 400;

// The scope of a spreadsheet's one workbook: every tab's sheets together (docs/specs/029-sheets/spreadsheet.md "The
// workbook shape"). A Plan Sheet's scope is its tab.
const WHOLE_WORKBOOK = '*';

let widCounter = 0;
const newWid = () => `w${Date.now().toString(36)}${(widCounter++).toString(36)}`;

function keysOf(write: SheetWrite): string[] | undefined {
  if (write.kind !== 'cells') return undefined;
  return write.cells.map((c) => cellKey(c.r, c.c));
}

export class SheetStore {
  private deps: SheetStoreDeps;
  private readonly api: NonNullable<SheetStoreDeps['api']>;
  private readonly wait: (ms: number) => Promise<void>;
  private readonly entries = new Map<string, Entry>();
  private readonly tabStatus = new Map<string, TabStatus>();
  // Each scope's engine, behind one link: the page reads each port's copy (formulas.md "Recalculation").
  private readonly ports = new Map<string, EnginePort>();
  // A spreadsheet's tabs in their order: its engine counts the sheets so (SHEET).
  private tabOrder: readonly string[] = [];
  private link: EngineLink | null = null;
  private answered = false;
  private readonly queues = new Map<string, Promise<void>>();
  // Each tab's load in flight (loadTab).
  private readonly loads = new Map<string, Promise<void>>();
  // Sheets just made being fetched, by id, so a second ask waits for the same fetch.
  private readonly fetching = new Map<string, Promise<void>>();
  private readonly listeners = new Set<() => void>();
  // Volatile formulas worked out again with nothing changed, while anyone reads the store.
  private readonly ticker = new VolatileTicker(
    () => this.tick(),
    typeof document === 'undefined' ? null : document,
  );
  // The imports the engines ask for, fetched through the api and asked again while anyone reads the store.
  private readonly imports = new StoreImports({
    fetch: (ask) => (this.deps.fetchImport ?? fetchSheetImport)(this.deps.scope, ask),
    ports: () => this.ports,
    waiting: () => this.notify(),
    page: typeof document === 'undefined' ? null : document,
  });
  private readonly refetchTimers = new Map<string, ReturnType<typeof setTimeout>>();
  // Sheets this person deleted with their elements, as they were: Undo puts the element back and its sheet with it
  // (sheet-store.md "Deleting a sheet"). Kept for the session, as undo is.
  private readonly released = new Map<string, SheetJson>();
  private cards: CardsHeld = null;
  // A spreadsheet's sheets loading behind their first rows.
  private readonly pages: RowPages;
  // The writes made in one moment, sent as fewer.
  private readonly batch: SendBatch;
  // Unsent writes kept in this browser, and the page's going watched (sheet-store.md "Leaving the page", D579).
  private readonly keeper: SheetWriteKeeper;
  // Why each write waiting to be sent again waits, by wid, for the save status.
  private readonly waiting = new Map<string, SheetWriteWait>();
  // A spreadsheet's sheets as its workbook last opened, so writes kept for a sheet gone since are dropped.
  private workbookSheets: ReadonlySet<string> | null = null;
  version = 0;

  constructor(deps: SheetStoreDeps) {
    this.deps = deps;
    this.imports.update(this.importAccessHere(), deps.rangeSources ?? []);
    this.api = deps.api ?? {
      fetchSheets,
      fetchWorkbook,
      fetchSheetCells,
      createSheet,
      writeSheet,
      deleteSheet,
    };
    this.wait = deps.wait ?? ((ms) => new Promise((resolve) => setTimeout(resolve, ms)));
    this.batch = new SendBatch({
      pending: (sheetId) => this.entries.get(sheetId)?.pending,
      send: (sheetId, wid, write, flags) =>
        this.enqueue(sheetId, () => this.send(sheetId, wid, write, flags)),
      newWid,
      later: deps.later ?? ((go) => void setTimeout(go, 0)),
    });
    this.keeper = new SheetWriteKeeper({
      documentId: deps.scope.documentId,
      ...(deps.writeCopies ? { copies: deps.writeCopies } : {}),
      onKept: (sheetIds) => {
        for (const sheetId of sheetIds) {
          if (this.entries.has(sheetId)) this.resendKept(sheetId);
          else if (this.workbookSheets && !this.workbookSheets.has(sheetId))
            this.forgetKept(sheetId);
        }
      },
      leaving: { flush: () => this.batch.flush(), unsent: () => this.unsent() },
    });
    this.pages = new RowPages({
      fetchCells: (sheetId, rows) => this.api.fetchSheetCells(this.deps.scope, sheetId, rows),
      confirmed: (sheetId) => this.entries.get(sheetId)?.confirmed,
      view: (sheetId) => this.entries.get(sheetId)?.view,
      land: (sheetId, cells) => this.landPage(sheetId, cells),
      refetch: (sheetId) => this.refetchSheet(sheetId),
      wait: this.wait,
      retryMs: SHEET_REFETCH_DEBOUNCE_MS,
    });
    // The document synced to the server in place (docs/specs/006-document/offline-mode.md "Syncing in
    // place"): every loaded tab is read again from the server, so the confirmed revisions are its own.
    // The store lives for the session, as does this subscription.
    subscribeOfflineIds((id) => {
      if (id === this.deps.scope.documentId) this.resync();
    });
  }

  // Who writes, to the sheets' protections, and who asks before a write under a warning one (data-tools.md "Protected
  // ranges"): a spreadsheet's surface sets them; a Plan Sheet's leaves them to the room.
  private protectionCaller: ProtectionCaller | null = null;
  private warnHost: ProtectionWarnHost | null = null;
  // The warning protections this person went on past, for the rest of their visit (D353).
  private readonly warnedPast = new Set<string>();

  /** Who this person is to the protections, as the surface set it; null when none did (a Plan Sheet). */
  protection(): ProtectionCaller | null {
    return this.protectionCaller;
  }

  setProtection(caller: ProtectionCaller | null, warnHost: ProtectionWarnHost | null): void {
    this.protectionCaller = caller;
    this.warnHost = warnHost;
  }

  // A protection's say on a change, before anything is applied: refused (toasted) when one does not admit this person,
  // held while one warns and they have not gone on past it, else null. Quiet system writes and undo pass unasked
  // (the room still decides undo).
  private protectionGate(
    edits: readonly { sheetId: string; write: SheetWrite }[],
    opts: WriteOpts,
    again: () => void,
  ): StoreRejection | null {
    const caller = this.protectionCaller;
    if (!caller || opts.unchecked || opts.undoable === false) return null;
    const warning: Protection[] = [];
    for (const { sheetId, write } of edits) {
      const layout = this.entries.get(sheetId)?.view.layout;
      if (!layout?.protections) continue;
      const touched = protectionsTouched(layout, write);
      const refused = touched.find((p) => !Protection.admits(p, caller));
      if (refused) {
        debugLog('[sheets] protection.refused', { protection: refused.id, can: refused.can });
        this.deps.toast(Protection.refusalLine(refused));
        return 'protected';
      }
      warning.push(...touched.filter((p) => p.can === 'warn' && !this.warnedPast.has(p.id)));
    }
    if (warning.length === 0 || !this.warnHost) return null;
    debugLog('[sheets] protection.warning', { protections: warning.map((p) => p.id) });
    this.warnHost(warning, () => {
      for (const p of warning) this.warnedPast.add(p.id);
      debugLog('[sheets] protection.warned', { protections: warning.map((p) => p.id) });
      again();
    });
    return 'protection_warning';
  }

  // The editor's latest identity, toasts and undo (they change across renders; the store lives for the session).
  update(deps: SheetStoreDeps): void {
    const rescoped = (deps.oneWorkbook ?? false) !== (this.deps.oneWorkbook ?? false);
    const iteration = deps.iteration ?? ITERATION_OFF;
    const reiterated = !sameIteration(iteration, this.deps.iteration ?? ITERATION_OFF);
    const functions = deps.functions ?? NO_FUNCTIONS;
    const refunctioned = !sameFunctions(functions, this.deps.functions ?? NO_FUNCTIONS);
    // A new locale, time zone or meaning (any peer's Save Settings or conversion, an agent's): every value is worked
    // out again in it.
    const relocated =
      deps.locale !== this.deps.locale ||
      deps.timeZone !== this.deps.timeZone ||
      deps.meaning !== this.deps.meaning;
    this.deps = { ...deps, api: this.api, wait: this.wait };
    this.imports.update(this.importAccessHere(), deps.rangeSources ?? []);
    // Saved settings arrived (any peer's Save Settings): every engine works its values out afresh.
    if (reiterated && !rescoped && !relocated) {
      for (const port of this.ports.values()) port.setIteration(iteration);
      this.notify();
    }
    // Named functions saved (anyone's Create, Update, Remove or undo): every engine works its formulas out again.
    if (refunctioned && !rescoped && !relocated) {
      debugLog('[sheets] named functions', { count: functions.length });
      for (const port of this.ports.values()) port.setFunctions(functions);
      this.notify();
    }
    // The document turned out a spreadsheet (its workbook row arrived): the engines and loads were scoped by tab.
    if (rescoped) {
      this.dropEngines();
      this.tabStatus.clear();
      this.notify();
    } else if (relocated) {
      debugLog('[sheets] relocated', {
        locale: deps.locale,
        timeZone: deps.timeZone ?? null,
        meaning: deps.meaning ?? 'google',
      });
      this.dropEngines();
      this.notify();
    }
    if (this.listeners.size > 0) {
      this.ticker.every(this.tickMs());
      this.imports.run(true);
    }
  }

  // Every engine dropped: the next read starts each afresh, from the sheets as they stand.
  private dropEngines(): void {
    for (const scope of this.ports.keys()) this.link?.send({ scope, msg: { t: 'drop' } });
    this.ports.clear();
  }

  // Whether the imports may fetch, where the store fetches them (a spreadsheet); null for a Plan document.
  private importAccessHere(): ImportAccess | null {
    return (this.deps.oneWorkbook ?? false) ? (this.deps.importAccess ?? null) : null;
  }

  private tickMs(): number | null {
    return volatileTickMs(this.deps.oneWorkbook ?? false, this.deps.recalc);
  }

  // NOW, TODAY and RAND move on: each engine forgets its volatile cells; readers hear of it as their values arrive.
  tick(): void {
    for (const port of this.ports.values()) port.tick();
  }

  // ---- Reading -----------------------------------------------------------------------------------------

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    this.ticker.every(this.tickMs());
    this.imports.run(true);
    return () => {
      this.listeners.delete(listener);
      if (this.listeners.size > 0) return;
      this.ticker.stop();
      this.imports.run(false);
    };
  };

  getVersion = (): number => this.version;

  sheet(id: string): Sheet | undefined {
    return this.entries.get(id)?.view;
  }

  // Which sheets read one another: a spreadsheet's whole workbook, else the tab's.
  private scopeOf(tabId: string): string {
    return this.deps.oneWorkbook ? WHOLE_WORKBOOK : tabId;
  }

  private inScope(sheet: Sheet, scope: string): boolean {
    return scope === WHOLE_WORKBOOK || sheet.tabId === scope;
  }

  // Whether a spreadsheet's sheet is still loading rows behind its first (sheet-store.md "Loading by viewport").
  loading(sheetId: string): boolean {
    return this.pages.isPartial(sheetId);
  }

  status(tabId: string): TabStatus | undefined {
    return this.tabStatus.get(this.scopeOf(tabId));
  }

  // The engine over the tab's scope: in a spreadsheet one for every sheet tab, so references cross them.
  // What the page reads is the copy of the Worker's values (formulas.md "Recalculation").
  workbook(tabId: string): Workbook {
    const scope = this.scopeOf(tabId);
    let port = this.ports.get(scope);
    if (!port) {
      const link = this.engineLink();
      const access = this.importAccessHere();
      port = new EnginePort({
        sheets: this.inTabOrder([...this.entries.values()].map((e) => e.view)).filter((s) =>
          this.inScope(s, scope),
        ),
        locale: this.deps.locale,
        ...(this.deps.timeZone ? { timeZone: this.deps.timeZone } : {}),
        ...(this.deps.meaning ? { meaning: this.deps.meaning } : {}),
        limits: SheetLimits.of(this.deps.oneWorkbook ?? false),
        iteration: this.deps.iteration ?? ITERATION_OFF,
        ...(this.deps.functions ? { functions: this.deps.functions } : {}),
        send: (msg) => link.send({ scope, msg }),
        ...(access
          ? { imports: { access, ask: (asks: ImportAsk[]) => this.imports.take(scope, asks) } }
          : {}),
      });
      this.ports.set(scope, port);
      port.start();
      if (this.cards) link.send({ scope, msg: { t: 'cards', cards: this.cards } });
    }
    return port.copy;
  }

  private engineLink(): EngineLink {
    if (!this.link) {
      const link = (this.deps.engine ?? engineLink)();
      link.listen(({ scope, out }) => {
        this.ports.get(scope)?.receive(out);
        // "Settled" changes no value: readers hear only of answers that do.
        if (out.t !== 'settled') this.heard();
      });
      this.link = link;
    }
    return this.link;
  }

  // The Worker answered: readers hear once for all the answers of one moment, never inside a render.
  private heard(): void {
    if (this.answered) return;
    this.answered = true;
    queueMicrotask(() => {
      this.answered = false;
      this.notify();
    });
  }

  // A spreadsheet's tabs moved (spreadsheet.md "Sheets in the sheet bar"): its engine counts the sheets in their order.
  orderSheets(tabIds: readonly string[]): void {
    this.tabOrder = tabIds;
    const ids = this.inTabOrder([...this.entries.values()].map((e) => e.view)).map((s) => s.id);
    for (const port of this.ports.values()) port.orderSheets(ids);
  }

  // Sheets in the tabs' order, those on a tab not in it after, as they were.
  private inTabOrder(sheets: Sheet[]): Sheet[] {
    const at = new Map(this.tabOrder.map((id, i) => [id, i]));
    const place = (s: Sheet) => at.get(s.tabId) ?? at.size;
    return sheets.sort((a, b) => place(a) - place(b));
  }

  // The loaded sheets of a tab: a spreadsheet's sheet tab holds one (docs/specs/029-sheets/spreadsheet.md).
  sheetsOn(tabId: string): Sheet[] {
    return [...this.entries.values()].map((e) => e.view).filter((s) => s.tabId === tabId);
  }

  // The titles a sheet on the tab must not take, and its formulas may name: its scope's.
  titlesOn(tabId: string): string[] {
    const scope = this.scopeOf(tabId);
    return [...this.entries.values()]
      .filter((e) => this.inScope(e.view, scope))
      .map((e) => e.view.title);
  }

  // The layouts of the sheets in the tab's scope: whose table names a copy's must not take (data-tools.md D451).
  layoutsOn(tabId: string): SheetLayout[] {
    const scope = this.scopeOf(tabId);
    return [...this.entries.values()]
      .filter((e) => this.inScope(e.view, scope))
      .map((e) => e.view.layout);
  }

  // Plan cards for the card functions, as the page holds them: the Worker reads them as the engine does.
  setCards(cards: CardsHeld): void {
    if (cards === this.cards) return;
    this.cards = cards;
    for (const scope of this.ports.keys()) this.link?.send({ scope, msg: { t: 'cards', cards } });
    this.notify();
  }

  usesCards(): boolean {
    for (const port of this.ports.values()) if (port.copy.usesCards()) return true;
    return false;
  }

  // The spreadsheets IMPORTRANGEs wait on, for the bar's Allow Access (formulas.md "Connecting two spreadsheets").
  rangeSourcesWaiting(): string[] {
    return this.imports.waitingSources();
  }

  // Whether a formula reads another spreadsheet (formulas.md "Other workbooks"): Sync Document first in This Browser.
  usesRangeImports(): boolean {
    for (const port of this.ports.values()) if (port.copy.usesRangeImports()) return true;
    return false;
  }

  // The tab's engine draws in the workbook's theme (formatting.md "Themes"); a new one draws the views again.
  setTheme(tabId: string, theme: SpreadsheetTheme): void {
    const wb = this.workbook(tabId);
    if (wb.theme === theme) return;
    wb.setTheme(theme);
    this.notify();
  }

  // Whether a formula imports from the web (imports.md "Allow access": the bar shows until an Editor allows).
  usesImports(): boolean {
    for (const port of this.ports.values()) if (port.copy.usesImports()) return true;
    return false;
  }

  private notify(): void {
    this.keeper.keep(
      new Map([...this.entries].map(([sheetId, entry]) => [sheetId, entry.pending])),
    );
    this.version++;
    for (const l of this.listeners) l();
  }

  // ---- Loading -----------------------------------------------------------------------------------------

  // Settles once the tab's sheets are in (or the load failed, never rejecting): a second caller while a load is in
  // flight waits for that same load, so what it reads next is the loaded tab, never the empty one.
  // In a spreadsheet the first tab's load fetches the whole workbook, so a formula reading another sheet has it.
  loadTab(tabId: string, force = false): Promise<void> {
    const scope = this.scopeOf(tabId);
    const inFlight = this.loads.get(scope);
    if (!force && inFlight) return inFlight;
    if (!force && this.tabStatus.get(scope) === 'ready') return Promise.resolve();
    const load = this.fetchScope(scope, tabId);
    this.loads.set(scope, load);
    void load.finally(() => {
      if (this.loads.get(scope) === load) this.loads.delete(scope);
    });
    return load;
  }

  private async fetchScope(scope: string, tabId: string): Promise<void> {
    this.tabStatus.set(scope, 'loading');
    this.notify();
    try {
      if (scope === WHOLE_WORKBOOK) await this.openWorkbook(tabId);
      else
        for (const json of await this.api.fetchSheets(this.deps.scope, { tabId })) this.adopt(json);
      this.tabStatus.set(scope, 'ready');
    } catch (e) {
      // The Sheet shows only "Couldn't load this sheet": the cause is logged and reaches a bug report (WB70).
      console.warn('[sheets] sheets.load.failed', {
        status: e instanceof ApiError ? e.status : 0,
        name: errorNameToken(e),
      });
      reportLoadFailure('Sheets', e);
      this.tabStatus.set(scope, 'error');
    }
    this.notify();
  }

  // A spreadsheet opens on its open tab's first rows, every sheet's layout beside them; the rest of each sheet loads
  // behind, the open one first (docs/specs/029-sheets/sheet-store.md "In a spreadsheet", Loading by viewport).
  private async openWorkbook(tabId: string): Promise<void> {
    const sheets = await this.api.fetchWorkbook(this.deps.scope, { tabId });
    for (const { cellCount: _count, rowsLoaded, ...json } of sheets) this.adopt(json, rowsLoaded);
    // Opened again after a reconnect: a sheet deleted meanwhile is in the workbook no longer.
    const answered = new Set(sheets.map((s) => s.id));
    for (const id of [...this.entries.keys()]) if (!answered.has(id)) this.drop(id);
    this.workbookSheets = answered;
    for (const id of this.keeper.keptSheets()) if (!answered.has(id)) this.forgetKept(id);
    const order = [
      ...sheets.filter((s) => s.tabId === tabId),
      ...sheets.filter((s) => s.tabId !== tabId),
    ].map((s) => s.id);
    void this.pages.run(order).then(() => debugLog('[sheets] sheets.pages.done', {}));
  }

  // A page of a sheet's cells at its confirmed rev: set over the confirmed cells, pending writes laid back over them.
  // RowPages lands a page only on a sheet the store still holds.
  private landPage(sheetId: string, cells: readonly SheetCellDto[]): void {
    const entry = this.entries.get(sheetId)!;
    entry.confirmed = { ...entry.confirmed, cells: cellsWithPage(entry.confirmed.cells, cells) };
    entry.view = this.rebase(entry.confirmed, entry.pending);
    this.workbookUpdate(
      entry.view.tabId,
      sheetId,
      cells.map((c) => cellKey(c.r, c.c)),
    );
    this.notify();
  }

  // A sheet from the server: it becomes the confirmed state, pending writes laid back over it. A spreadsheet's may
  // hold only its first `rowsLoaded` rows' cells, the rest paged in behind.
  private adopt(json: SheetJson, rowsLoaded = json.layout.rows.length): void {
    this.pages.arrived(json.id, json.layout.rows, rowsLoaded);
    const confirmed = sheetFromJson(json);
    const entry = this.entries.get(json.id);
    const pending = entry?.pending ?? [];
    this.entries.set(json.id, { confirmed, pending, view: this.rebase(confirmed, pending) });
    this.workbookUpdate(confirmed.tabId, json.id);
    this.resendKept(json.id);
  }

  // What the last page kept of a sheet's writes goes again, ahead of this page's, as made (D579).
  private resendKept(sheetId: string): void {
    const entry = this.entries.get(sheetId);
    const kept = entry ? this.keeper.take(sheetId) : [];
    if (!entry || kept.length === 0) return;
    debugLog('[sheets] sheets.writes.resent', { sheet: sheetId, writes: kept.length });
    entry.pending = [...kept, ...entry.pending];
    entry.view = this.rebase(entry.confirmed, entry.pending);
    for (const k of kept)
      this.enqueue(sheetId, () => this.send(sheetId, k.wid, k.write, k.flags ?? {}));
    this.workbookUpdate(entry.view.tabId, sheetId);
    this.notify();
  }

  private forgetKept(sheetId: string): void {
    const gone = this.keeper.take(sheetId);
    if (gone.length > 0)
      debugLog('[sheets] sheets.writes.dropped', {
        sheet: sheetId,
        writes: gone.length,
        reason: 'sheet_gone',
      });
  }

  /** How many of this person's writes the server has not stored or refused yet. */
  unsent(): number {
    let n = 0;
    for (const entry of this.entries.values()) n += entry.pending.length;
    return n;
  }

  /** The save status the unsent writes give (sheet-store.md "Leaving the page"). */
  saveStatus(): ReturnType<typeof sheetSaveStatus> {
    const wids = new Set<string>();
    for (const entry of this.entries.values()) for (const p of entry.pending) wids.add(p.wid);
    const waiting = new Set<SheetWriteWait>();
    for (const [wid, why] of this.waiting) if (wids.has(wid)) waiting.add(why);
    return sheetSaveStatus({ unsent: wids.size, waiting, paused: writesPausedUntil() !== null });
  }

  // A sheet made in the room on a loaded tab is fetched; on a tab still loading, once that load lands, as its answer
  // may predate the sheet; on a tab not loaded, it comes with that tab's load.
  private fetchCreated(sheetId: string, tabId: string): void {
    const status = this.status(tabId);
    if (status === 'ready') void this.fetchSheet(sheetId);
    else if (status === 'loading') {
      debugLog('[sheets] sheets.created.while_loading', {});
      void this.loads.get(this.scopeOf(tabId))?.then(() => {
        if (this.status(tabId) === 'ready') void this.fetchSheet(sheetId);
      });
    }
  }

  /** Fetches a sheet the store does not hold yet (one just made), once however many ask while it is on its way. */
  fetchSheet(sheetId: string): Promise<void> {
    if (this.entries.has(sheetId)) return Promise.resolve();
    let fetching = this.fetching.get(sheetId);
    if (!fetching) {
      fetching = this.refetchSheet(sheetId).finally(() => this.fetching.delete(sheetId));
      this.fetching.set(sheetId, fetching);
    }
    return fetching;
  }

  private async refetchSheet(sheetId: string): Promise<void> {
    const entry = this.entries.get(sheetId);
    try {
      const [json] = await this.api.fetchSheets(this.deps.scope, { ids: [sheetId] });
      if (json) this.adopt(json);
      else if (entry) this.drop(sheetId);
      this.notify();
    } catch {
      debugLog('[sheets] sheets.load.failed', { sheet: true });
    }
  }

  private scheduleRefetch(sheetId: string): void {
    debugLog('[sheets] sheets.refetch.gap', {});
    clearTimeout(this.refetchTimers.get(sheetId));
    this.refetchTimers.set(
      sheetId,
      setTimeout(() => {
        this.refetchTimers.delete(sheetId);
        void this.refetchSheet(sheetId);
      }, SHEET_REFETCH_DEBOUNCE_MS),
    );
  }

  // After a reconnect, every loaded tab is fetched again (what was missed is not replayed).
  resync(): void {
    for (const [tabId, status] of this.tabStatus)
      if (status !== 'loading') void this.loadTab(tabId, true);
  }

  private drop(sheetId: string): void {
    const entry = this.entries.get(sheetId);
    if (!entry) return;
    this.entries.delete(sheetId);
    this.pages.forget(sheetId);
    this.ports.get(this.scopeOf(entry.view.tabId))?.removeSheet(sheetId);
  }

  // ---- The workbooks -----------------------------------------------------------------------------------

  private rebase(confirmed: Sheet, pending: readonly Pending[]): Sheet {
    let sheet = confirmed;
    for (const p of pending) {
      try {
        sheet = {
          ...applySheetWrite(sheet, p.write, { now: Date.now(), by: this.by() }).sheet,
          rev: confirmed.rev,
        };
      } catch {
        // A write that no longer applies is left out of the view; its answer or a refetch settles it.
      }
    }
    return sheet;
  }

  private workbookUpdate(tabId: string, sheetId: string, keys?: string[]): void {
    const port = this.ports.get(this.scopeOf(tabId));
    const view = this.entries.get(sheetId)?.view;
    if (port && view) port.updateSheet(view, keys);
  }

  private by(): SheetPerson {
    return this.deps.self() ?? NOBODY;
  }

  // ---- Writing -----------------------------------------------------------------------------------------

  // Make a sheet (placing a Sheet element, a copy, a CSV drop): in the store at once, then sent.
  create(
    create: SheetCreateRequest & { id: string },
    seed?: SheetJson,
    opts: CreateOpts = {},
  ): void {
    const now = Date.now();
    const json: SheetJson = seed ?? {
      id: create.id,
      tabId: create.tabId,
      title: create.title,
      layout: create.layout ?? { rows: [], cols: [] },
      cells: create.cells ?? [],
      rev: 0,
      createdAt: now,
      updatedAt: now,
      updatedBy: this.by(),
    };
    this.adopt(json);
    this.notify();
    this.sendCreate(create, opts, 0);
  }

  // Sends a create. A sheet on a tab made a moment ago can reach the server before its tab is saved: `tab_not_found`
  // is retried, a little later each time, before it counts as refused.
  private sendCreate(
    create: SheetCreateRequest & { id: string },
    opts: CreateOpts,
    attempt: number,
  ): void {
    this.enqueue(create.id, async () => {
      try {
        const stored = await this.api.createSheet(this.deps.scope, create, this.by(), {
          tabMayBeUnsaved: attempt < CREATE_TAB_RETRIES,
        });
        this.adopt(stored);
        this.notify();
        opts.onCreated?.();
      } catch (e) {
        const code = e instanceof ApiError ? e.code : null;
        if (code === 'tab_not_found' && attempt < CREATE_TAB_RETRIES) {
          setTimeout(
            () => this.sendCreate(create, opts, attempt + 1),
            CREATE_TAB_RETRY_MS * (attempt + 1),
          );
          return;
        }
        if (!opts.onRefused?.(code)) this.refused(e, create.id);
        this.drop(create.id);
        this.notify();
      }
    });
  }

  // One change to a sheet, as the person made it: applied now, sent in order, undoable unless `undoable` is false
  // (an undo or redo itself). Refused at once (with the reason) when it breaks a limit.
  write(sheetId: string, write: SheetWrite, opts: WriteOpts = {}): StoreRejection | null {
    return this.writeAll([{ sheetId, write }], opts);
  }

  // Several writes as one change (a cut whose moved cells other sheets' formulas read; Insert Cells): every part of
  // every write checked first, then all applied at once and sent in order, and one undo step takes them all back.
  // A large write goes in parts of at most one write's size; each part is checked against the sheet as the parts
  // before it leave it, so the per-write cap never refuses what the sheet allows.
  writeAll(
    asMadeEdits: readonly { sheetId: string; write: SheetWrite }[],
    opts: WriteOpts = {},
  ): StoreRejection | null {
    // A write reaching cells not loaded yet waits for them: its undo and its readers' shrinks would miss them.
    const takesBack = opts.undo ?? false;
    if (asMadeEdits.some(({ sheetId, write }) => this.pages.holds(sheetId, write, { takesBack }))) {
      debugLog('[sheets] sheets.write.loading', {});
      this.deps.toast(sheetRefusalMessage('sheet_loading'));
      return 'sheet_loading';
    }
    const guarded = this.protectionGate(asMadeEdits, opts, () => this.writeAll(asMadeEdits, opts));
    if (guarded) return guarded;
    // An undo or redo replays writes that already carry their readers' rewrites.
    const edits = opts.undo ? asMadeEdits : this.withReaders(asMadeEdits);
    const shrink = opts.undo ? null : this.functionsShrink(asMadeEdits);
    const now = Date.now();
    const states = new Map<string, Sheet>();
    const plan: { sheetId: string; write: SheetWrite; parts: SheetWrite[] }[] = [];
    const checked = !opts.undo && !opts.unchecked && opts.undoable !== false;
    for (const { sheetId, write: asMade } of edits) {
      const entry = this.entries.get(sheetId);
      if (!entry) return 'write_invalid';
      // What is typed or pasted takes its cell's rule: `done` is saved as the option `Done` (data-validation.md).
      // A value typed in the row below a table grows it, in the same write: one undo takes both (data-tools.md "Tables").
      const write = checked
        ? withTableGrowth(entry.view.layout, writeForRules(entry.view.layout, asMade))
        : asMade;
      const parts = splitWrite(write);
      let state = states.get(sheetId) ?? entry.view;
      // A Dropdown from a Range's options are worked out here, from the tab's workbook (the api cannot).
      const wb = this.ports.get(this.scopeOf(entry.view.tabId))?.copy;
      const checks: WriteCheck = {
        // Quiet writes (a seed) are the system's, stored as they are.
        checkRules: checked,
        locale: this.deps.locale,
        limits: SheetLimits.of(this.deps.oneWorkbook ?? false),
        ...(wb ? workbookRuleChecks(wb, sheetId) : {}),
      };
      for (const part of parts) {
        const check = validateWrite(state, part, checks);
        if (!check.ok) {
          this.deps.toast(writeRefusalMessage(check, state.layout, this.deps.oneWorkbook));
          return check.error;
        }
        // Only a later part or write needs the sheet as this one leaves it.
        if (parts.length > 1 || edits.length > 1)
          state = applySheetWrite(state, part, { now, by: this.by() }).sheet;
      }
      states.set(sheetId, state);
      plan.push({ sheetId, write, parts });
    }
    const inverses: Inverse[] = [];
    for (const { sheetId, write, parts } of plan) {
      const entry = this.entries.get(sheetId)!;
      const before = entry.view;
      const result = applySheetWrite(before, write, { now, by: this.by() });
      inverses.unshift({
        sheetId,
        write: inverseSheetWrite(before, result),
        // A deletion's undo is worked out again when it is made, against the sheet as it is then.
        ...(undoReadsNow(result.applied) ? { before: before.layout, applied: result.applied } : {}),
      });
      const flags: SendFlags = {
        ...(opts.undo ? { undo: true } : {}),
        ...(opts.unchecked || (opts.undoable === false && !opts.undo) ? { unchecked: true } : {}),
      };
      for (const part of parts) this.batch.add(sheetId, part, flags);
      entry.view = { ...result.sheet, rev: entry.confirmed.rev };
      this.workbookUpdate(
        before.tabId,
        sheetId,
        write.kind === 'layout' || write.kind === 'title' ? undefined : keysOf(write),
      );
    }
    if (opts.undoable !== false) {
      const alongside = opts.alongside;
      this.deps.pushUndo({
        undo: () => {
          const refused = this.writeAll(this.undoWrites(inverses), {
            undoable: false,
            undo: true,
          });
          if (refused === 'sheet_loading') return 'later';
          alongside?.undo();
          // The definitions the deletion shrank come back once it has landed, unless edited since (D301).
          if (shrink)
            void this.settle().then(() =>
              this.deps.changeFunctions?.((now) => restoreShrunkFunctions(now, shrink.shrunk)),
            );
          return undefined;
        },
        redo: () => {
          // The writes as made (each value as its rule took it).
          const made = plan.map(({ sheetId, write }) => ({ sheetId, write }));
          const again = shrink && this.functionsShrink(made);
          const refused = this.writeAll(made, { undoable: false, undo: true });
          if (refused === 'sheet_loading') return 'later';
          alongside?.redo();
          if (again) this.deps.changeFunctions?.(again.apply);
          return undefined;
        },
      });
    }
    if (shrink) {
      debugLog('[sheets] named functions shrunk', { count: shrink.shrunk.length });
      this.deps.changeFunctions?.(shrink.apply);
    }
    this.notify();
    return null;
  }

  // How `edits` shrink the named functions (functions-shrink.ts), against the sheets as they are now.
  private functionsShrink(edits: readonly { sheetId: string; write: SheetWrite }[]) {
    return functionsShrinkOf(
      this.deps.functions ?? [],
      edits,
      (id) => this.entries.get(id)?.view.layout,
    );
  }

  // Rows or columns deleted from a sheet shrink the ranges into it held by the tab's other loaded sheets (formulas.md
  // "Other sheets"), in the same change, so one undo puts them back; the api shrinks them too, for writers that are not
  // an editor (and finds nothing left to do after this). Linear in the tab's formula references.
  private withReaders(
    edits: readonly { sheetId: string; write: SheetWrite }[],
  ): { sheetId: string; write: SheetWrite }[] {
    const out = [...edits];
    const named = new Set(edits.map((e) => e.sheetId));
    for (const { sheetId, write } of edits) {
      if (write.kind !== 'layout') continue;
      if (!write.changes.some((c) => c.k === 'deleteRows' || c.k === 'deleteCols')) continue;
      const target = this.entries.get(sheetId)?.view;
      if (!target) continue;
      for (const [id, entry] of this.entries) {
        if (named.has(id) || !this.inScope(entry.view, this.scopeOf(target.tabId))) continue;
        const cells = shrinkReadersOf(sheetId, target.layout, write.changes, entry.view.cells);
        if (cells.length) out.push({ sheetId: id, write: { kind: 'cells', cells } });
        // A Dropdown from a Range and a pivot table reading the sheet shrink with it (data-validation.md "Rules",
        // pivot-tables.md "The model").
        const changes = shrinkLayoutSourcesOf(
          sheetId,
          target.layout,
          write.changes,
          entry.view.layout,
        );
        if (changes.length) out.push({ sheetId: id, write: { kind: 'layout', changes } });
      }
    }
    return out;
  }

  // The undo of a change, as it lands on the sheets now: a deletion's undo puts back what it took into the layout
  // as it is (and as the undo's earlier writes to that sheet leave it), so links, drafts and merges made since stay.
  private undoWrites(inverses: readonly Inverse[]): { sheetId: string; write: SheetWrite }[] {
    const landing = new Map<string, SheetLayout>();
    return inverses.map(({ sheetId, write, before, applied }) => {
      const now = landing.get(sheetId) ?? this.entries.get(sheetId)?.view.layout;
      let out = write;
      if (before && applied?.kind === 'layout' && write.kind === 'layout' && now)
        out = { ...write, changes: inverseLayoutChanges(before, applied.changes, now) };
      if (now && out.kind === 'layout')
        landing.set(sheetId, out.changes.reduce(applyLayoutChange, now));
      return { sheetId, write: out };
    });
  }

  // Delete sheets with their elements: gone from the store now, kept as they were for Undo, and deleted by the api
  // once nothing in the document references them.
  release(sheetIds: readonly string[]): void {
    for (const id of sheetIds) {
      const entry = this.entries.get(id);
      if (!entry) continue;
      this.released.set(id, sheetToJson(entry.view));
      this.drop(id);
      this.enqueue(id, async () => {
        try {
          await this.api.deleteSheet(this.deps.scope, id, { whenUnreferenced: true });
        } catch (e) {
          // Already gone is what was wanted.
          if (!(e instanceof ApiError && e.code === 'sheet_not_found')) this.refused(e, id);
        }
      });
    }
    this.notify();
  }

  // A Sheet whose sheet this person deleted with it is back (Undo): make the sheet again as it was, under the next
  // free title if its own is taken now. False when there is nothing to put back. `opts` as a create's.
  restoreReleased(sheetId: string, opts: CreateOpts = {}): boolean {
    const json = this.released.get(sheetId);
    if (!json) return false;
    this.released.delete(sheetId);
    const title = uniqueSheetTitle(json.title, this.titlesOn(json.tabId));
    this.create(
      {
        id: json.id,
        tabId: json.tabId,
        title,
        layout: json.layout,
        cells: json.cells,
        restore: true,
      },
      { ...json, title },
      opts,
    );
    return true;
  }

  private enqueue(sheetId: string, task: () => Promise<void>): void {
    const prev = this.queues.get(sheetId) ?? Promise.resolve();
    const next = prev.then(task, task);
    this.queues.set(sheetId, next);
  }

  // Let pending sends finish (tests, and before a document copy reads the store).
  async settle(): Promise<void> {
    this.batch.flush();
    await Promise.all([...this.queues.values()]);
  }

  private async send(
    sheetId: string,
    wid: string,
    write: SheetWrite,
    flags: SendFlags,
    attempt = 0,
  ): Promise<void> {
    let answer: SheetWriteResponse;
    try {
      answer = await this.api.writeSheet(
        this.deps.scope,
        sheetId,
        { write, wid, ...flags },
        this.by(),
      );
    } catch (e) {
      // A dropped connection, a rate limit or a server error is not a refusal: the write stays pending (still seen,
      // and still ahead of this sheet's later writes) and goes again after a wait. Unless the room has meanwhile
      // confirmed it (the server stored it and only the answer was lost), or the sheet is gone.
      if (isTransientWriteError(e)) {
        debugLog('[sheets] sheets.write.retrying', { attempt, status: errorStatus(e) });
        this.waiting.set(wid, errorStatus(e) === 0 ? 'offline' : 'server');
        this.notify();
        await this.wait(Math.max(sheetWriteRetryMs(attempt), writesHeldForMs()));
        if (!this.entries.get(sheetId)?.pending.some((p) => p.wid === wid)) return;
        return this.send(sheetId, wid, write, flags, attempt + 1);
      }
      this.waiting.delete(wid);
      this.refused(e, sheetId);
      const entry = this.entries.get(sheetId);
      if (entry) entry.pending = entry.pending.filter((p) => p.wid !== wid);
      await this.refetchSheet(sheetId);
      return;
    }
    this.waiting.delete(wid);
    noteWritesTaken();
    this.landed(sheetId, wid, answer.rev, answer.applied);
  }

  // Our write as the server stored it, from the answer or the room, whichever comes first.
  private landed(
    sheetId: string,
    wid: string | undefined,
    rev: number,
    applied: SheetWrite,
    by?: SheetPerson,
    at?: number,
  ): void {
    const entry = this.entries.get(sheetId);
    if (!entry) return;
    if (rev <= entry.confirmed.rev) {
      if (wid) entry.pending = entry.pending.filter((p) => p.wid !== wid);
      // Nothing to draw, but the unsent writes and the save status moved.
      if (wid) this.notify();
      return;
    }
    const merged = mergeSheetChange(entry.confirmed, {
      rev,
      applied,
      at: at ?? Date.now(),
      by: by ?? this.by(),
    });
    if (merged.kind !== 'applied') {
      // A gap: someone else's writes came in between and their ops have not arrived; fetch the sheet.
      if (wid) entry.pending = entry.pending.filter((p) => p.wid !== wid);
      this.scheduleRefetch(sheetId);
      this.notify();
      return;
    }
    entry.confirmed = merged.sheet;
    if (wid) entry.pending = entry.pending.filter((p) => p.wid !== wid);
    const view = this.rebase(entry.confirmed, entry.pending);
    const layoutMoved = view.layout !== entry.view.layout || view.title !== entry.view.title;
    entry.view = view;
    this.workbookUpdate(view.tabId, sheetId, layoutMoved ? undefined : merged.touched);
    this.notify();
  }

  private refused(e: unknown, sheetId: string): void {
    const code = e instanceof ApiError ? e.code : null;
    debugLog('[sheets] sheets.write.failed', { error: code });
    this.deps.toast(sheetRefusalMessage(code, this.deps.oneWorkbook));
    if (code === 'sheet_not_found') {
      this.drop(sheetId);
      this.notify();
    }
  }

  // ---- The room ----------------------------------------------------------------------------------------

  receive(op: SheetsRoomOp): void {
    const entry = this.entries.get(op.sheetId);
    if (op.deleted) {
      if (entry) {
        this.drop(op.sheetId);
        this.notify();
      }
      return;
    }
    if (op.created) {
      if (!entry) this.fetchCreated(op.sheetId, op.tabId);
      return;
    }
    if (!entry) return;
    if (op.refetch || !op.applied) {
      if (op.wid) entry.pending = entry.pending.filter((p) => p.wid !== op.wid);
      this.scheduleRefetch(op.sheetId);
      return;
    }
    this.landed(op.sheetId, op.wid, op.rev, op.applied, op.by, op.at);
  }
}

const STORES = new Map<string, SheetStore>();

const NO_FUNCTIONS: readonly NamedFunction[] = [];

// Whether two lists of named functions are the same: each read afresh from the wire, so compared by what they hold.
function sameFunctions(a: readonly NamedFunction[], b: readonly NamedFunction[]): boolean {
  return a === b || JSON.stringify(a) === JSON.stringify(b);
}

// The store of a document, made on first use and kept for the session.
// The document's sheet store, as the sheets bridge describes it (a Sheet and a chart drawn from one share it).
export function sheetStoreOf(bridge: SheetsBridge): SheetStore {
  return sheetStoreFor({
    scope: bridge.scope,
    oneWorkbook: bridge.oneWorkbook,
    ...(bridge.iteration ? { iteration: bridge.iteration } : {}),
    ...(bridge.functions ? { functions: bridge.functions } : {}),
    ...(bridge.changeFunctions ? { changeFunctions: bridge.changeFunctions } : {}),
    ...(bridge.recalc ? { recalc: bridge.recalc } : {}),
    ...(bridge.importAccess !== undefined ? { importAccess: bridge.importAccess } : {}),
    ...(bridge.rangeSources ? { rangeSources: bridge.rangeSources } : {}),
    self: () => bridge.self,
    locale: bridge.locale,
    ...(bridge.timeZone ? { timeZone: bridge.timeZone } : {}),
    ...(bridge.meaning ? { meaning: bridge.meaning } : {}),
    pushUndo: bridge.pushUndo,
    toast: bridge.toast,
  });
}

export function sheetStoreFor(deps: SheetStoreDeps): SheetStore {
  const key = deps.scope.documentId;
  let store = STORES.get(key);
  if (!store) {
    store = new SheetStore(deps);
    STORES.set(key, store);
  } else {
    store.update(deps);
  }
  return store;
}

export function forgetSheetStores(): void {
  STORES.clear();
}
