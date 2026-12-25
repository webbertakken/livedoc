// @vitest-environment jsdom
// docs/specs/029-sheets/inserted-objects.md "The link card": a web address opens in a new tab; a sheet of the
// workbook through the spreadsheet's way there, and nowhere where the grid has none (a Plan Sheet).
import { describe, expect, it, vi } from 'vitest';
import { followCellLink } from './sheet-link-follow-context';

describe('followCellLink', () => {
  it('hands a web address to its opener as it stands', () => {
    const open = vi.fn();
    const link = { k: 'web' as const, href: 'https://docs.nu/', workedOut: true as const };
    expect(followCellLink(link, null, open)).toBe(true);
    expect(open).toHaveBeenCalledWith(link);
  });

  it('opens a sheet through the way given, and nothing without one', () => {
    const to = vi.fn();
    const target = { k: 'sheet' as const, sheetId: 's2' };
    expect(followCellLink(target, to, vi.fn())).toBe(true);
    expect(to).toHaveBeenCalledWith(target);
    expect(followCellLink(target, null, vi.fn())).toBe(false);
  });
});
