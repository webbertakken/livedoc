// @vitest-environment jsdom
// docs/specs/035-pdf-documents/reading-surface.md "Edit": Take a snapshot is a pointer tool; its drag is cut to the page
// under its middle and put on the clipboard as a PNG, the write begun in the release; a press copies nothing; the box
// stays on the pages for PDF_SNAPSHOT_SHOWN_MS with "Snapshot copied"; a box on no page and a clipboard refused say
// so; a file that asks not to be copied dims it. "Telemetry": Pdf · Copied · Snapshot.
import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PDF_SNAPSHOT_SHOWN_MS, type PageBitmap, type PageInfo } from '@livedoc/pdf-documents';
import { debugLog } from '@/lib/debug-log';
import { track } from '@/lib/telemetry';
import { TAKE_A_SNAPSHOT } from './pdf-menus';
import {
  SNAPSHOT_FAILED_COPY,
  SNAPSHOT_NO_PAGE_COPY,
  SNAPSHOT_NOT_ALLOWED_LABEL,
  browserPictureClipboard,
  usePdfSnapshot,
  type PictureClipboard,
} from './usePdfSnapshot';

vi.mock('@/lib/telemetry', () => ({ track: vi.fn() }));
vi.mock('@/lib/debug-log', () => ({ debugLog: vi.fn() }));

const rect = (left: number, top: number, width: number, height: number) =>
  ({ left, top, width, height, right: left + width, bottom: top + height }) as DOMRect;

function pointer(target: EventTarget, kind: string, x: number, y: number) {
  const event = new Event(kind, { bubbles: true, cancelable: true });
  Object.assign(event, { pointerId: 1, pointerType: 'mouse', clientX: x, clientY: y, button: 0 });
  act(() => {
    target.dispatchEvent(event);
  });
}

const PAGE = {
  name: 'p1',
  width: 612,
  height: 792,
  rotation: 0,
  label: null,
} as unknown as PageInfo;
const MARKS = [{ id: 'm1' }] as never;

function snapshotting({
  mayCopy = true,
  clipboard = vi.fn<PictureClipboard>(async (png) => void (await png)),
} = {}) {
  const element = document.createElement('div');
  const page = document.createElement('div');
  page.dataset.pdfPage = '1';
  // Page 1 at 100, 0 in the window, at 1 css pixel a point.
  page.getBoundingClientRect = () => rect(100, 0, 612, 792);
  element.append(page);
  document.body.append(element);
  const drawPage = vi.fn(async () => ({
    width: 612,
    height: 792,
    rgba: new Uint8ClampedArray(0),
    toView: [1, 0, 0, 1, 0, 0],
  })) as unknown as (index: number) => Promise<PageBitmap | null>;
  const encode = vi.fn(async () => new Uint8Array([1, 2]));
  const onProblem = vi.fn();
  const take = vi.fn();
  const hook = renderHook(
    ({ taken }) =>
      usePdfSnapshot({
        element,
        taken,
        take,
        mayCopy,
        engine: { drawPage },
        pages: [PAGE],
        turns: 0,
        hidden: null,
        marksOn: () => MARKS,
        onProblem,
        clipboard,
        encode,
      }),
    { initialProps: { taken: true } },
  );
  return { element, page, drawPage, encode, onProblem, take, clipboard, hook };
}

const drag = (element: HTMLElement, from: [number, number], to: [number, number]) => {
  pointer(element.firstElementChild!, 'pointerdown', ...from);
  pointer(element, 'pointermove', ...to);
  pointer(element, 'pointerup', ...to);
};

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
});

afterEach(() => {
  vi.useRealTimers();
  document.body.replaceChildren();
  vi.mocked(track).mockClear();
  vi.mocked(debugLog).mockClear();
});

describe('Take a snapshot', () => {
  it('copies the part of the page dragged over as a PNG, then shows it copied a moment', async () => {
    const { element, drawPage, encode, clipboard, onProblem, hook } = snapshotting();
    pointer(element.firstElementChild!, 'pointerdown', 200, 100);
    pointer(element, 'pointermove', 300, 150);
    expect(hook.result.current.dragging).toEqual({ left: 200, top: 100, width: 100, height: 50 });
    pointer(element, 'pointerup', 300, 150);
    // The write is begun in the release, before the picture is made.
    expect(clipboard).toHaveBeenCalledTimes(1);
    expect(hook.result.current.dragging).toBeNull();
    await act(async () => {});
    expect(drawPage).toHaveBeenCalledWith(0, window.devicePixelRatio || 1, 0, undefined, 'paper');
    expect(encode).toHaveBeenCalledWith(expect.objectContaining({ marks: MARKS }), 1, 'image/png', {
      x: 100,
      y: 100,
      width: 100,
      height: 50,
    });
    const png = await vi.mocked(clipboard).mock.calls[0]![0];
    expect(png.type).toBe('image/png');
    expect(hook.result.current.copied).toEqual({ left: 200, top: 100, width: 100, height: 50 });
    expect(track).toHaveBeenCalledWith('Pdf', 'Copied', 'Snapshot');
    expect(debugLog).toHaveBeenCalledWith('[pdf] snapshot-copied page=1 width=100 height=50');
    expect(onProblem).toHaveBeenLastCalledWith(null);
    act(() => {
      vi.advanceTimersByTime(PDF_SNAPSHOT_SHOWN_MS);
    });
    expect(hook.result.current.copied).toBeNull();
  });

  it('copies nothing for a press that hardly moves', () => {
    const { element, clipboard, onProblem } = snapshotting();
    drag(element, [200, 100], [201, 101]);
    expect(clipboard).not.toHaveBeenCalled();
    expect(onProblem).not.toHaveBeenCalled();
  });

  it('says so for a box whose middle is on no page', () => {
    const { element, clipboard, onProblem } = snapshotting();
    drag(element, [0, 100], [80, 140]);
    expect(clipboard).not.toHaveBeenCalled();
    expect(onProblem).toHaveBeenCalledWith(SNAPSHOT_NO_PAGE_COPY);
    expect(debugLog).toHaveBeenCalledWith('[pdf] snapshot-refused reason=no-page');
  });

  it('says so when the browser refuses the clipboard, or the picture cannot be made', async () => {
    const refused = snapshotting({
      clipboard: vi.fn(async () => Promise.reject(new Error('denied'))),
    });
    drag(refused.element, [200, 100], [300, 150]);
    await act(async () => {});
    expect(refused.onProblem).toHaveBeenLastCalledWith(SNAPSHOT_FAILED_COPY);
    expect(debugLog).toHaveBeenCalledWith('[pdf] snapshot-failed', 'Error: denied');
    expect(refused.hook.result.current.copied).toBeNull();
    expect(track).not.toHaveBeenCalled();
    document.body.replaceChildren();
    const unmade = snapshotting();
    vi.mocked(unmade.encode).mockResolvedValueOnce(null as never);
    drag(unmade.element, [200, 100], [300, 150]);
    await act(async () => {});
    expect(unmade.onProblem).toHaveBeenLastCalledWith(SNAPSHOT_FAILED_COPY);
  });

  it('leaves the pages alone while the tool is not in hand', () => {
    const { element, clipboard, hook } = snapshotting();
    hook.rerender({ taken: false });
    drag(element, [200, 100], [300, 150]);
    expect(clipboard).not.toHaveBeenCalled();
  });

  it('is taken from Edit, checked while in hand', () => {
    const { take, hook } = snapshotting();
    expect(hook.result.current.actions[TAKE_A_SNAPSHOT]).toMatchObject({
      checked: true,
      disabled: false,
    });
    act(() => hook.result.current.actions[TAKE_A_SNAPSHOT]!.run());
    expect(take).toHaveBeenCalled();
  });

  it('is dimmed, and copies nothing, where the file asks not to be copied', () => {
    const { element, clipboard, hook } = snapshotting({ mayCopy: false });
    expect(hook.result.current.actions[TAKE_A_SNAPSHOT]).toMatchObject({
      disabled: true,
      label: SNAPSHOT_NOT_ALLOWED_LABEL,
    });
    drag(element, [200, 100], [300, 150]);
    expect(clipboard).not.toHaveBeenCalled();
  });
});

describe('browserPictureClipboard', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('writes the PNG to come as a picture', async () => {
    const write = vi.fn(async () => {});
    vi.stubGlobal('navigator', { clipboard: { write } });
    vi.stubGlobal(
      'ClipboardItem',
      class {
        readonly items: Record<string, Promise<Blob>>;
        constructor(items: Record<string, Promise<Blob>>) {
          this.items = items;
        }
      },
    );
    const png = Promise.resolve(new Blob([], { type: 'image/png' }));
    await browserPictureClipboard(png);
    expect(write).toHaveBeenCalledWith([{ items: { 'image/png': png } }]);
  });

  it('refuses where the browser has no picture clipboard', async () => {
    vi.stubGlobal('ClipboardItem', undefined);
    await expect(browserPictureClipboard(Promise.resolve(new Blob()))).rejects.toThrow(
      'no picture clipboard',
    );
  });
});
