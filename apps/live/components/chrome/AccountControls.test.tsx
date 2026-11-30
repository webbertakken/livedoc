// @vitest-environment jsdom

// Report a Bug beside the account (docs/specs/004-interface-design/report-a-bug-entries.md "Beside the account"):
// one pair on every page with an account control, Report a Bug immediately before the account, drawn in the bar's
// style, appearing with the account once the session is read, and alone on a host without sign-in.

import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { DeferredAuthState } from '@/components/providers/deferred-auth';

const auth = vi.hoisted(() => ({ state: {} as Partial<DeferredAuthState> }));
vi.mock('@/components/providers/deferred-auth', () => ({ useDeferredAuth: () => auth.state }));
vi.mock('@/components/chrome/auth-shared', () => ({
  useAuthHrefs: () => ({ signInHref: '/sign-in/' }),
}));
vi.mock('@/lib/telemetry', () => ({ track: vi.fn() }));
vi.mock('@/components/bug-report/BugReportDialog', () => ({
  BugReportDialog: () => <div role="dialog" aria-label="Report a Bug" />,
}));

const { AccountControls } = await import('./AccountControls');
const { BugReportProvider } = await import('@/components/bug-report/BugReportProvider');
const { publishSignInAvailability, resetAuthConfigForTests } = await import('@/lib/auth-config');
const { HEADER_ACTION_BTN } = await import('./header-action');
const { OFFICE_ICON_BUTTON } = await import('@/components/office/office-icon-button');

const SIGNED_IN: Partial<DeferredAuthState> = {
  authLoaded: true,
  isSignedIn: true,
  user: { id: 'a1', name: 'Rae Bugg', email: null, createdAt: null, pictureUrl: null },
};

beforeEach(() => {
  auth.state = SIGNED_IN;
  act(() => publishSignInAvailability(true));
});

afterEach(() => {
  cleanup();
  resetAuthConfigForTests();
});

const names = () =>
  [...screen.getByTestId('bar').querySelectorAll('button, a')].map(
    (el) => el.getAttribute('aria-label') ?? el.textContent?.trim(),
  );

function renderPair(look: 'chrome' | 'header' | 'office' = 'header') {
  return render(
    <BugReportProvider>
      <div data-testid="bar">
        <AccountControls look={look} onOpenAccount={vi.fn()} />
      </div>
    </BugReportProvider>,
  );
}

describe('AccountControls', () => {
  it('puts Report a Bug immediately before the account control', () => {
    renderPair();
    expect(names()).toEqual(['Report a Bug', 'Account menu']);
  });

  it('puts Report a Bug immediately before Sign in for a guest where sign-in is offered', () => {
    auth.state = { authLoaded: true, isSignedIn: false, user: null };
    renderPair();
    expect(names()).toEqual(['Report a Bug', 'Sign in']);
  });

  it('opens the one form from Report a Bug', async () => {
    renderPair();
    fireEvent.click(screen.getByRole('button', { name: 'Report a Bug' }));
    expect(await screen.findByRole('dialog', { name: 'Report a Bug' })).toBeTruthy();
  });

  it('draws nothing until the session is read, so neither control moves when the other arrives', () => {
    auth.state = { authLoaded: false, isSignedIn: false, user: null };
    renderPair();
    expect(names()).toEqual([]);
  });

  it('stands Report a Bug alone on a host without sign-in', () => {
    auth.state = { authLoaded: false, isSignedIn: false, user: null };
    act(() => publishSignInAvailability(false));
    renderPair();
    expect(names()).toEqual(['Report a Bug']);
  });

  it('drops Report a Bug from the account menu, as it stands beside it', () => {
    renderPair();
    fireEvent.click(screen.getByRole('button', { name: 'Account menu' }));
    expect(screen.queryByRole('menuitem', { name: 'Report a Bug' })).toBeNull();
    expect(screen.getByRole('menuitem', { name: 'Sign out' })).toBeTruthy();
  });

  it.each([
    ['header', HEADER_ACTION_BTN, 'Report a Bug'],
    ['office', OFFICE_ICON_BUTTON, ''],
  ] as const)('draws Report a Bug in the %s bar’s style', (look, style, text) => {
    renderPair(look);
    const button = screen.getByRole('button', { name: 'Report a Bug' });
    expect(button.className).toContain(style);
    expect(button.textContent).toBe(text);
  });
});
