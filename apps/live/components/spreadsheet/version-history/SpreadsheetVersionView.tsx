'use client';

// A spreadsheet's version drawn in Version history (docs/specs/029-sheets/review.md "Version history"): the shown
// sheet as a read-only picture by the renderer every read-only sheet uses (sheet-picture.ts), with what the version
// changed tinted and outlined in its writers' colours when Show changes is on (D553), and the version's sheets as tabs
// under it, hidden ones too, a sheet holding a change marked with a dot; a sheet deleted for good since says so (D552).
// The keys between changes ring the next or previous one, in rows then columns, scrolled to the middle and said.
import { useEffect, useImperativeHandle, useMemo, useRef, useState, type Ref } from 'react';
import {
  sheetFromJson,
  workbookEngine,
  type SheetJson,
  type WorkbookRecord,
} from '@livedoc/sheets';
import { sheetPicture, sheetPictureSrc, type SheetPictureMark } from '../sheet-picture';

/** What a sheet deleted for good says (default copy, D552). */
export const VERSION_SHEET_GONE = 'This sheet was deleted for good and can’t be shown';
/** What a sheet tab holding a change adds to its name, after its dot (default copy, D553). */
export const VERSION_SHEET_CHANGED = ', changed';
/** Said when the keys find no change drawn (default copy, D553). */
export const NO_CHANGES_SHOWN = 'No changes shown';
/** Said as the keys go to a change: "Change 2 of 5, B4" (default copy, D553). */
export const changeSaid = (index: number, count: number, address: string): string =>
  `Change ${index + 1} of ${count}, ${address}`;

/** What the mode asks of the view: a step to the next or previous change. */
export type VersionViewControl = { readonly step: (forward: boolean) => void };

export function SpreadsheetVersionView({
  sheets,
  gone,
  record,
  changes,
  openTabId,
  control,
  onSay,
}: {
  /** The version's sheets in its tab order, laid as they were. */
  sheets: readonly SheetJson[];
  /** Its sheets deleted for good since: their ids and titles. */
  gone: readonly { id: string; title: string }[];
  record: WorkbookRecord;
  /** The cells it changed, by sheet, in their writers' colours; null when Show changes is off. */
  changes: ReadonlyMap<string, ReadonlyMap<string, string>> | null;
  /** The tab open in the editor: its sheet is shown first. */
  openTabId: string;
  control: Ref<VersionViewControl>;
  onSay: (said: string) => void;
}) {
  const tabs = useMemo(
    () => [
      ...sheets.map((s) => ({ id: s.id, title: s.title, gone: false })),
      ...gone.map((s) => ({ ...s, gone: true })),
    ],
    [sheets, gone],
  );
  const [shown, setShown] = useState<string | null>(null);
  const opened = sheets.find((s) => s.tabId === openTabId)?.id;
  const shownId = tabs.some((t) => t.id === shown) ? shown! : (opened ?? tabs[0]?.id ?? null);
  const wb = useMemo(() => workbookEngine(sheets.map(sheetFromJson), record), [sheets, record]);
  const sheet = sheets.find((s) => s.id === shownId) ?? null;
  const drawn = useMemo(
    () =>
      sheet ? sheetPicture(wb, sheet.id, sheet.title, changes?.get(sheet.id) ?? undefined) : null,
    [wb, sheet, changes],
  );
  const src = useMemo(() => (drawn ? sheetPictureSrc(drawn.svg) : null), [drawn]);
  // The change ringed, held with the drawing it is in: a sheet or version drawn afresh rings none.
  const [ringed, setRinged] = useState<{ of: unknown; index: number } | null>(null);
  const focus = ringed && ringed.of === drawn ? ringed.index : null;
  useImperativeHandle(
    control,
    () => ({
      step: (forward: boolean) => {
        const marks = drawn?.marks ?? [];
        if (marks.length === 0) return onSay(NO_CHANGES_SHOWN);
        const next =
          focus === null
            ? forward
              ? 0
              : marks.length - 1
            : (focus + (forward ? 1 : marks.length - 1)) % marks.length;
        setRinged({ of: drawn, index: next });
        onSay(changeSaid(next, marks.length, marks[next]!.address));
      },
    }),
    [drawn, focus, onSay],
  );

  const label = sheet ? `${sheet.title} · version` : '';
  return (
    <div className="flex h-full min-h-0 flex-col" data-spreadsheet-version>
      <div className="min-h-0 flex-1">
        {shownId && !sheet ? (
          <p className="p-6 text-body text-slate-600 dark:text-slate-300">{VERSION_SHEET_GONE}</p>
        ) : src ? (
          <PictureRegion
            src={src}
            label={label}
            ring={focus === null ? null : (drawn?.marks[focus] ?? null)}
          />
        ) : null}
      </div>
      <div
        role="tablist"
        aria-label="Sheets"
        className="flex shrink-0 gap-1 overflow-x-auto border-t border-slate-200 px-2 py-1 dark:border-slate-700"
      >
        {tabs.map((t) => {
          const changed = !t.gone && (changes?.get(t.id)?.size ?? 0) > 0;
          return (
            <button
              key={t.id}
              type="button"
              role="tab"
              aria-selected={t.id === shownId}
              onClick={() => setShown(t.id)}
              className={`flex items-center gap-2 rounded-control px-3 py-1 text-body focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500 ${
                t.id === shownId
                  ? 'bg-brand-50 font-medium text-brand-800 dark:bg-brand-900/40 dark:text-brand-100'
                  : 'text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800'
              } ${t.gone ? 'opacity-60' : ''}`}
            >
              {t.title}
              {changed ? (
                <>
                  <span
                    aria-hidden
                    className="inline-block h-1.5 w-1.5 rounded-full bg-brand-600 dark:bg-brand-300"
                  />
                  <span className="sr-only">{VERSION_SHEET_CHANGED}</span>
                </>
              ) : null}
            </button>
          );
        })}
      </div>
    </div>
  );
}

// The picture in a focusable region that scrolls, with the change gone to ringed and scrolled to the middle.
function PictureRegion({
  src,
  label,
  ring,
}: {
  src: string;
  label: string;
  ring: SheetPictureMark | null;
}) {
  const region = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    const el = region.current;
    if (!el || !ring) return;
    el.scrollTo?.({
      left: ring.x + ring.width / 2 - el.clientWidth / 2,
      top: ring.y + ring.height / 2 - el.clientHeight / 2,
      behavior: window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth',
    });
  }, [ring]);
  return (
    <div
      ref={region}
      role="region"
      aria-label={label}
      tabIndex={0}
      className="h-full w-full overflow-auto overscroll-contain focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-brand-500"
    >
      <div className="relative w-max">
        <img src={src} alt={label} draggable={false} className="block max-w-none select-none" />
        {ring ? (
          <div
            data-change-ring
            aria-hidden
            className="pointer-events-none absolute rounded-control ring-2 ring-brand-600 ring-offset-2 dark:ring-brand-300"
            style={{ left: ring.x, top: ring.y, width: ring.width, height: ring.height }}
          />
        ) : null}
      </div>
    </div>
  );
}
