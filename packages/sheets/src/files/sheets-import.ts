// A file's sheets brought into a spreadsheet by File › Import (docs/specs/029-sheets/files-and-print.md "Import", D591,
// D592), and by a repository sync's file (docs/specs/027-repositories/native-files.md "A spreadsheet"): after the open
// sheet (Insert New Sheet(s)), or in place of every sheet (Replace Spreadsheet). Where the changes land is a port:
// the sheet bar's backend in the editor, the api in the command line.
// Each is a list of the sheet bar's own changes, run in order, so the change is one undo step: Undo runs their inverses
// backwards, Redo runs them again with every sheet put back under its ids. A change refused part-way takes back those
// already made, and the refusal is thrown. Where each sheet lands is worked out against the tabs as these changes leave
// them, never the room's tab list, which may not have caught up yet.
import { SheetName } from '../workbook/sheet-name';
import { landingAfter, tabsWithInserted } from '../workbook/tab-places';
import type { SheetFromFile } from './workbook-file';

/** A sheet tab's ids. */
export type SheetIds = { tabId: string; sheetId: string };

/**
 * A sheet tab put in or taken out: `after` the tab it follows (null: first), `restore` a kept sheet put back, `seed` a
 * new sheet born with its layout and cells.
 */
export type SheetImportEntry = SheetIds & {
  name: string;
  after: string | null;
  restore?: true;
  seed?: SheetFromFile;
};

/** Where the changes land; each resolves once made, and rejects with the refusal when it is not. */
export type SheetImportBackend = {
  put: (entry: SheetImportEntry) => Promise<void>;
  take: (entry: SheetIds) => Promise<void>;
  // A sheet and its tab named, never a step of its own (D592).
  rename: (entry: SheetIds & { name: string }) => Promise<void>;
};

/** A sheet tab as these changes put it in or take it out: its ids, name, and the tabs that were before it. */
type Placed = SheetIds & { name: string; earlier: string[]; seed?: SheetFromFile };

type Op =
  | { k: 'put'; p: Placed }
  | { k: 'take'; p: Placed }
  | { k: 'rename'; p: Placed; from: string; to: string }
  // The sheet opened once the page holds it (its inverse opens the one that was open).
  | { k: 'open'; p: Placed; back: Placed | null };

export type SheetImportDeps = {
  tabs: () => readonly { id: string; name: string }[];
  openTabId: () => string;
  // The sheet on a tab, as the store holds it.
  sheetOf: (tabId: string) => { id: string } | undefined;
  backend: () => SheetImportBackend;
  newIds: () => SheetIds;
  /**
   * Where a sheet opens (an editor's page): the first sheet put in is opened before the open one goes, loaded first so
   * it opens without waiting on the room (sheet-store.md "Live for everyone"); absent where nothing is open.
   */
  show?: { fetchSheet: (sheetId: string) => Promise<void>; open: (tabId: string) => void };
  // An undo or a redo refused: said, never a step of its own; logged where none says it (nothing undoes there).
  refused?: (change: string, error: unknown) => void;
  // Each decision point, as `[workbook] import ...` with its facts.
  log: (line: string, facts: Record<string, unknown>) => void;
};

/** The sheets placed, and the change's undo and redo, each settled once it has run (a refusal said, never thrown). */
export type SheetsImported = { placed: SheetIds[]; step: ImportStep };

export type ImportStep = { undo: () => Promise<void>; redo: () => Promise<void> };

// How long a sheet opened waits for its tab to reach the page's tab list, the room's word, before the open sheet
// goes: taken first, the page would hold no tab it knows. Safe range 1,000..10,000 ms, polled every 50 ms.
const TAB_LISTED_WAIT_MS = 5_000;
const TAB_LISTED_POLL_MS = 50;

async function listed(deps: SheetImportDeps, tabId: string): Promise<void> {
  for (let waited = 0; waited < TAB_LISTED_WAIT_MS; waited += TAB_LISTED_POLL_MS) {
    if (deps.tabs().some((t) => t.id === tabId)) return;
    await new Promise((resolve) => setTimeout(resolve, TAB_LISTED_POLL_MS));
  }
  deps.log('[workbook] import tab not listed', { tabId, waited: TAB_LISTED_WAIT_MS });
}

const same = (a: string, b: string) => a.toLocaleLowerCase('en') === b.toLocaleLowerCase('en');

// The inverse of a change: a put taken back, a take put back (under its ids), a rename named back.
function inverse(op: Op): Op {
  if (op.k === 'put') return { k: 'take', p: op.p };
  if (op.k === 'take') return { k: 'put', p: op.p };
  if (op.k === 'open') return op.back ? { k: 'open', p: op.back, back: op.p } : op;
  return { k: 'rename', p: op.p, from: op.to, to: op.from };
}

/**
 * Runs `ops` against the tabs `order` names (changed as they run); `fresh` puts a seeded sheet new, else every put
 * restores a kept one. Throws the first refusal after taking back what it made.
 */
async function run(
  deps: SheetImportDeps,
  ops: readonly Op[],
  fresh: boolean,
  change: string,
  onProgress: (share: number) => void = () => {},
) {
  let order = deps.tabs().map((t) => ({ id: t.id }));
  const done: Op[] = [];
  const apply = async (op: Op, restore: boolean) => {
    const backend = deps.backend();
    const { tabId, sheetId, name, earlier, seed } = op.p;
    if (op.k === 'open') {
      if (!deps.show) return;
      await deps.show.fetchSheet(sheetId);
      await listed(deps, tabId);
      deps.show.open(tabId);
    } else if (op.k === 'take') {
      await backend.take({ tabId, sheetId });
      order = order.filter((t) => t.id !== tabId);
    } else if (op.k === 'rename') {
      await backend.rename({ tabId, sheetId, name: op.to });
    } else {
      const after = landingAfter(order, earlier);
      await backend.put({
        tabId,
        sheetId,
        name,
        after,
        ...(restore ? { restore: true as const } : seed ? { seed } : {}),
      });
      order = tabsWithInserted(order, { id: tabId }, after);
    }
  };
  for (const op of ops) {
    try {
      await apply(op, !fresh || op.k !== 'put' || !op.p.seed);
    } catch (error) {
      deps.log('[workbook] import rolled back', { change, done: done.length });
      for (const back of done.reverse().map(inverse))
        await apply(back, true).catch((e: unknown) => {
          deps.log('[workbook] import not rolled back', { change, error: String(e) });
        });
      throw error;
    }
    done.push(op);
    deps.log('[workbook] import change', { change, k: op.k, tabId: op.p.tabId });
    onProgress(done.length / ops.length);
  }
}

/**
 * The file's `sheets` (named as they should be) after the open tab, or in place of every tab when `replacing`; one
 * undo step, returned for the caller to push with its own (a format converted, run after it), never pushed here.
 */
export async function importSheets(
  deps: SheetImportDeps,
  sheets: readonly SheetFromFile[],
  replacing: boolean,
  onProgress: (share: number) => void = () => {},
): Promise<SheetsImported> {
  const tabs = deps.tabs();
  const ids = tabs.map((t) => t.id);
  const open = Math.max(0, ids.indexOf(deps.openTabId()));
  const before = replacing ? ids : ids.slice(0, open + 1);
  // Each keeps the id the file read gave it, which its other sheets' formulas name it by.
  const made: Placed[] = sheets.map((seed) => ({
    tabId: deps.newIds().tabId,
    sheetId: seed.id,
    name: seed.title,
    earlier: [...before],
    seed,
  }));
  // Each lands after the one before it.
  made.forEach((p, i) => p.earlier.push(...made.slice(0, i).map((m) => m.tabId)));
  const ops: Op[] = [];
  let keep: { tab: (typeof tabs)[number]; p: Placed } | null = null;
  if (replacing) {
    // The open sheet stays until the file's are in, so the spreadsheet is never without a sheet; named out of the
    // way first when a file sheet takes its name (D592).
    const old = tabs.flatMap((tab, i) => {
      const sheet = deps.sheetOf(tab.id);
      return sheet
        ? [
            {
              tab,
              p: { tabId: tab.id, sheetId: sheet.id, name: tab.name, earlier: ids.slice(0, i) },
            },
          ]
        : [];
    });
    keep = old.find((o) => o.tab.id === ids[open]) ?? old[0] ?? null;
    for (const o of old) if (o !== keep) ops.push({ k: 'take', p: o.p });
    if (keep && made.some((p) => same(p.name, keep!.p.name))) {
      const aside = SheetName.fit(keep.p.name, [...made.map((p) => p.name), keep.p.name]);
      ops.push({ k: 'rename', p: keep.p, from: keep.p.name, to: aside });
    }
  }
  for (const p of made) ops.push({ k: 'put', p });
  // The first opened before the open sheet goes, so the page never shows a sheet that is gone.
  const openNow = deps.openTabId();
  const openSheet = deps.sheetOf(openNow);
  const wasOpen: Placed | null = keep
    ? keep.p
    : openSheet
      ? { tabId: openNow, sheetId: openSheet.id, name: '', earlier: [] }
      : null;
  if (made[0]) ops.push({ k: 'open', p: made[0], back: wasOpen });
  if (keep) ops.push({ k: 'take', p: keep.p });
  const change = replacing ? 'ReplaceSpreadsheet' : 'InsertSheets';
  await run(deps, ops, true, change, onProgress);
  deps.log(`[workbook] import ${change}`, { sheets: made.length, ops: ops.length });
  const back = [...ops].reverse().map(inverse);
  const refused =
    deps.refused ??
    ((what: string, e: unknown) =>
      deps.log('[workbook] import step refused', { change: what, error: String(e) }));
  return {
    placed: made.map(({ tabId, sheetId }) => ({ tabId, sheetId })),
    step: {
      undo: () =>
        run(deps, back, false, `undo ${change}`).catch((e: unknown) => refused(change, e)),
      redo: () => run(deps, ops, false, `redo ${change}`).catch((e: unknown) => refused(change, e)),
    },
  };
}
