// @vitest-environment jsdom

// docs/specs/008-canvas/canvas-performance.md "The Quick style panel arrives a frame after what it styles".

import { act, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { QuickStyleHost } from './QuickStyleHost';
import { SelectionStoreProvider } from '@/hooks/canvas/useSelectionStore';
import { createSelectionStore } from '@/lib/selection-store';

// The view is the selection's, if it has one: what the panel shows is QuickStylePanel's own test.
vi.mock('@/hooks/canvas/useQuickStyle', () => ({
  useQuickStyle: ({ selectionIds }: { selectionIds: ReadonlySet<string> }) => ({
    view: selectionIds.size > 0 ? { targetIds: [...selectionIds], sections: {} } : null,
    clearStyles: () => {},
  }),
}));
vi.mock('next/dynamic', () => ({
  default:
    () =>
    ({ quickStyle, hidden }: { quickStyle: { view: object | null }; hidden: boolean }) =>
      quickStyle.view && !hidden ? <div data-testid="panel" /> : null,
}));

const arrive = () => {
  act(() => void vi.advanceTimersToNextFrame());
  act(() => void vi.advanceTimersByTime(1));
};

function mount(hidden = false) {
  const store = createSelectionStore();
  render(
    <SelectionStoreProvider store={store}>
      <QuickStyleHost deps={{} as never} hidden={hidden} />
    </SelectionStoreProvider>,
  );
  const select = (...ids: string[]) => act(() => store.setMultiSelectedIds(new Set(ids)));
  return { select };
}

describe('QuickStyleHost', () => {
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => void vi.useRealTimers());

  it('mounts the panel after the frame that shows a selection', () => {
    const { select } = mount();
    select('a', 'b');
    expect(screen.queryByTestId('panel')).toBeNull();
    arrive();
    expect(screen.queryByTestId('panel')).not.toBeNull();
  });

  it('keeps a showing panel through a changed selection, and drops it at once', () => {
    const { select } = mount();
    select('a');
    arrive();
    select('b');
    expect(screen.queryByTestId('panel')).not.toBeNull();
    select();
    expect(screen.queryByTestId('panel')).toBeNull();
  });

  it('stays down where the panel stands down', () => {
    const { select } = mount(true);
    select('a');
    arrive();
    expect(screen.queryByTestId('panel')).toBeNull();
  });
});
