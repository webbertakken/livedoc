// Home's pure view model (docs/specs/013-workspace/explorer-home.md;
// docs/specs/013-workspace/explorer-home.md): Jump Back In's Within reach set and
// its phone order, which day heads which Recent Activity entries, and when the strip fades.

import {
  HOME_PHONE_PER_GROUP,
  HOME_WITHIN_REACH_PER_GROUP,
  windowStartOf,
  utcDay,
  withinReach,
  type HomeDocument,
  type HomeGroup,
  type HomeJumpBackInItem,
  type WithinReach,
} from '@livedoc/api-schema';
import { dateKey, formatDay } from '@livedoc/ui';
import { documentGlyphOf } from '@/lib/document-glyph';
import type { LocalOpenDocument } from '@/lib/offline/offline-opens';

/** One document of Jump Back In: a server document or one stored only in this browser. */
export type JumpBackInItem = {
  documentId: string;
  name: string;
  href: string;
  savedAt: number;
  empty: boolean;
  /** A spreadsheet: its thumbnail's placeholder is a grid (lib/document-glyph.ts). */
  spreadsheet?: true;
  /** Authorises a shared document's thumbnail. */
  shareCode: string | null;
  /** Use days in the window: the most-used measure. */
  useDays: number;
  /** The later of the last open and the last edit: the recent measure. */
  lastUsedAt: number;
  /** Stored only in this browser: carries the This Browser pill. */
  localOnly: boolean;
};

/** Which half of the set an item came from; never shown, only tracked. */
export type JumpBackInGroup = 'mostUsed' | 'recent';

export type JumpBackInSet = WithinReach<JumpBackInItem>;

/** Within reach's measures of a Jump Back In document. */
const measure = (d: JumpBackInItem) => ({ uses: d.useDays, lastUsedAt: d.lastUsedAt });

/** Where activating a document goes: a shared one through its link, the rest on their path. */
export function homeDocumentHref(doc: Pick<HomeDocument, 'documentId' | 'via' | 'shareCode'>) {
  const path = `/document/${encodeURIComponent(doc.documentId)}`;
  return doc.via === 'shared' && doc.shareCode
    ? `${path}?s=${encodeURIComponent(doc.shareCode)}`
    : path;
}

/** Jump Back In: the server's set and this browser's opened local documents, allocated as one
 *  Within reach set. Sorted by id first: the stable order the merge property needs. */
export function jumpBackInSet(
  server: readonly HomeJumpBackInItem[],
  local: readonly LocalOpenDocument[],
  now: number,
  n = HOME_WITHIN_REACH_PER_GROUP,
): JumpBackInSet {
  const from = utcDay(windowStartOf(now));
  const items: JumpBackInItem[] = [
    ...server.map((d) => ({
      documentId: d.documentId,
      name: d.name,
      href: homeDocumentHref(d),
      savedAt: d.savedAt,
      empty: d.empty,
      ...(d.spreadsheet ? { spreadsheet: true as const } : {}),
      shareCode: d.via === 'shared' ? d.shareCode : null,
      useDays: d.useDays,
      lastUsedAt: d.lastUsedAt,
      localOnly: false,
    })),
    ...local.map(({ document, opens }) => ({
      documentId: document.id,
      name: document.name,
      href: `/document/${encodeURIComponent(document.id)}`,
      savedAt: document.savedAt,
      empty: document.empty,
      ...(documentGlyphOf(document) === 'spreadsheet' ? { spreadsheet: true as const } : {}),
      shareCode: null,
      useDays: opens.days.filter((d) => d >= from).length,
      // Only the person edits a document stored here, so its save is their last edit.
      lastUsedAt: Math.max(opens.lastOpenedAt, document.savedAt),
      localOnly: true,
    })),
  ];
  items.sort((a, b) => (a.documentId < b.documentId ? -1 : a.documentId > b.documentId ? 1 : 0));
  return withinReach(items, n, measure);
}

/** The editor pane's Jump Back In: the set as one list, most used then recent, each document once, less the
 *  document already open (it is on screen, so offering it again is noise), cut to `n`. */
export function paneJumpBackIn(
  set: JumpBackInSet,
  openDocumentId: string | null,
  n: number,
): JumpBackInItem[] {
  const seen = new Set<string>(openDocumentId ? [openDocumentId] : []);
  return [...set.mostUsed, ...set.recent]
    .filter((d) => (seen.has(d.documentId) ? false : (seen.add(d.documentId), true)))
    .slice(0, n);
}

/** The phone's strip: the set's own Within reach set of 4 (its 4 most used and 4 most recent, which the set of 8
 *  holds by the merge property), most used and recent alternating; the rest of the longer group after. */
export function phoneOrder(set: JumpBackInSet): { item: JumpBackInItem; group: JumpBackInGroup }[] {
  const items = [...set.mostUsed, ...set.recent].sort((a, b) =>
    a.documentId < b.documentId ? -1 : a.documentId > b.documentId ? 1 : 0,
  );
  const four = withinReach(items, HOME_PHONE_PER_GROUP, measure);
  const out: { item: JumpBackInItem; group: JumpBackInGroup }[] = [];
  const length = Math.max(four.mostUsed.length, four.recent.length);
  for (let i = 0; i < length; i += 1) {
    const used = four.mostUsed[i];
    const recent = four.recent[i];
    if (used) out.push({ item: used, group: 'mostUsed' });
    if (recent) out.push({ item: recent, group: 'recent' });
  }
  return out;
}

function previousDay(now: number): string {
  const d = new Date(now);
  d.setDate(d.getDate() - 1);
  return dateKey(d.getTime());
}

/** A local day's heading: Today, Yesterday, then the date, with its year when not this one. */
export function dayHeading(day: string, now: number): string {
  if (day === dateKey(now)) return 'Today';
  if (day === previousDay(now)) return 'Yesterday';
  const { label, year } = formatDay(day);
  return year && year !== String(new Date(now).getFullYear()) ? `${label} ${year}` : label;
}

/** Recent Activity under its day headings, in the order the api sent the groups. */
export function groupsByDay(
  groups: readonly HomeGroup[],
  now: number,
): { day: string; label: string; groups: HomeGroup[] }[] {
  const days: { day: string; label: string; groups: HomeGroup[] }[] = [];
  for (const group of groups) {
    let day = days.find((d) => d.day === group.day);
    if (!day) {
      day = { day: group.day, label: dayHeading(group.day, now), groups: [] };
      days.push(day);
    }
    day.groups.push(group);
  }
  return days;
}

/** When a group is new to the reader: its latest action by someone else, as the reader's own is never new to them
 *  (explorer-home.md "Unread"); null when only the reader acted. */
export function latestByOthersAt(group: Pick<HomeGroup, 'actions' | 'people'>): number | null {
  const you = new Set(group.people.filter((p) => p.you).map((p) => p.id));
  return group.actions.find((a) => !you.has(a.personId))?.occurredAt ?? null;
}

/** Sub-pixel scroll widths leave the end a fraction short. */
const STRIP_FADE_EPSILON_PX = 1;

/** The strip's trailing fade shows while more lies to the right. */
export function stripFade(box: { scrollLeft: number; clientWidth: number; scrollWidth: number }) {
  return box.scrollLeft + box.clientWidth < box.scrollWidth - STRIP_FADE_EPSILON_PX;
}
