// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import type { Element } from '@livedoc/document';
import { MultiSelectionToolbar } from './MultiSelectionToolbar';

// docs/specs/013-workspace/copy-out.md: the selection's Export is copying out, not drawn while the session may not.
vi.mock('@/lib/telemetry', () => ({ track: vi.fn() }));
beforeAll(() => {
  globalThis.ResizeObserver ??= class {
    observe() {}
    unobserve() {}
    disconnect() {}
  } as unknown as typeof ResizeObserver;
});
afterEach(cleanup);

const shape = {
  id: 'a',
  type: 'shape',
  shape: 'square',
  x: 0,
  y: 0,
  width: 10,
  height: 10,
} as unknown as Element;

describe('MultiSelectionToolbar and copy out', () => {
  it.each([
    [vi.fn(), 1],
    [undefined, 0],
  ])('draws Export only with its handler', (onExport, count) => {
    render(
      <MultiSelectionToolbar
        allLocked={false}
        selectedElements={[shape]}
        onDuplicate={vi.fn()}
        onDelete={vi.fn()}
        onToggleLock={vi.fn()}
        onExport={onExport}
      />,
    );
    expect(screen.queryAllByRole('button', { name: 'Export selected elements' })).toHaveLength(
      count,
    );
  });
});
