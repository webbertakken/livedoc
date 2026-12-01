// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { Tab } from '@livedoc/document';
import type { TemplateKind } from '@livedoc/templates';
import { useTemplateFlow } from './useTemplateFlow';

// A spreadsheet template picked in the editor (docs/specs/029-sheets/templates.md "Where they show") makes a
// spreadsheet linked from the tab, as Start Planning's Spreadsheets do, and lays no Sheet on the tab; a companion
// template lands its drawing, then makes its spreadsheet and links it after the drawing.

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
      awaitPlan: async () => true,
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
    expect(flow.startSpreadsheet).toHaveBeenCalledWith({ start: 'budget' });
    expect(flow.tabs()).toEqual([{ id: 't1', name: 'Tab 1', elements: [] }]);
  });

  it('makes a blank one for Blank Spreadsheet', async () => {
    const flow = pick('blank-spreadsheet');
    await flow.run();
    expect(flow.startSpreadsheet).toHaveBeenCalledWith({ start: undefined });
    expect(flow.tabs()[0]!.elements).toEqual([]);
  });
});

describe('chooseTemplate with a companion template', () => {
  it('lands the drawing alone, then makes its spreadsheet to link after it', async () => {
    const flow = pick('threat-model');
    await flow.run();
    const tabs = flow.tabs();
    expect(tabs).toHaveLength(1);
    expect(tabs[0]).toMatchObject({ id: 't1', name: 'Threat Model' });
    expect(tabs[0]!.elements.length).toBeGreaterThan(0);
    expect(flow.startSpreadsheet).toHaveBeenCalledWith({
      start: 'threats',
      name: 'Threat Register',
      keepTab: true,
    });
  });

  it('makes no spreadsheet for any other diagram template', async () => {
    const flow = pick('swot');
    await flow.run();
    expect(flow.startSpreadsheet).not.toHaveBeenCalled();
  });
});
