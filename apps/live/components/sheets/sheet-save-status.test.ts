// docs/specs/029-sheets/sheet-store.md "Leaving the page" (D579): the save status a sheet store's unsent writes give.
import { describe, expect, it } from 'vitest';
import { sheetSaveStatus } from './sheet-save-status';

describe('sheetSaveStatus', () => {
  it('is Saved with nothing unsent, Saving while a write is', () => {
    expect(sheetSaveStatus({ unsent: 0, waiting: new Set() })).toBe('saved');
    expect(sheetSaveStatus({ unsent: 2, waiting: new Set() })).toBe('saving');
  });

  it('is Paused while the server takes no changes and one is unsent', () => {
    const waiting = new Set(['server'] as const);
    expect(sheetSaveStatus({ unsent: 1, waiting, paused: true })).toBe('paused');
    expect(sheetSaveStatus({ unsent: 0, waiting: new Set(), paused: true })).toBe('saved');
  });

  it('is Offline while a write waits on no connection, Failed while one waits on the server', () => {
    expect(sheetSaveStatus({ unsent: 1, waiting: new Set(['offline']) })).toBe('offline');
    expect(sheetSaveStatus({ unsent: 2, waiting: new Set(['offline', 'server']) })).toBe('failed');
  });
});
