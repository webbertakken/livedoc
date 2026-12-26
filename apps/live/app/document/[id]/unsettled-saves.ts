import type { Tab } from '@livedoc/document';
import { computeTabSaveDiff, type TabSaveDiff } from './editor-page-helpers';
import { baselineAfterSave, type RemoteOpJournal } from './save-baseline';

// What the server may hold that the save baseline does not say (docs/specs/012-collaboration/collab-race-hardening.md
// "Undone while its save is on the wire").
//
// The baseline moves once a whole save has landed. What a save on the wire sent, and what a failed one may have
// landed in part, is known here alone: against the baseline, an edit undone meanwhile is no difference at all, so
// nothing was sent and the server kept what the person had taken back.

/** A save on the wire. */
export type SentSave = {
  // Its place among this editor's saves, the first being 1.
  readonly gen: number;
  // Its snapshot, and the journal's mark at it (save-baseline.ts).
  readonly tabs: Tab[];
  readonly name: string;
  readonly mark: number;
  // The tabs it writes or deletes, and whether it writes the document's name and tab order.
  readonly tabIds: ReadonlySet<string>;
  readonly meta: boolean;
};

export type UnsettledSaves = {
  readonly sent: Set<SentSave>;
  // Tabs whose copy on the server may not be the baseline's: a failed save sent them, or a peer changed them while a
  // save wrote them. Each with the last save that left it in doubt, until one as late that writes it lands.
  readonly doubtfulTabs: Map<string, number>;
  // A tab in doubt as a failed save last sent it: the baseline may not have it at all.
  readonly doubtfulCopies: Map<string, Tab>;
  // The same for the document's name and tab order; 0 while they are not in doubt.
  doubtfulMeta: number;
};

/** The document as this render has it. */
export type OnScreen = {
  readonly tabs: Tab[];
  readonly name: string;
  readonly loadedTabIds: ReadonlySet<string>;
};

export function createUnsettledSaves(): UnsettledSaves {
  return { sent: new Set(), doubtfulTabs: new Map(), doubtfulCopies: new Map(), doubtfulMeta: 0 };
}

/** A save landed: what it wrote is in doubt no longer, unless a later save failed meanwhile. */
export function noteSaveLanded(unsettled: UnsettledSaves, save: SentSave): void {
  for (const id of save.tabIds) {
    if ((unsettled.doubtfulTabs.get(id) ?? 0) > save.gen) continue;
    unsettled.doubtfulTabs.delete(id);
    unsettled.doubtfulCopies.delete(id);
  }
  if (save.meta && unsettled.doubtfulMeta <= save.gen) unsettled.doubtfulMeta = 0;
}

/** A save failed: any of its writes may have landed all the same. */
export function noteSaveFailed(unsettled: UnsettledSaves, save: SentSave): void {
  noteTabsInDoubt(unsettled, save.gen, save.tabIds);
  for (const t of save.tabs) if (save.tabIds.has(t.id)) unsettled.doubtfulCopies.set(t.id, t);
  if (save.meta) unsettled.doubtfulMeta = Math.max(unsettled.doubtfulMeta, save.gen);
}

/** The save `gen` leaves these tabs in doubt. */
export function noteTabsInDoubt(
  unsettled: UnsettledSaves,
  gen: number,
  tabIds: Iterable<string>,
): void {
  for (const id of tabIds) {
    unsettled.doubtfulTabs.set(id, Math.max(unsettled.doubtfulTabs.get(id) ?? 0, gen));
  }
}

/** Whether something a save on the wire writes has changed here since: the next save goes once that one settles. A tab
 *  deleted since is in the tab order it wrote, or else its delete queues behind the write (tab-save-queue.ts). */
export function changedSinceSent(
  unsettled: UnsettledSaves,
  journal: RemoteOpJournal,
  screen: OnScreen,
): boolean {
  return [...unsettled.sent].some((save) => {
    const since = changesSince(save, journal, screen);
    return (
      (save.meta && (since.orderChanged || since.nameChanged)) ||
      since.changedTabs.some((t) => save.tabIds.has(t.id))
    );
  });
}

/** What the server has not got, or may have otherwise than it is on screen. */
export function unsavedChanges(
  baseline: { readonly tabs: Tab[]; readonly name: string },
  unsettled: UnsettledSaves,
  journal: RemoteOpJournal,
  screen: OnScreen,
): TabSaveDiff {
  const diffs = [
    computeTabSaveDiff(baseline.tabs, screen.tabs, baseline.name, screen.name, screen.loadedTabIds),
    ...[...unsettled.sent].map((save) => changesSince(save, journal, screen)),
  ];
  const onScreen = new Set(screen.tabs.map((t) => t.id));
  const doubtful = [...unsettled.doubtfulTabs.keys()];
  const changed = new Set([
    ...diffs.flatMap((d) => d.changedTabs.map((t) => t.id)),
    ...doubtful.filter((id) => screen.loadedTabIds.has(id)),
  ]);
  const changedTabs = screen.tabs.filter((t) => changed.has(t.id));
  const deletedIds = [
    ...new Set([
      ...diffs.flatMap((d) => d.deletedIds),
      ...doubtful.filter((id) => !onScreen.has(id)),
    ]),
  ];
  const orderChanged = unsettled.doubtfulMeta > 0 || diffs.some((d) => d.orderChanged);
  const nameChanged = diffs.some((d) => d.nameChanged);
  return {
    changedTabs,
    deletedIds,
    orderChanged,
    nameChanged,
    hasChanges: changedTabs.length > 0 || deletedIds.length > 0 || orderChanged || nameChanged,
  };
}

// What differs from the baseline the save leaves behind if it lands, peers' changes since its snapshot included.
function changesSince(save: SentSave, journal: RemoteOpJournal, screen: OnScreen): TabSaveDiff {
  const landed = baselineAfterSave(journal, save.mark, save.tabs, save.name);
  return computeTabSaveDiff(
    landed.tabs,
    screen.tabs,
    landed.name,
    screen.name,
    screen.loadedTabIds,
  );
}
