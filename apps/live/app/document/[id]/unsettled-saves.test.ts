import { describe, expect, it } from 'vitest';
import type { Tab } from '@livedoc/document';
import { createRemoteOpJournal } from './save-baseline';
import {
  changedSinceSent,
  createUnsettledSaves,
  noteSaveFailed,
  noteSaveLanded,
  unsavedChanges,
  type SentSave,
} from './unsettled-saves';

// docs/specs/012-collaboration/collab-race-hardening.md "Undone while its save is on the wire".
const tab = (id: string, name = id): Tab => ({ id, name, elements: [] });
const save = (gen: number, tabs: Tab[], tabIds: string[], meta = false): SentSave => ({
  gen,
  tabs,
  name: 'D',
  mark: 0,
  tabIds: new Set(tabIds),
  meta,
});
const journal = createRemoteOpJournal();
const screen = (tabs: Tab[], name = 'D') => ({
  tabs,
  name,
  loadedTabIds: new Set(['a', 'b']),
});

describe('what a failed save left in doubt', () => {
  const unsaved = (unsettled: ReturnType<typeof createUnsettledSaves>, tabs: Tab[]) =>
    unsavedChanges({ tabs, name: 'D' }, unsettled, journal, screen(tabs));

  it('is written again where it is on screen, and deleted where it is not', () => {
    const unsettled = createUnsettledSaves();
    noteSaveFailed(unsettled, save(1, [tab('a'), tab('b')], ['a', 'b'], true));
    expect(unsaved(unsettled, [tab('a')])).toMatchObject({
      changedTabs: [tab('a')],
      deletedIds: ['b'],
      orderChanged: true,
    });
  });

  it('is never written from a tab whose content has not loaded', () => {
    const unsettled = createUnsettledSaves();
    noteSaveFailed(unsettled, save(1, [tab('c')], ['c']));
    expect(unsaved(unsettled, [tab('c')]).hasChanges).toBe(false);
  });

  it('stays in doubt when an older save lands after it, and not when a newer one does', () => {
    const unsettled = createUnsettledSaves();
    noteSaveFailed(unsettled, save(2, [tab('a')], ['a'], true));
    noteSaveLanded(unsettled, save(1, [tab('a')], ['a'], true));
    expect(unsaved(unsettled, [tab('a')])).toMatchObject({
      changedTabs: [tab('a')],
      orderChanged: true,
    });
    noteSaveLanded(unsettled, save(3, [tab('a')], ['a'], true));
    expect(unsaved(unsettled, [tab('a')]).hasChanges).toBe(false);
  });

  it('is as late as the last save that failed, whichever fails first', () => {
    const unsettled = createUnsettledSaves();
    noteSaveFailed(unsettled, save(3, [tab('a')], ['a'], true));
    noteSaveFailed(unsettled, save(1, [tab('a')], ['a'], true));
    noteSaveLanded(unsettled, save(2, [tab('a')], ['a'], true));
    expect(unsaved(unsettled, [tab('a')])).toMatchObject({
      changedTabs: [tab('a')],
      orderChanged: true,
    });
  });
});

describe('changedSinceSent', () => {
  const sent = [tab('a', 'sent'), tab('b')];
  const waits = (now: Tab[], meta: boolean, name = 'D') => {
    const unsettled = createUnsettledSaves();
    unsettled.sent.add(save(1, sent, ['a'], meta));
    return changedSinceSent(unsettled, journal, screen(now, name));
  };

  it('waits for a save whose tab, name or order has changed since', () => {
    expect(waits([tab('a', 'again'), tab('b')], false)).toBe(true);
    expect(waits([tab('b'), tab('a', 'sent')], true)).toBe(true);
    expect(waits(sent, true, 'Renamed')).toBe(true);
  });

  it('goes at once where the save on the wire writes none of what changed', () => {
    expect(waits([tab('a', 'sent'), tab('b', 'edited')], true)).toBe(false);
    expect(waits([tab('b'), tab('a', 'sent')], false)).toBe(false);
    expect(waits(sent, false, 'Renamed')).toBe(false);
  });
});
