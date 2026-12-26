// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

const signOut = vi.hoisted(() => vi.fn());
vi.mock('@/components/providers/deferred-auth', () => ({ useDeferredAuth: () => ({ signOut }) }));
const track = vi.hoisted(() => vi.fn());
vi.mock('@/lib/telemetry', () => ({ track }));

import { ConfirmProvider } from '@/hooks/ui/useConfirm';
import { useSignOut } from './useSignOut';

const answered = vi.fn();
function SignOutButton() {
  const leave = useSignOut();
  return <button onClick={() => void leave().then(answered)}>Leave</button>;
}
const press = (name: string) => fireEvent.click(screen.getByRole('button', { name }));

function open() {
  render(
    <ConfirmProvider>
      <SignOutButton />
    </ConfirmProvider>,
  );
  press('Leave');
}

afterEach(() => {
  cleanup();
  vi.resetAllMocks();
});

// docs/specs/014-identity/what-a-browser-keeps.md "Settings the server has not confirmed".
describe('useSignOut', () => {
  it('signs out to the landing page without a question when everything was saved', async () => {
    signOut.mockResolvedValue('signed-out');
    open();
    await waitFor(() => expect(answered).toHaveBeenCalledWith(true));
    expect(signOut).toHaveBeenCalledExactlyOnceWith({ redirectUrl: '/' });
    expect(track).toHaveBeenCalledWith('Session', 'SignedOut');
  });

  it('stays signed in when the person will not lose the settings that could not be saved', async () => {
    signOut.mockResolvedValue('settings-unsent');
    open();
    await screen.findByText('Sign Out Without Saving Settings?');
    press('Stay Signed In');
    await waitFor(() => expect(answered).toHaveBeenCalledWith(false));
    expect(signOut).toHaveBeenCalledOnce();
    expect(track).not.toHaveBeenCalled();
  });

  it('signs out without them when the person says so', async () => {
    signOut.mockResolvedValueOnce('settings-unsent').mockResolvedValueOnce('signed-out');
    open();
    await screen.findByText('Sign Out Without Saving Settings?');
    press('Sign Out');
    await waitFor(() => expect(answered).toHaveBeenCalledWith(true));
    expect(signOut).toHaveBeenLastCalledWith({ redirectUrl: '/', dropUnsentSettings: true });
  });
});
