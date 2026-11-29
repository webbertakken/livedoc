// @vitest-environment jsdom
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { cleanup, render, waitFor } from '@testing-library/react';
import { markPendingCompanionSpreadsheet } from '@/lib/pending-companion-spreadsheet';
import { PendingCompanionSpreadsheet } from './PendingCompanionSpreadsheet';

// docs/specs/029-sheets/templates.md "A companion template in the editor and New Document": once the drawing's tab is
// open, an Editor makes its spreadsheet and links it after the drawing, once; nobody else makes one.

const ctx = vi.hoisted(() => ({ current: {} as Record<string, unknown> }));
vi.mock('@/app/document/[id]/EditorContext', () => ({ useEditorContext: () => ctx.current }));

// The templates' catalogue the component loads on demand, loaded once here so a cold runner's first import never
// outlasts a wait.
beforeAll(async () => {
  await import('@/lib/template-builders');
}, 60_000);

afterEach(() => {
  cleanup();
  sessionStorage.clear();
});

const editor = (make: () => void, over: Record<string, unknown> = {}) => {
  ctx.current = {
    hydrated: true,
    isReadOnly: false,
    can: { level: 'edit' },
    activeTab: { id: 'tab1', locked: false },
    planSpreadsheets: { make },
    ...over,
  };
};

describe('PendingCompanionSpreadsheet', () => {
  it('makes the waiting companion’s spreadsheet on its tab, once, the drawing kept open', async () => {
    const make = vi.fn();
    markPendingCompanionSpreadsheet('tab1', 'metric-tree');
    editor(make);
    const { rerender } = render(<PendingCompanionSpreadsheet />);
    rerender(<PendingCompanionSpreadsheet />);
    await waitFor(() => expect(make).toHaveBeenCalledTimes(1));
    expect(make).toHaveBeenCalledWith({ start: 'drivers', name: 'Driver Model', keepTab: true });
  });

  it('waits while the editor is not ready or its person may not edit', async () => {
    const make = vi.fn();
    markPendingCompanionSpreadsheet('tab1', 'threat-model');
    editor(make, { hydrated: false });
    const { rerender } = render(<PendingCompanionSpreadsheet />);
    for (const over of [
      { isReadOnly: true },
      { can: { level: 'participate' } },
      { can: { level: 'view' } },
    ]) {
      editor(make, over);
      rerender(<PendingCompanionSpreadsheet />);
    }
    await new Promise((r) => setTimeout(r, 0));
    expect(make).not.toHaveBeenCalled();
    editor(make);
    rerender(<PendingCompanionSpreadsheet />);
    await waitFor(() => expect(make).toHaveBeenCalledTimes(1));
  });

  it('makes nothing for a tab nothing waits for, or a kind with no companion', async () => {
    const make = vi.fn();
    markPendingCompanionSpreadsheet('tab1', 'swot');
    editor(make);
    render(<PendingCompanionSpreadsheet />);
    await new Promise((r) => setTimeout(r, 0));
    expect(make).not.toHaveBeenCalled();
  });
});
