// What a spreadsheet notification email says to one person (docs/specs/029-sheets/settings.md "Notification rules",
// What each rule hears, The email): a line per writer in the order they first wrote, a form's responses on its own
// line, never the person's own writes, only a tab-scoped link's sheet. Pure: the room reads the writes, this decides.
import { SHEET_NOTICE_LINES_MAX, SHEET_NOTICE_SHEETS_NAMED } from '@livedoc/sheets';

/** A form's response is written by the form itself, under a key of its own (forms/respond.ts `formPerson`). */
export const FORM_WRITER_PREFIX = 'form:';

/** One writer's writes in a notice window, as the history holds them. */
export type WriterActivity = {
  /** The writer's key; null where the history names no writer. */
  readonly key: string | null;
  readonly name: string | null;
  /** Their first write's seq: the lines' order. */
  readonly first: number;
  readonly writes: number;
  /** Cells changed, by sheet. */
  readonly cells: ReadonlyMap<string, number>;
  /** Sheets whose layout, order or title changed, or that were added or deleted. */
  readonly sheets: ReadonlySet<string>;
  /** Whether the spreadsheet's settings or named functions changed. */
  readonly workbook: boolean;
};

/** The spreadsheet's sheets now, by id: a sheet gone for good is absent. */
export type SheetNames = ReadonlyMap<string, { readonly title: string; readonly tabId: string }>;

/** Who is told, and what they asked to hear. */
export type NoticeReader = {
  /** The keys the person writes under: never told their own. */
  readonly ownKeys: ReadonlySet<string>;
  readonly changes: boolean;
  readonly form: boolean;
  /** The one tab a tab-scoped link opens; null for every tab. */
  readonly scopeTabId: string | null;
};

/** A sheet by its title now; null for one gone for good. */
type SheetTitle = string | null;

export type NoticeLine =
  | {
      readonly kind: 'change';
      readonly name: string;
      readonly cells: number;
      readonly sheets: readonly SheetTitle[];
      readonly moreSheets: number;
      readonly workbook: boolean;
    }
  | {
      readonly kind: 'form';
      readonly name: string;
      readonly responses: number;
      readonly sheets: readonly SheetTitle[];
      readonly moreSheets: number;
    };

const SOMEONE = 'Someone';

/** The sheets a writer touched within the reader's reach, busiest first, at most SHEET_NOTICE_SHEETS_NAMED named. */
function touched(activity: WriterActivity, sheets: SheetNames, scopeTabId: string | null) {
  const inScope = (id: string) => scopeTabId === null || sheets.get(id)?.tabId === scopeTabId;
  const weight = new Map<string, number>();
  for (const [id, n] of activity.cells) if (inScope(id)) weight.set(id, n);
  for (const id of activity.sheets) if (inScope(id) && !weight.has(id)) weight.set(id, 0);
  const ordered = [...weight].sort(
    ([a, n], [b, m]) =>
      m - n || (sheets.get(a)?.title ?? '').localeCompare(sheets.get(b)?.title ?? ''),
  );
  return {
    cells: ordered.reduce((sum, [, n]) => sum + n, 0),
    count: ordered.length,
    named: ordered.slice(0, SHEET_NOTICE_SHEETS_NAMED).map(([id]) => sheets.get(id)?.title ?? null),
    more: Math.max(0, ordered.length - SHEET_NOTICE_SHEETS_NAMED),
  };
}

function lineOf(
  activity: WriterActivity,
  reader: NoticeReader,
  sheets: SheetNames,
): NoticeLine | null {
  if (activity.key !== null && reader.ownKeys.has(activity.key)) return null;
  const isForm = activity.key?.startsWith(FORM_WRITER_PREFIX) ?? false;
  if (isForm ? !reader.form && !reader.changes : !reader.changes) return null;
  const where = touched(activity, sheets, reader.scopeTabId);
  const name = activity.name ?? SOMEONE;
  if (isForm)
    return where.count === 0
      ? null
      : {
          kind: 'form',
          name,
          responses: activity.writes,
          sheets: where.named,
          moreSheets: where.more,
        };
  const workbook = activity.workbook && reader.scopeTabId === null;
  if (where.count === 0 && !workbook) return null;
  return {
    kind: 'change',
    name,
    cells: where.cells,
    sheets: where.named,
    moreSheets: where.more,
    workbook,
  };
}

/** The lines one person is told of a notice window's writes, capped at SHEET_NOTICE_LINES_MAX, and how many more. */
export function noticeLines(
  reader: NoticeReader,
  activity: readonly WriterActivity[],
  sheets: SheetNames,
): { lines: NoticeLine[]; more: number } {
  const all = [...activity]
    .sort((a, b) => a.first - b.first)
    .flatMap((a) => lineOf(a, reader, sheets) ?? []);
  return {
    lines: all.slice(0, SHEET_NOTICE_LINES_MAX),
    more: Math.max(0, all.length - SHEET_NOTICE_LINES_MAX),
  };
}
