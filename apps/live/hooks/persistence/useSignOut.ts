import { useCallback } from 'react';
import { useDeferredAuth } from '@/components/providers/deferred-auth';
import { useConfirm } from '@/hooks/ui/useConfirm';
import { track } from '@/lib/telemetry';

// Sign Out as the account menu and Settings offer it (docs/specs/014-identity/auth-and-guest-access.md "Account
// settings"): to the landing page, asking first when the last settings changes could not be saved, for they go with
// the rest. Answers whether the person was signed out.
export function useSignOut(): () => Promise<boolean> {
  const { signOut } = useDeferredAuth();
  const confirm = useConfirm();
  return useCallback(async () => {
    if ((await signOut({ redirectUrl: '/' })) === 'settings-unsent') {
      const leave = await confirm({
        title: 'Sign Out Without Saving Settings?',
        message:
          "The last changes to your settings couldn't be saved to your account. If you sign out now, they are lost.",
        confirmLabel: 'Sign Out',
        cancelLabel: 'Stay Signed In',
      });
      if (!leave) return false;
      await signOut({ redirectUrl: '/', dropUnsentSettings: true });
    }
    track('Session', 'SignedOut');
    return true;
  }, [signOut, confirm]);
}
