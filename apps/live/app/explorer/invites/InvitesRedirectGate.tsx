'use client';

import { useEffect } from 'react';
import { useAppNavigation } from '@/hooks/navigation/useAppNavigation';
import { useSignInAvailable } from '@/lib/auth-config';
import { useExplorer } from '../ExplorerContext';
import { ExplorerPane } from '../ExplorerPane';

// Invites are team-only (docs/specs/013-workspace/teams.md), so a signed-out visitor has nothing
// to see here. Once auth has settled, bounce them to sign-in with a
// `redirect_url` back to this page so they land on their invites after
// signing in or registering. Signed-in invitees see their pending
// invites automatically — the worker connects invites by the verified
// email the app forwards (no link to claim). Hosts without sign-in
// (a self-host with no keys) have no teams, so we leave the pane be there.
export function InvitesRedirectGate() {
  const { authLoaded, accountId, selected } = useExplorer();
  const signInAvailable = useSignInAvailable();
  // Full page loads once a newer build is live (docs/specs/016-platform/stale-builds.md).
  const router = useAppNavigation();
  // A drawn design moves on from here without another page, which leaves this one mounted.
  const signedOut = authLoaded && !accountId && signInAvailable && selected.kind === 'invites';

  useEffect(() => {
    if (signedOut) {
      router.replace('/sign-in/?redirect_url=/explorer/invites');
    }
  }, [signedOut, router]);

  // Hold the pane back while we redirect so the invites UI doesn't
  // flash for a guest before the bounce lands.
  if (!authLoaded || signedOut) return null;
  return <ExplorerPane />;
}
