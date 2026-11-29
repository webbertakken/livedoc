// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { Tab } from '@livedoc/document';
import type { TemplateKind } from '@livedoc/templates';
import { useTemplateFlow } from './useTemplateFlow';

// A spreadsheet template picked in the editor (docs/specs/029-sheets/templates.md "Where they show") makes a
// spreadsheet linked from the tab, as Start Planning's Spreadsheets do, and lays no Sheet on the tab.

function pick(kind: TemplateKind) {
  let tabs: Tab[] = [{ id: 't1', name: 'Tab 1', elements: [] }];
  const startSpreadsheet = vi.fn();
  const { result } = renderHook(() =>
    useTemplateFlow({
      activeId: 't1',
      tabs,
      selfParticipant: { id: 'me', name: 'Me', color: '#000' } as never,
      documentName: 'Q3 numbers',
      nameDocument: vi.fn(),
      getViewportCenter: () => ({ x: 0, y: 0 }),
      commitTabs: (update) => {
        tabs = update(tabs);
      },
      confirmName: vi.fn(),
      setSelectedId: vi.fn(),
      setEditingId: vi.fn(),
      setSelfParticipant: vi.fn(),
      setIdentityPromptOpen: vi.fn(),
      requestFit: vi.fn(),
      putToolDown: vi.fn(),
      markTabLoaded: vi.fn(),
      bringCardTypes: vi.fn(),
      seedCards: vi.fn(),
      startSpreadsheet,
    }),
  );
  return {
    run: () => act(async () => void (await result.current.chooseTemplate(kind))),
    startSpreadsheet,
    tabs: () => tabs,
  };
}

describe('chooseTemplate with a spreadsheet template', () => {
  it('makes the spreadsheet from its sheet template, and leaves the tab to the link', async () => {
    const flow = pick('budget-planner');
    await flow.run();
    expect(flow.startSpreadsheet).toHaveBeenCalledWith('budget');
    expect(flow.tabs()).toEqual([{ id: 't1', name: 'Tab 1', elements: [] }]);
  });

  it('makes a blank one for Blank Spreadsheet', async () => {
    const flow = pick('blank-spreadsheet');
    await flow.run();
    expect(flow.startSpreadsheet).toHaveBeenCalledWith(undefined);
    expect(flow.tabs()[0]!.elements).toEqual([]);
  });
});
