// @vitest-environment jsdom
// docs/specs/029-sheets/plan-links.md "Form responses": a starter that answers into a sheet makes its responses
// spreadsheet and connects the form before the tab changes, one step; a failure changes nothing; with no spreadsheet
// to connect (This Browser) its form answers nowhere yet. No Sheet tab is made.
import { act, renderHook } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { Tab } from '@livedoc/document';
import { useFormActions } from './useFormActions';

vi.mock('@/lib/telemetry', () => ({ track: vi.fn() }));

const settle = () => act(() => new Promise((r) => setTimeout(r, 0)));

function setup(responsesSpreadsheet?: (heading: string, tabId: string) => Promise<unknown>) {
  let tabs: Tab[] = [{ id: 'f', name: 'Tab 2', elements: [] }];
  const commits: Tab[][] = [];
  const { result } = renderHook(() =>
    useFormActions({
      activeId: 'f',
      tabs,
      commitTabs: (map) => {
        tabs = map(tabs);
        commits.push(tabs);
      },
      tickTabs: (map) => (tabs = map(tabs)),
      itemTypes: { types: [], saveType: vi.fn() },
      statusNames: new Map(),
      ...(responsesSpreadsheet
        ? {
            responsesSpreadsheet: responsesSpreadsheet as (
              heading: string,
              tabId: string,
            ) => Promise<{ documentId: string; sheetId: string } | null>,
          }
        : {}),
    }),
  );
  return { result, tabs: () => tabs, commits };
}

describe('a sheet starter', () => {
  it('connects a new spreadsheet first, then makes the Form tab answering into it, in one step', async () => {
    const make = vi.fn(async () => ({ documentId: 'book', sheetId: 'AAAAAAAAAAA1' }));
    const s = setup(make);
    act(() => s.result.current.startForm('feedback'));
    expect(s.commits).toHaveLength(0);
    await settle();
    expect(make).toHaveBeenCalledWith('Feedback', 'f');
    expect(s.commits).toHaveLength(1);
    expect(s.tabs()).toHaveLength(1);
    expect(s.tabs()[0]).toMatchObject({
      kind: 'form',
      form: { heading: 'Feedback', sheet: { documentId: 'book', sheetId: 'AAAAAAAAAAA1' } },
    });
  });

  it('changes nothing when the spreadsheet could not be made, and waits out a second press', async () => {
    const make = vi.fn(async () => null);
    const s = setup(make);
    act(() => {
      s.result.current.startForm('rsvp');
      s.result.current.startForm('rsvp');
    });
    await settle();
    expect(make).toHaveBeenCalledTimes(1);
    expect(s.commits).toHaveLength(0);
  });

  it('answers nowhere yet where no spreadsheet can connect', () => {
    const s = setup();
    act(() => s.result.current.startForm('feedback'));
    expect(s.tabs()).toHaveLength(1);
    const form = s.tabs()[0]!.form!;
    expect(form.sheet).toBeUndefined();
    expect(form.destination).toBeUndefined();
  });
});
