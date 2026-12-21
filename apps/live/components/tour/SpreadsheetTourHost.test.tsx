// @vitest-environment jsdom

// The Spreadsheet tour's way in (docs/specs/029-sheets/spreadsheet-tour.md "Where it appears"): the Start Tour button
// in a spreadsheet's title row, to an Editor, taken or not; a press there, or Settings' row turned back on, starts it,
// never beside another tour and never on its own. A Plan Sheet tab keeps the Plan tour (D518).

import { act, cleanup, render } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { requestSpreadsheetTourRelaunch } from '@/lib/spreadsheet-tour';
import { setActiveTour } from '@/lib/tour-active';
import { resetTourOffersForTests, tourOffer } from './tour-offer';
import type { TourEngine } from './useTourEngine';
import type { SpreadsheetTourApi } from './spreadsheet-tour-steps';
import { SpreadsheetTourHost } from './SpreadsheetTourHost';

const track = vi.hoisted(() => vi.fn());
vi.mock('@/lib/telemetry', () => ({ track }));
const stage = vi.hoisted(() => ({
  engine: null as TourEngine<SpreadsheetTourApi> | null,
  helpHref: null as string | null,
}));
vi.mock('./TourStage', () => ({
  TourStage: ({
    engine,
    copy,
  }: {
    engine: TourEngine<SpreadsheetTourApi>;
    copy: { helpHref: string };
  }) => {
    stage.engine = engine;
    stage.helpHref = copy.helpHref;
    return null;
  },
}));
vi.mock('./tour-dom', () => ({
  findTour: () => null,
  clickTour: () => false,
  waitForSelector: async () => null,
  waitForTour: async () => null,
}));
const ctx = vi.hoisted(() => ({ current: {} as Record<string, unknown> }));
vi.mock('@/app/document/[id]/EditorContext', () => ({ useEditorContext: () => ctx.current }));

const setUserPreferences = vi.fn();
const writeUserPreferences = vi.fn();

const sheetTab = (over: Record<string, unknown> = {}) => ({
  id: 'sheet1',
  kind: 'sheet',
  locked: false,
  ...over,
});
const WORKBOOK = { format: 'ods' };

const editor = (over: Record<string, unknown> = {}) => {
  ctx.current = {
    hydrated: true,
    anyWelcomeOpen: false,
    isReadOnly: false,
    can: { level: 'edit' },
    embedMode: false,
    activeTab: sheetTab(),
    documentWorkbook: WORKBOOK,
    userPreferences: { tourSeen: true },
    setUserPreferences,
    writeUserPreferences,
    selfParticipant: { id: 'me' },
    ...over,
  };
};
const startedTour = () =>
  track.mock.calls.some((c) => c[1] === 'Started' && c[2] === 'SpreadsheetTour');

beforeEach(() => {
  vi.useFakeTimers();
  track.mockReset();
  stage.engine = null;
});
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  vi.useRealTimers();
  setActiveTour('plan', false);
  setActiveTour('spreadsheet', false);
  resetTourOffersForTests();
});

describe('SpreadsheetTourHost offer', () => {
  it('offers "Spreadsheets" on a spreadsheet, and never starts on its own', () => {
    editor();
    render(<SpreadsheetTourHost />);
    expect(tourOffer()?.name).toBe('Spreadsheets');
    act(() => {
      vi.advanceTimersByTime(5000);
    });
    expect(startedTour()).toBe(false);
    expect(stage.engine?.active).toBe(false);
  });

  it('starts from the button', () => {
    editor();
    render(<SpreadsheetTourHost />);
    act(() => tourOffer()!.start());
    expect(startedTour()).toBe(true);
    expect(stage.engine?.active).toBe(true);
  });

  // D518: a sheet tab in a document with no workbook is a Plan Sheet, which keeps the Plan tour's Sheets track.
  it('offers nothing on a Plan Sheet tab', () => {
    editor({ documentWorkbook: null });
    render(<SpreadsheetTourHost />);
    expect(tourOffer()).toBeNull();
  });

  it('offers nothing off a sheet tab', () => {
    editor({ activeTab: { id: 'board1', kind: 'board', locked: false } });
    render(<SpreadsheetTourHost />);
    expect(tourOffer()).toBeNull();
  });

  it('stays on offer once seen, so it can be taken again', () => {
    editor({ userPreferences: { tourSeen: true, spreadsheetTourSeen: true } });
    render(<SpreadsheetTourHost />);
    expect(tourOffer()?.name).toBe('Spreadsheets');
  });

  it.each([
    ['read-only', { isReadOnly: true }],
    ['a Participant', { can: { level: 'participate' } }],
    ['a Viewer', { can: { level: 'view' } }],
    ['locked', { activeTab: sheetTab({ locked: true }) }],
    ['not hydrated', { hydrated: false }],
    ['a welcome on screen', { anyWelcomeOpen: true }],
    ['embedded', { embedMode: true }],
  ])('offers nothing when %s', (_why, over) => {
    editor(over);
    render(<SpreadsheetTourHost />);
    expect(tourOffer()).toBeNull();
  });

  it('starts nothing while another tour is on screen', () => {
    setActiveTour('plan', true);
    editor();
    render(<SpreadsheetTourHost />);
    act(() => tourOffer()!.start());
    expect(startedTour()).toBe(false);
  });

  it("reruns from Settings' row for someone who has seen it", () => {
    editor({ userPreferences: { tourSeen: true, spreadsheetTourSeen: true } });
    render(<SpreadsheetTourHost />);
    act(() => requestSpreadsheetTourRelaunch());
    expect(startedTour()).toBe(true);
  });

  it("ignores Settings' rerun where it is not on offer", () => {
    editor({ documentWorkbook: null });
    render(<SpreadsheetTourHost />);
    act(() => requestSpreadsheetTourRelaunch());
    expect(startedTour()).toBe(false);
  });
});

describe('SpreadsheetTourHost run', () => {
  const start = () => {
    editor();
    const r = render(<SpreadsheetTourHost />);
    act(() => tourOffer()!.start());
    return r;
  };

  it('skipping marks it seen and sends the skip', () => {
    start();
    act(() => stage.engine!.skip());
    expect(writeUserPreferences).toHaveBeenCalledWith(
      { tourSeen: true, spreadsheetTourSeen: true },
      'me',
    );
    expect(track).toHaveBeenCalledWith('UI', 'Ended', 'SpreadsheetTourSkipped');
  });

  // No target is drawn here, so every pointing step is skipped, as one whose target never appears is.
  it('runs to its last card and completing sends the completion', async () => {
    start();
    expect(stage.engine?.step?.id).toBe('spreadsheet');
    act(() => stage.engine!.next());
    await act(async () => {
      await vi.advanceTimersByTimeAsync(30000);
    });
    expect(stage.engine?.step?.id).toBe('outro');
    // Learn More: the Spreadsheets landing (D517).
    expect(stage.helpHref).toBe('/help/tabs/spreadsheets/');
    act(() => stage.engine!.next());
    expect(track).toHaveBeenCalledWith('UI', 'Ended', 'SpreadsheetTourCompleted');
    expect(writeUserPreferences).toHaveBeenCalledWith(
      { tourSeen: true, spreadsheetTourSeen: true },
      'me',
    );
  });

  it('keeps running on another sheet of the spreadsheet', () => {
    const r = start();
    editor({ activeTab: sheetTab({ id: 'sheet2' }) });
    r.rerender(<SpreadsheetTourHost />);
    expect(track).not.toHaveBeenCalledWith('UI', 'Ended', 'SpreadsheetTourSkipped');
    expect(stage.engine?.active).toBe(true);
  });

  it.each([
    ['edit rights go', { can: { level: 'view' } }],
    ['the tab is locked', { activeTab: sheetTab({ locked: true }) }],
    ['the open tab is not a spreadsheet', { documentWorkbook: null }],
  ])('ends as skipped when %s', (_why, over) => {
    const r = start();
    editor(over);
    r.rerender(<SpreadsheetTourHost />);
    expect(track).toHaveBeenCalledWith('UI', 'Ended', 'SpreadsheetTourSkipped');
    expect(stage.engine?.active).toBe(false);
  });
});
