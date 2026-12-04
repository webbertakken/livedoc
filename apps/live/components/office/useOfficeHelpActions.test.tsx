// @vitest-environment jsdom

import { renderHook } from '@testing-library/react';
import { REPO_URL } from '@livedoc/ui';
import { afterEach, beforeEach, describe, expect, it, vi, type MockInstance } from 'vitest';

const openBugReport = vi.fn();
vi.mock('@/components/bug-report/BugReportProvider', () => ({
  useOpenBugReport: () => openBugReport,
}));

const { useOfficeHelpActions } = await import('./useOfficeHelpActions');
const { OFFICE_HELP_PAGES } = await import('@/lib/office/office-help-pages');

let open: MockInstance<typeof window.open>;
beforeEach(() => {
  openBugReport.mockReset();
  open = vi.spyOn(window, 'open').mockReturnValue(null);
});
afterEach(() => {
  open.mockRestore();
});

// office-shell.md "Help's pages".
describe('useOfficeHelpActions', () => {
  it('opens each of Help’s pages in a new browser tab, apart from the document', () => {
    const { result } = renderHook(() => useOfficeHelpActions());
    for (const [id, href] of Object.entries(OFFICE_HELP_PAGES)) {
      result.current[id]!.run();
      expect(open).toHaveBeenLastCalledWith(href, '_blank', 'noopener');
    }
    expect(open).toHaveBeenCalledTimes(5);
  });

  it('names the help centre, its guides, the change history and the policies', () => {
    expect(OFFICE_HELP_PAGES).toEqual({
      help: '/help/',
      training: '/help/getting-started/',
      updates: `${REPO_URL}/commits/main/`,
      'privacy-policy': '/help/policies/privacy-policy/',
      'terms-of-service': '/help/policies/terms/',
    });
  });

  // office-shell.md "Help's pages": a kind with its own landing names that page in Help's place.
  it('names a kind’s own help article in Help’s place', () => {
    const { result } = renderHook(() => useOfficeHelpActions('textDocument'));
    result.current.help!.run();
    expect(open).toHaveBeenCalledWith('/help/tabs/text-documents/', '_blank', 'noopener');
  });

  it('opens the Report a Bug form for Help improve LiveDoc', () => {
    const { result } = renderHook(() => useOfficeHelpActions());
    result.current['help-improve']!.run();
    expect(openBugReport).toHaveBeenCalledOnce();
    expect(open).not.toHaveBeenCalled();
  });
});
