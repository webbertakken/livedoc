// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { Element, Tab } from '@livedoc/document';
import { useArrowConnect } from './useArrowConnect';

vi.mock('@/lib/telemetry', () => ({ track: vi.fn() }));

const box = (id: string, x: number) =>
  ({ id, type: 'shape', shape: 'square', x, y: 0, width: 20, height: 20 }) as Element;
// Two boxes far apart: on a tab once stored in Pages, they could sit on two different pages.
const tab = { id: 't', name: 'T', elements: [box('s', 0), box('far', 2000)] } as Tab;

function connect(toId: string) {
  const commitTabs = vi.fn();
  const hook = renderHook(() =>
    useArrowConnect({
      editsBlocked: false,
      activeId: 't',
      activeTab: tab,
      setSelectedId: vi.fn(),
      commitTabs,
      styleNewElement: (el) => el,
    }),
  );
  act(() => hook.result.current.armConnect('s', 'to'));
  act(() => hook.result.current.connectArrowTo(toId));
  return { commitTabs, armed: hook.result.current.connectSourceId };
}

describe('useArrowConnect', () => {
  it('joins the selected element to the next one clicked, and ends the connect', () => {
    const { commitTabs, armed } = connect('far');
    expect(commitTabs).toHaveBeenCalledTimes(1);
    expect(armed).toBeNull();
  });

  it('draws nothing back to the element it started from', () => {
    expect(connect('s').commitTabs).not.toHaveBeenCalled();
  });

  it('draws the armed heads: none for the Line tool', () => {
    const commitTabs = vi.fn();
    const hook = renderHook(() =>
      useArrowConnect({
        editsBlocked: false,
        activeId: 't',
        activeTab: tab,
        setSelectedId: vi.fn(),
        commitTabs,
        styleNewElement: (el) => el,
      }),
    );
    act(() => hook.result.current.armConnect('s', 'none'));
    expect(hook.result.current.connectSourceId).toBe('s');
    act(() => hook.result.current.connectArrowTo('far'));
    const [[update]] = commitTabs.mock.calls as [[(tabs: Tab[]) => Tab[]]];
    expect(update([tab])[0]!.elements.at(-1)).toMatchObject({ type: 'arrow', arrowEnds: 'none' });
  });

  it('forgets the armed source on cancel', () => {
    const hook = renderHook(() =>
      useArrowConnect({
        editsBlocked: false,
        activeId: 't',
        activeTab: tab,
        setSelectedId: vi.fn(),
        commitTabs: vi.fn(),
        styleNewElement: (el) => el,
      }),
    );
    act(() => hook.result.current.armConnect('s', 'to'));
    act(() => hook.result.current.cancelConnect());
    expect(hook.result.current.connectSourceId).toBeNull();
  });
});
