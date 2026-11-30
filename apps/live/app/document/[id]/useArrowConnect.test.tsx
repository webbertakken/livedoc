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
      readSelection: () => ({ selectedId: 's', multiSelectedIds: new Set() }) as never,
      setSelectedId: vi.fn(),
      beginDraw: vi.fn(),
      commitTabs,
      styleNewElement: (el) => el,
    }),
  );
  act(() => hook.result.current.addArrow());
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
});
