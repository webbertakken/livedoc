'use client';

// The account control with Report a Bug right beside it (docs/specs/004-interface-design/report-a-bug-entries.md
// "Beside the account"): one pair on every page that has an account control, so reporting is always one press away.
// Report a Bug waits for what the account control waits for, the session read, so neither moves when the other
// arrives; on a host without sign-in it stands alone where the account would be.

import { useDeferredAuth } from '@/components/providers/deferred-auth';
import { ReportBugButton, type ReportBugLook } from '@/components/bug-report/ReportBugButton';
import { useSignInMode } from '@/lib/auth-config';
import { AuthControls } from './AuthControls';

export function AccountControls({
  onOpenAccount,
  look,
  labelled = false,
}: {
  onOpenAccount?: () => void;
  look: ReportBugLook;
  // Button Labels, in the editor's actions group.
  labelled?: boolean;
}) {
  const { authLoaded } = useDeferredAuth();
  const signInMode = useSignInMode();
  const settled = authLoaded || signInMode === 'off';
  return (
    <>
      {settled ? <ReportBugButton look={look} labelled={labelled} /> : null}
      <AuthControls onOpenAccount={onOpenAccount} />
    </>
  );
}
