// @vitest-environment jsdom
// docs/specs/029-sheets/plan-links.md "Starts and tours": the spreadsheet is made first, then linked in one step; a
// failure changes nothing and says so; a second press while one is made does nothing; an Editor's alone; undo takes
// the link back and never the spreadsheet (nothing here deletes one).
import { act, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { readDashboard, type Tab } from '@livedoc/document';
import { track } from '@/lib/telemetry';
import type { makeSpreadsheet } from '@/lib/spreadsheet/make-spreadsheet';
import type { MadeSpreadsheet } from '@/lib/spreadsheet/spreadsheet-made';
import { usePlanSpreadsheetStarts } from './usePlanSpreadsheetStarts';
import { SPREADSHEET_LINK_LOST } from './spreadsheet-starts';

vi.mock('@/lib/telemetry', () => ({ track: vi.fn() }));

afterEach(() => vi.clearAllMocks());

const settle = () => act(() => new Promise((r) => setTimeout(r, 0)));

function setup(opts: { made?: MadeSpreadsheet; blocked?: boolean; tabs?: Tab[] } = {}) {
  let tabs: Tab[] = opts.tabs ?? [{ id: 't1', name: 'Tab 2', elements: [] }];
  const commits: Tab[][] = [];
  const make = vi.fn<typeof makeSpreadsheet>(
    async () =>
      opts.made ?? {
        ok: true as const,
        documentId: 'doc-s',
        name: 'Budget',
        from: 'Template' as const,
      },
  );
  const toast = vi.fn();
  const openTab = vi.fn();
  const markTabLoaded = vi.fn();
  const { result } = renderHook(() =>
    usePlanSpreadsheetStarts({
      activeId: 't1',
      blocked: opts.blocked ?? false,
      tabs,
      commitTabs: (map) => {
        // Run twice, as React may: the same ids each time.
        const once = map(tabs);
        expect(map(tabs)).toEqual(once);
        tabs = once;
        commits.push(tabs);
      },
      ownerId: 'me',
      documentId: 'plan1',
      place: { folderId: 'f1' },
      toast,
      openTab,
      markTabLoaded,
      make,
    }),
  );
  return { result, tabs: () => tabs, commits, make, toast, openTab, markTabLoaded };
}

describe('usePlanSpreadsheetStarts', () => {
  it('makes the spreadsheet in its place, then makes the tab a Dashboard showing it, one step', async () => {
    const s = setup();
    act(() => s.result.current.make({ start: 'budget' }));
    expect(s.commits).toHaveLength(0);
    await settle();
    expect(s.make).toHaveBeenCalledWith('me', {
      start: { kind: 'template', template: 'budget' },
      name: 'Budget',
      place: { folderId: 'f1' },
      where: 'livedoc',
    });
    expect(s.commits).toHaveLength(1);
    const [tab] = s.tabs();
    expect(tab).toMatchObject({ kind: 'dashboard', name: 'Budget' });
    expect(readDashboard(tab!.dashboard)!.rows[0]!.slots[0]!.content).toEqual({
      type: 'spreadsheet',
      documentId: 'doc-s',
    });
    expect(vi.mocked(track).mock.calls).toEqual([
      ['Spreadsheet', 'Created', 'Template'],
      ['Plan', 'Created', 'DashboardTab'],
    ]);
    expect(s.openTab).not.toHaveBeenCalled();
  });

  // docs/specs/029-sheets/templates.md "A companion template in the editor and New Document".
  it('names a companion as asked, links it after the drawing and leaves the drawing open', async () => {
    const drawing: Tab = { id: 't1', name: 'Threat Model', elements: [{ id: 'e1' } as never] };
    const s = setup({ tabs: [drawing] });
    act(() => s.result.current.make({ start: 'threats', name: 'Threat Register', keepTab: true }));
    await settle();
    expect(s.make).toHaveBeenCalledWith('me', {
      start: { kind: 'template', template: 'threats' },
      name: 'Threat Register',
      place: { folderId: 'f1' },
      where: 'livedoc',
    });
    const [first, linked] = s.tabs();
    expect(first).toBe(drawing);
    expect(linked).toMatchObject({ kind: 'dashboard', opensIn: 'plan', name: 'Budget' });
    expect(s.openTab).not.toHaveBeenCalled();
    // The new tab is the editor's own, so its save of a tab with no elements is taken (X-Allow-Empty).
    expect(s.markTabLoaded).toHaveBeenCalledWith(linked!.id);
  });

  it('makes a blank one for no start, and one of a dropped file', async () => {
    const s = setup();
    act(() => s.result.current.make({ start: undefined }));
    await settle();
    const file = new File(['a'], 'a.csv');
    act(() => s.result.current.make({ file }));
    await settle();
    expect(s.make.mock.calls.map(([, req]) => req.start)).toEqual([
      { kind: 'blank' },
      { kind: 'file', file },
    ]);
    expect(s.make.mock.calls[0]![1].name).toBe('Untitled spreadsheet');
  });

  it('changes nothing and says why when it could not be made', async () => {
    const s = setup({ made: { ok: false, message: 'Nope' } });
    act(() => s.result.current.make({ start: undefined }));
    await settle();
    expect(s.commits).toHaveLength(0);
    expect(s.toast).toHaveBeenCalledWith('Nope');
    expect(track).not.toHaveBeenCalled();
  });

  it('ignores a second press while one is made, and anyone who may not add tabs', async () => {
    const s = setup();
    act(() => {
      s.result.current.make({ start: undefined });
      s.result.current.make({ start: undefined });
    });
    await settle();
    expect(s.make).toHaveBeenCalledTimes(1);
    const viewer = setup({ blocked: true });
    act(() => viewer.result.current.make({ start: undefined }));
    await settle();
    expect(viewer.make).not.toHaveBeenCalled();
  });

  it('says where to find it when the tab can no longer show it', async () => {
    const s = setup({ tabs: [{ id: 't1', name: 'T', elements: [], locked: true }] });
    act(() => s.result.current.make({ start: undefined }));
    await settle();
    expect(s.commits).toHaveLength(0);
    expect(s.toast).toHaveBeenCalledWith(SPREADSHEET_LINK_LOST);
  });
});
