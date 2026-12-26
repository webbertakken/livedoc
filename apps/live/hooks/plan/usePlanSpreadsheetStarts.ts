'use client';

// Plan's starts make a spreadsheet (docs/specs/029-sheets/plan-links.md "Starts and tours"): Start Planning's
// Spreadsheets, the palette's Sheet, the draw tool, a dropped file and a slot's New Spreadsheet all come here. The
// spreadsheet is made first; only then is it linked, one undo step, so a slot never names one that does not exist
// (D515). A second press while one is made does nothing. Undo takes the link back; the spreadsheet stays.
import { useCallback, useMemo, useRef } from 'react';
import { linkSpreadsheet, type Tab } from '@livedoc/document';
import { defaultCopyFolder } from '@livedoc/api-schema';
import { isSheetTemplateId } from '@livedoc/sheets';
import { debugLog } from '@/lib/debug-log';
import { track } from '@/lib/telemetry';
import { useLatest } from '@/hooks/ui/useLatest';
import { saveLocationBeside } from '@/lib/new-document/new-document-location';
import type { SaveLocationId } from '@/lib/save-locations';
import type { SpreadsheetPlace } from '@/lib/spreadsheet/create-spreadsheet';
import type { makeSpreadsheet, SpreadsheetStart } from '@/lib/spreadsheet/make-spreadsheet';
import { trackSpreadsheetMade, type MadeSpreadsheet } from '@/lib/spreadsheet/spreadsheet-made';
import { SPREADSHEET_LINK_LOST, startSpreadsheetName } from './spreadsheet-starts';

/**
 * What a spreadsheet is made from: a start (a sheet template's id, else blank) or a dropped file. A companion template's
 * (docs/specs/029-sheets/templates.md "A companion template in the editor and New Document") names it and keeps the
 * drawing open.
 */
export type PlanSpreadsheetFrom =
  { start?: string | undefined; name?: string; keepTab?: true } | { file: File };

export type PlanSpreadsheetStarts = {
  // Makes a spreadsheet and links it from the open tab: on a Dashboard in `slotId` (null or absent: the first empty
  // slot).
  make: (from: PlanSpreadsheetFrom, slotId?: string | null) => void;
};

// Ids made once per spreadsheet, so a commit's updater run twice makes the same rows, slots and tab.
function idPool(): () => () => string {
  const pool = Array.from({ length: 6 }, () => crypto.randomUUID());
  return () => {
    let i = 0;
    return () => pool[i++] ?? crypto.randomUUID();
  };
}

/** Where a spreadsheet made from Plan goes: the Plan document's folder when its owner keeps it, as a copy does. */
export function spreadsheetPlaceOf(
  source: Parameters<typeof defaultCopyFolder>[0],
): SpreadsheetPlace {
  const folderId = defaultCopyFolder(source);
  return folderId === null ? {} : { folderId };
}

// The maker loads with the engine only when a spreadsheet is made, so the editor's first load stays lean.
const makeOnDemand: typeof makeSpreadsheet = async (ownerId, request) =>
  (await import('@/lib/spreadsheet/make-spreadsheet')).makeSpreadsheet(ownerId, request);

const startOf = (from: PlanSpreadsheetFrom): SpreadsheetStart =>
  'file' in from
    ? { kind: 'file', file: from.file }
    : isSheetTemplateId(from.start)
      ? { kind: 'template', template: from.start }
      : { kind: 'blank' };

export function usePlanSpreadsheetStarts({
  activeId,
  blocked,
  tabs,
  commitTabs,
  ownerId,
  documentId,
  place,
  toast,
  openTab,
  markTabLoaded,
  make = makeOnDemand,
}: {
  activeId: string;
  // Someone who may not add tabs (a Participant, a Viewer, a locked tab): nothing is made.
  blocked: boolean;
  tabs: readonly Tab[];
  commitTabs: (map: (ts: Tab[]) => Tab[]) => void;
  ownerId: string;
  // The Plan document: its spreadsheet is stored with it, in This Browser too (docs/specs/006-document/offline-mode.md
  // "What is made from a document").
  documentId: string | null;
  place: SpreadsheetPlace;
  toast: (message: string) => void;
  openTab: (tabId: string) => void;
  // A new Dashboard tab is the editor's own, so its save with no elements is taken (X-Allow-Empty).
  markTabLoaded: (tabId: string) => void;
  // Injected by tests.
  make?: typeof makeSpreadsheet;
}): PlanSpreadsheetStarts {
  const latest = useLatest({
    activeId,
    blocked,
    tabs,
    ownerId,
    documentId,
    place,
    toast,
    openTab,
    markTabLoaded,
    make,
  });
  const making = useRef(false);

  const link = useCallback(
    (
      made: Extract<MadeSpreadsheet, { ok: true }>,
      at: { tabId: string; slotId: string | null },
      keepTab: boolean,
    ) => {
      const { tabs: now, toast: say, openTab: open, markTabLoaded: loaded } = latest.current;
      const ids = idPool();
      const linked = linkSpreadsheet(now, at, made, ids());
      if (!linked) {
        console.warn('[plan] spreadsheet.link_lost', { at: at.slotId ? 'slot' : 'tab' });
        say(SPREADSHEET_LINK_LOST);
        return;
      }
      commitTabs((ts) => linkSpreadsheet(ts, at, made, ids())?.tabs ?? ts);
      if (linked.open !== at.tabId) loaded(linked.open);
      if (linked.madeDashboard) track('Plan', 'Created', 'DashboardTab');
      else track('Plan', 'Changed', 'DashboardContent');
      debugLog('[plan] spreadsheet.linked', { dashboard: linked.madeDashboard });
      if (linked.open !== at.tabId && !keepTab) open(linked.open);
    },
    [commitTabs, latest],
  );

  const makeAndLink = useCallback<PlanSpreadsheetStarts['make']>(
    (from, slotId = null) => {
      if (making.current || latest.current.blocked) {
        debugLog('[plan] spreadsheet.make_ignored', {
          reason: making.current ? 'busy' : 'blocked',
        });
        return;
      }
      const {
        activeId: tabId,
        tabs: now,
        ownerId: owner,
        documentId: beside,
        place: filed,
        make: run,
      } = latest.current;
      const start = startOf(from);
      const tab = now.find((t) => t.id === tabId);
      const name =
        ('name' in from && from.name) ||
        startSpreadsheetName(tab, start.kind === 'template' ? start.template : undefined);
      const keepTab = 'keepTab' in from && !!from.keepTab;
      making.current = true;
      // A document with no id yet is on no server: what it makes stays here with it.
      void (beside ? saveLocationBeside(beside) : Promise.resolve<SaveLocationId>('browser'))
        .then((where) => run(owner, { start, name, place: filed, where }))
        .then((made) => {
          if (!made.ok) {
            latest.current.toast(made.message);
            return;
          }
          trackSpreadsheetMade(made);
          link(made, { tabId, slotId }, keepTab);
        })
        .finally(() => {
          making.current = false;
        });
    },
    [latest, link],
  );

  return useMemo(() => ({ make: makeAndLink }), [makeAndLink]);
}
