// @vitest-environment jsdom
// files-and-print.md "Make a copy"; settings.md "Create a New Form" (D583): a blank tab, cut from this page.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { openBlankTab } from './browser-tab';

afterEach(() => vi.restoreAllMocks());

describe('openBlankTab', () => {
  it('opens a blank tab and cuts it from this page', () => {
    const tab = { opener: window } as unknown as Window;
    const open = vi.spyOn(window, 'open').mockReturnValue(tab);
    expect(openBlankTab()).toBe(tab);
    expect(open).toHaveBeenCalledWith('', '_blank');
    expect(tab.opener).toBeNull();
  });

  it('is null when the browser blocks it', () => {
    vi.spyOn(window, 'open').mockReturnValue(null);
    expect(openBlankTab()).toBeNull();
  });
});
