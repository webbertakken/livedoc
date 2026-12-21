// @vitest-environment jsdom
// building-fields.md "Detecting fields": every page read, each blank proposed and ticked; renamed, retyped, unticked
// or dismissed; Add fields makes those ticked as one step; Cancel makes nothing; a scan and a page unread are said.
import { act, renderHook, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  PageName,
  PageRules,
  type BuiltField,
  type PageField,
  type PageRules as Rules,
} from '@livedoc/pdf-documents';
import { debugLog } from '@/lib/debug-log';
import { pageField } from '@/lib/testing/page-field';
import { track } from '@/lib/telemetry';
import { DETECT_COPY, usePdfFieldDetection } from './usePdfFieldDetection';

vi.mock('@/lib/telemetry', () => ({ track: vi.fn() }));
vi.mock('@/lib/debug-log', () => ({ debugLog: vi.fn() }));
afterEach(() => vi.clearAllMocks());

const PAGES = [PageName.ofObject(4), PageName.ofObject(9), PageName.ofObject(12)].map((name) => ({
  name,
}));
// Page 1: a line and a tick box; page 2: a scan; page 3: unreadable.
const RULES: Rules = {
  lines: [[72, 500, 272, 500]],
  boxes: [[300, 600, 314, 614]],
  circles: [],
  cut: false,
};

function setUp(made: readonly string[] | null = ['n:a', 'n:b']) {
  const engine = {
    pageRules: vi.fn(async (index: number) =>
      index === 0 ? RULES : index === 1 ? PageRules.none() : null,
    ),
    pageText: vi.fn(async () => null),
    fields: vi.fn(async (index: number): Promise<readonly PageField[]> =>
      index === 0 ? [pageField({ name: 'Text 1', rect: [72, 100, 200, 120] })] : [],
    ),
    pagePictures: vi.fn(async () => ({ pictures: [{}] as never, cut: false })),
  };
  const copy = vi.fn((_fields: readonly BuiltField[]) => made as never);
  const view = renderHook(() =>
    usePdfFieldDetection({ engine, building: true, pages: PAGES, copy }),
  );
  return { view, copy, engine };
}

const read = async (view: ReturnType<typeof setUp>['view']) => {
  act(() => view.result.current!.start());
  expect(view.result.current!.open).toBe(true);
  await waitFor(() => expect(view.result.current!.reading).toBe(false));
};

describe('Detect fields', () => {
  it('reads every page, proposing each blank ticked and saying what was not read', async () => {
    const { view } = setUp();
    await read(view);
    const now = view.result.current!;
    expect(
      now.proposals.map(({ type, name, page, ticked }) => ({ type, name, page, ticked })),
    ).toEqual([
      { type: 'tick-box', name: 'Tick box 1', page: 0, ticked: true },
      { type: 'text', name: 'Text 2', page: 0, ticked: true },
    ]);
    expect(now.notes).toEqual([DETECT_COPY.scan(2), DETECT_COPY.unread(3)]);
    expect(now.adding).toBe(2);
    expect(now.onPage(0)).toHaveLength(2);
    expect(track).toHaveBeenCalledWith('Pdf', 'Used', 'DetectFields');
  });

  it('makes those ticked, renamed and retyped, as one step, and closes', async () => {
    const { view, copy } = setUp(['n:a']);
    await read(view);
    const [tick, text] = view.result.current!.proposals;
    act(() => view.result.current!.change(tick!.key, { ticked: false }));
    act(() => view.result.current!.change(text!.key, { name: 'Surname' }));
    expect(view.result.current!.adding).toBe(1);
    act(() => view.result.current!.add());
    expect(copy).toHaveBeenCalledTimes(1);
    expect(copy.mock.calls[0]![0]).toEqual([
      expect.objectContaining({ type: 'text', name: 'Surname', page: PAGES[0]!.name }),
    ]);
    expect(debugLog).toHaveBeenCalledWith('[pdf] fields-detected proposed=2 added=1');
    expect(view.result.current!.open).toBe(false);
  });

  it('dims Add fields while a name cannot be made, and dismisses a proposal', async () => {
    const { view } = setUp();
    await read(view);
    const [tick, text] = view.result.current!.proposals;
    act(() => view.result.current!.change(text!.key, { name: 'Tick box 1' }));
    expect(view.result.current!.problems.get(text!.key)).toMatch(/already a tick box/);
    expect(view.result.current!.adding).toBe(0);
    act(() => view.result.current!.dismiss(tick!.key));
    expect(view.result.current!.problems.size).toBe(0);
    expect(view.result.current!.proposals).toHaveLength(1);
  });

  it('makes nothing on Cancel, and keeps the list where the fields could not be made', async () => {
    const failed = setUp(null);
    await read(failed.view);
    act(() => failed.view.result.current!.add());
    expect(failed.view.result.current!.open).toBe(true);
    act(() => failed.view.result.current!.cancel());
    expect(failed.view.result.current!.open).toBe(false);
    expect(debugLog).toHaveBeenCalledWith('[pdf] fields-detected proposed=2 added=0');
  });
});
