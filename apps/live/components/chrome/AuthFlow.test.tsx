// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// docs/specs/014-identity/auth-and-guest-access.md "Auth surface": signing in leaves the page in place of itself, so
// Back from where it lands never comes back to a sign-in page that would only send the person on again.

const { authClient } = vi.hoisted(() => ({
  authClient: {
    emailOtp: { sendVerificationOtp: vi.fn() },
    signIn: { emailOtp: vi.fn(), social: vi.fn() },
    updateUser: vi.fn(),
  },
}));
vi.mock('@/lib/auth-client', () => ({ authClient }));
const findReturningGuest = vi.hoisted(() => vi.fn(async () => {}));
vi.mock('@/lib/guest-identity', () => ({ findReturningGuest }));
vi.mock('@/lib/auth-config', () => ({
  useAuthConfig: () => ({
    signIn: 'on',
    methods: ['email-code'],
    googleClientId: null,
    emailOutbox: false,
  }),
}));
vi.mock('@/components/providers/deferred-auth', () => ({
  useDeferredAuth: () => ({ authLoaded: true, isSignedIn: false }),
}));
vi.mock('@/hooks/navigation/useAppNavigation', () => ({
  useAppNavigation: () => ({ push: vi.fn(), replace: vi.fn() }),
}));
vi.mock('next/navigation', () => ({
  useSearchParams: () => new URLSearchParams('redirect_url=/explorer'),
}));
vi.mock('@livedoc/account-session', () => ({
  announceAccountChange: vi.fn(),
  writeSignedInHint: vi.fn(),
}));

const { AuthFlow } = await import('./AuthFlow');

let replace: ReturnType<typeof vi.fn>;
let assign: ReturnType<typeof vi.fn>;

beforeEach(() => {
  replace = vi.fn();
  assign = vi.fn();
  vi.stubGlobal('location', { ...window.location, replace, assign });
  authClient.emailOtp.sendVerificationOtp.mockResolvedValue({ error: null });
  authClient.signIn.emailOtp.mockResolvedValue({
    data: { user: { name: 'Ada' } },
    error: null,
  });
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('AuthFlow', () => {
  // docs/specs/014-identity/auth-and-guest-access.md "The guest cookie"
  it('looks for the guest this browser was before, whose documents move on signing in', () => {
    render(<AuthFlow kind="sign-in" />);
    expect(findReturningGuest).toHaveBeenCalled();
  });

  it('leaves a signed-in page in place of itself, never pushing it onto history', async () => {
    render(<AuthFlow kind="sign-in" />);
    fireEvent.change(screen.getByLabelText('Email'), { target: { value: 'ada@example.com' } });
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Send code' }));
    });
    await act(async () => {
      fireEvent.change(screen.getByLabelText('8-character code'), {
        target: { value: 'k7qm-4xpb' },
      });
    });
    expect(replace).toHaveBeenCalledWith('/explorer');
    expect(assign).not.toHaveBeenCalled();
  });

  const askForCode = async () => {
    render(<AuthFlow kind="sign-in" />);
    fireEvent.change(screen.getByLabelText('Email'), { target: { value: 'ada@example.com' } });
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Send code' }));
    });
  };

  it('still takes the last code when no new one can be sent, and says when one can', async () => {
    const nextAt = Date.now() + 40 * 60_000;
    authClient.emailOtp.sendVerificationOtp.mockResolvedValue({
      error: { code: 'CODES_USED_UP', status: 429, nextAt },
    });

    await askForCode();

    expect(screen.getByText(/was sent several codes already/)).toBeTruthy();
    const again = screen.getByRole('button', { name: /^Send a new code (tomorrow )?at / });
    expect((again as HTMLButtonElement).disabled).toBe(true);
    await act(async () => {
      fireEvent.change(screen.getByLabelText('8-character code'), {
        target: { value: 'K7QM-4XPB' },
      });
    });
    expect(authClient.signIn.emailOtp).toHaveBeenCalledWith({
      email: 'ada@example.com',
      otp: 'K7QM4XPB',
    });
  });

  it('says when a new address can ask again, without claiming to know whether this is one', async () => {
    authClient.emailOtp.sendVerificationOtp.mockResolvedValue({
      data: { success: true, newAddressesFrom: Date.now() + 60_000 },
      error: null,
    });

    await askForCode();

    expect(screen.getByText(/If yours has no account yet, no code comes now/)).toBeTruthy();
  });

  it('stays on the email when the code could not be sent', async () => {
    authClient.emailOtp.sendVerificationOtp.mockResolvedValue({
      error: { code: 'EMAIL_SEND_FAILED', status: 502 },
    });

    await askForCode();

    expect(screen.getByText(/couldn't send the code/)).toBeTruthy();
    expect(screen.getByLabelText('Email')).toBeTruthy();
  });
});
