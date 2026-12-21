// @vitest-environment jsdom
// docs/specs/035-pdf-documents/version-history.md "Show changes": the keys between changes go page by page, each page
// scrolled to and the change gone to marked, a field's page read from the file once; none drawn, nothing said.
import { act, cleanup, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { PageField, PageInfo } from '@livedoc/pdf-documents';
import type { PdfVersionChangesShown } from './pdf-version-changes';
import { usePdfVersionChangeSteps, type PdfVersionChangeStep } from './usePdfVersionChangeSteps';

afterEach(cleanup);

const logged = vi.hoisted(() => ({ debugLog: vi.fn() }));
vi.mock('@/lib/debug-log', () => logged);

const pages = [{ name: 'p:1' }, { name: 'p:2' }] as unknown as PageInfo[];
const shown: PdfVersionChangesShown = {
  marks: new Map([['m1', '#aa0000']]),
  markPlaces: new Map([['m1', { page: 'p:2', top: 90 }]]),
  boxes: new Map(),
  fields: new Map([['city', '#0000bb']]),
  pages: new Map(),
  deleted: [],
  current: null,
};
const fieldsOn = (index: number): PageField[] =>
  (index === 0 ? [{ name: 'city' }, { name: 'city' }] : [{ name: 'other' }]) as PageField[];

function stepping(
  over: {
    shown?: PdfVersionChangesShown | null;
    fields?: (index: number) => Promise<PageField[]>;
  } = {},
) {
  let step: PdfVersionChangeStep | null = null;
  const onStep = vi.fn((given: PdfVersionChangeStep | null) => (step = given));
  const engine = { fields: vi.fn(over.fields ?? (async (index: number) => fieldsOn(index))) };
  const goToPage = vi.fn();
  const drawing = over.shown === null ? null : { shown: over.shown ?? shown, onStep };
  const hook = renderHook(() => usePdfVersionChangeSteps({ drawing, engine, pages, goToPage }));
  return { hook, engine, goToPage, onStep, step: (forward: boolean) => step!(forward) };
}

describe('usePdfVersionChangeSteps', () => {
  it('goes to each change in page order, marking it and scrolling its page into view', async () => {
    const { hook, engine, goToPage, step } = stepping();
    expect(hook.result.current?.current).toBeNull();
    await act(async () => expect(await step(true)).toBe('Change 1 of 2, page 1'));
    expect(hook.result.current?.current).toBe('field:city');
    expect(goToPage).toHaveBeenLastCalledWith(0);
    await act(async () => expect(await step(true)).toBe('Change 2 of 2, page 2'));
    expect(hook.result.current?.current).toBe('mark:m1');
    expect(goToPage).toHaveBeenLastCalledWith(1);
    // The fields' pages were read once, and only until every field was found.
    expect(engine.fields).toHaveBeenCalledTimes(1);
  });

  it('reads no fields where none changed, and says nothing where nothing is drawn', async () => {
    const none = { ...shown, marks: new Map(), markPlaces: new Map(), fields: new Map() };
    const { engine, step } = stepping({ shown: none });
    await act(async () => expect(await step(false)).toBeNull());
    expect(engine.fields).not.toHaveBeenCalled();
  });

  it('steps past a field whose page cannot be read, saying so in the log', async () => {
    const { step } = stepping({ fields: async () => Promise.reject(new Error('gone')) });
    await act(async () => expect(await step(true)).toBe('Change 1 of 1, page 2'));
    expect(logged.debugLog).toHaveBeenCalledWith(
      '[pdf] version-change-fields-unread error=Error: gone',
    );
  });

  it('hands its step to version history, and takes it back once gone', () => {
    const { hook, onStep } = stepping();
    expect(onStep).toHaveBeenLastCalledWith(expect.any(Function));
    hook.unmount();
    expect(onStep).toHaveBeenLastCalledWith(null);
  });

  it('draws nothing outside version history', () => {
    expect(stepping({ shown: null }).hook.result.current).toBeNull();
  });
});
