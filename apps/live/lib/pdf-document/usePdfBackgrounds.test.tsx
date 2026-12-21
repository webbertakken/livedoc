// @vitest-environment jsdom
// docs/specs/035-pdf-documents/document-tools.md "Backgrounds": an Editor's in Editing; Add is offered while no
// background stands and writes one as one step, drawn by the engine; once one stands, Update and Remove act on it and
// Add is not offered; another program's is removed or replaced.
import { act, renderHook, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  BACKGROUND_OTHERS,
  Background,
  PageName,
  PdfLiveChanges,
  type BackgroundSet,
} from '@livedoc/pdf-documents';
import { PdfBackgroundCopy } from './pdf-background';
import {
  INSERT_BACKGROUND_ADD,
  INSERT_BACKGROUND_REMOVE,
  INSERT_BACKGROUND_UPDATE,
} from './pdf-menus';
import { pdfUndo } from './pdf-undo';
import { usePdfBackgrounds } from './usePdfBackgrounds';

const { debugLog, track } = vi.hoisted(() => ({ debugLog: vi.fn(), track: vi.fn() }));
vi.mock('@/lib/debug-log', () => ({ debugLog }));
vi.mock('@/lib/telemetry', () => ({ track }));

afterEach(() => vi.clearAllMocks());

const colour = (): BackgroundSet => ({ ...Background.defaults(), colour: '#123456', added: 1 });

function readyOf(file: ReadonlyMap<string, BackgroundSet> = new Map(), otherPages = 0) {
  const doc = PdfLiveChanges.load();
  const engine = {
    backgrounds: vi.fn(async () => ({ sets: file, unreadable: 0 })),
    artifactsFound: vi.fn(async () => ({ headers: 0, watermarks: 0, backgrounds: otherPages })),
    showBackgrounds: vi.fn(async () => {}),
  };
  const ready = {
    binding: { doc },
    undo: pdfUndo(doc),
    storedFile: 'blob-1',
    pages: [3, 5].map((n) => ({
      name: PageName.ofObject(n),
      rotation: 0,
      width: 595,
      height: 842,
      label: null,
    })),
    engine,
  } as never;
  return { doc, engine, ready };
}

const opened = (ready: never, editing = true) =>
  renderHook(() => usePdfBackgrounds({ ready, editing }));

describe('Add', () => {
  it('is offered while none stands, and writes the colour background as one step, counted', async () => {
    const { doc, engine, ready } = readyOf();
    const { result } = opened(ready);
    expect(Object.keys(opened(ready, false).result.current.actions)).toEqual([]);
    expect(Object.keys(result.current.actions)).toEqual([INSERT_BACKGROUND_ADD]);
    act(() => result.current.actions[INSERT_BACKGROUND_ADD]!.run());
    const view = result.current.view;
    if (view.phase !== 'editing') throw new Error('not editing');
    expect(result.current.source).toBeNull();
    act(() => result.current.change({ ...view.form, colour: '#abcdef' }));
    act(() => result.current.write());
    expect([...PdfLiveChanges.backgrounds(doc).values()]).toEqual([
      expect.objectContaining({ colour: '#abcdef', opacity: 100 }),
    ]);
    expect(result.current.said).toBe(PdfBackgroundCopy.added);
    expect(track).toHaveBeenCalledWith('Pdf', 'Added', 'Background');
    expect(debugLog).toHaveBeenCalledWith('[pdf] background op=added count=1');
    await waitFor(() => expect(engine.showBackgrounds).toHaveBeenCalled());
    expect(Object.keys(result.current.actions)).toEqual([
      INSERT_BACKGROUND_UPDATE,
      INSERT_BACKGROUND_REMOVE,
    ]);
  });
});

describe('Update and Remove', () => {
  it('act on the one standing, Add not offered over it', async () => {
    const { doc, ready } = readyOf(new Map([['f1', colour()]]));
    const { result } = opened(ready);
    await waitFor(() => expect(result.current.sets).toHaveLength(1));
    expect(result.current.actions[INSERT_BACKGROUND_ADD]).toBeUndefined();
    act(() => result.current.actions[INSERT_BACKGROUND_UPDATE]!.run());
    const view = result.current.view;
    if (view.phase !== 'editing') throw new Error('not editing');
    act(() => result.current.change({ ...view.form, opacity: '60' }));
    act(() => result.current.write());
    expect(PdfLiveChanges.backgrounds(doc).get('f1')).toMatchObject({ opacity: 60 });
    expect(track).toHaveBeenCalledWith('Pdf', 'Changed', 'Background');
    act(() => result.current.actions[INSERT_BACKGROUND_REMOVE]!.run());
    expect([...PdfLiveChanges.backgrounds(doc)]).toEqual([['f1', { removed: true }]]);
    expect(track).toHaveBeenCalledWith('Pdf', 'Removed', 'Background');
  });

  it('take another program’s out, Add not offered while theirs stands', async () => {
    const { doc, ready } = readyOf(new Map(), 2);
    const { result } = opened(ready);
    await waitFor(() => expect(result.current.others).toBe(true));
    expect(result.current.actions[INSERT_BACKGROUND_ADD]).toBeUndefined();
    act(() => result.current.actions[INSERT_BACKGROUND_REMOVE]!.run());
    expect([...PdfLiveChanges.backgrounds(doc)]).toEqual([[BACKGROUND_OTHERS, { removed: true }]]);
  });
});
