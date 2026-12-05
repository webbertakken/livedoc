import { describe, expect, it, vi } from 'vitest';

const track = vi.hoisted(() => vi.fn<(category: string, action: string, type: string) => void>());
vi.mock('@/lib/telemetry', () => ({ track }));

import { spreadsheetNewActions } from './spreadsheet-new-actions';

// docs/specs/029-sheets/templates.md "Where they show": File › New in a spreadsheet.
describe('File › New in a spreadsheet', () => {
  it('opens a blank spreadsheet, and the template gallery, each in a new browser tab', () => {
    const open = vi.fn<(href: string) => void>();
    const actions = spreadsheetNewActions(open);
    actions['new-spreadsheet']!.run();
    actions['new-from-template']!.run();
    expect(open.mock.calls).toEqual([['/new?kind=spreadsheet'], ['/new?gallery=spreadsheet']]);
    expect(track.mock.calls).toEqual([
      ['UI', 'Used', 'SpreadsheetFileNew'],
      ['UI', 'Used', 'SpreadsheetFileNewFromGallery'],
    ]);
  });
});
