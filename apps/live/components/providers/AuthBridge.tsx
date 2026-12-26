'use client';

// Auth for the whole app tree (docs/specs/014-identity/auth-and-guest-access.md). Reads the session once on
// every load, guests included (D25), and publishes it as DeferredAuthState:
//
//   unsettled ──session read──▶ guest | signed-in | guest-offline
//   signed-in ──sign-out, or the token endpoint answers 401──▶ guest
//   any ──another tab announces an account change──▶ read again
//   guest-offline ──the browser comes back online──▶ read again
//
// Every way an account leaves this browser runs through here, and each forgets what the browser kept of it
// (lib/forget-account.ts; docs/specs/014-identity/what-a-browser-keeps.md): signing out, deleting the account, and a
// session found to have ended. A session that could not be read is no ending, and forgets nothing.
//
// The read also settles whether this host offers sign-in at all (auth-config.ts): `/api/auth/*` answers 404 on a
// guest-only host. Plain `fetch` through `@livedoc/account-session`: no sign-in library on any page's first
// load. The guest migration that follows a sign-in is the api bootstrap's (useAccountApiBootstrap).

import {
  announceAccountChange,
  createTokenProvider,
  onAccountChange,
  readSession,
  readSignedInHint,
  signOut as endSession,
  writeSignedInHint,
  type SessionState,
} from '@livedoc/account-session';
import { usePathname } from 'next/navigation';
import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import { useLatest } from '@/hooks/ui/useLatest';
import { resolveProfilePicture } from '@/lib/account-avatar';
import { apiDeleteAccount } from '@/lib/api/self';
import { API_BASE } from '@/lib/api/base';
import { publishSignInAvailability } from '@/lib/auth-config';
import { sessionReadFetch, WORKBENCH_ROUTE } from '@/lib/boot-session-read';
import { publishFirstSession } from '@/lib/first-session';
import { debugLog } from '@/lib/debug-log';
import { forgetAccount, settleBrowserAccount } from '@/lib/forget-account';
import { sendUnsentPreferences } from '@/lib/preferences-sync';
import { readUserPreferences } from '@/lib/user-preferences';
import {
  DEFERRED_AUTH_DEFAULT,
  DEFERRED_AUTH_GUEST,
  DEFERRED_AUTH_PENDING,
  DeferredAuthContext,
  type DeferredAuthState,
} from './deferred-auth';

// The workbench page (docs/specs/013-workspace/workbench-embeds.md) is
// signed in by its workbench session, never by a browser session: the bridge stands down there and the state holds
// DEFERRED_AUTH_PENDING, so nothing above the page reads as a settled guest. WorkbenchAuthBridge publishes the
// session to the editor beneath. The route is lib/boot-session-read.ts's, whose early read stands down there too.

type Settled = SessionState;

export function AuthBridge({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const workbenchRoute = pathname?.startsWith(WORKBENCH_ROUTE) === true;
  const [bridge, setBridge] = useState<BridgeState>(UNSETTLED);
  const { session } = bridge;
  const sessionRef = useLatest(session);

  const settle = useCallback((next: Settled) => {
    // Whose browser this is settles first, while the hint still says who was here: from then on its settings are the
    // account's own.
    const { settingsLost } =
      next.status === 'unreachable'
        ? { settingsLost: false }
        : settleBrowserAccount(next.status === 'signed-in' ? next.user.id : null);
    if (next.status === 'off') publishSignInAvailability(false);
    else if (next.status !== 'unreachable') publishSignInAvailability(true);
    if (next.status === 'signed-in') writeSignedInHint(true);
    else if (next.status !== 'unreachable') writeSignedInHint(false);
    setBridge((prev) => advance(prev, next, settingsLost));
  }, []);

  // This page's own sign-out or deletion: not an ending to announce.
  const endHere = useCallback(() => {
    setBridge({ session: { status: 'signed-out' }, ended: false, settingsLost: false });
    writeSignedInHint(false);
  }, []);

  const tokens = useMemo(
    () =>
      createTokenProvider({
        apiBase: API_BASE,
        // The session ended elsewhere (signed out in another browser, expired, revoked).
        onSignedOut: () => {
          debugLog('[auth] session_ended source=token');
          settle({ status: 'signed-out' });
        },
      }),
    [settle],
  );

  const read = useCallback(
    () =>
      // The first read takes the one the page's HTML started (lib/boot-session-read.ts).
      readSession({ apiBase: API_BASE, fetch: sessionReadFetch }).then((next) => {
        if (next.status !== 'signed-in') tokens.clear();
        debugLog(`[auth] session_read status=${next.status}`);
        settle(next);
        // Told outside React too: at a document's address this render waits for the editor to hydrate.
        publishFirstSession({
          accountId: next.status === 'signed-in' ? next.user.id : null,
          getToken: tokens.getToken,
        });
      }),
    [settle, tokens],
  );

  useEffect(() => {
    if (workbenchRoute) return;
    // A browser whose last session was signed in asks for its token beside the session read, so the page's first
    // data request has it when the session answers rather than one round trip later
    // (docs/specs/016-platform/web-performance.md "The open path asks in parallel"). It only prepares: nothing is
    // signed in until the read says so, and a read that answers signed out drops it (read, above).
    if (readSignedInHint() === true) {
      debugLog('[auth] token_asked_early source=hint');
      void tokens.getToken();
    }
    void read();
    const stop = onAccountChange(() => void read());
    const onOnline = () => {
      if (sessionRef.current?.status === 'unreachable') void read();
    };
    window.addEventListener('online', onOnline);
    return () => {
      stop();
      window.removeEventListener('online', onOnline);
    };
  }, [workbenchRoute, read, sessionRef, tokens]);

  const state = useMemo<DeferredAuthState>(() => {
    if (!session) return DEFERRED_AUTH_DEFAULT;
    if (session.status !== 'signed-in') {
      const { ended: sessionEnded, settingsLost } = bridge;
      return sessionEnded || settingsLost
        ? { ...DEFERRED_AUTH_GUEST, sessionEnded, settingsLost }
        : DEFERRED_AUTH_GUEST;
    }
    const { user } = session;
    // The account leaves this browser from this page, and every other tab is told.
    const leave = async (how: { deleted: boolean }) => {
      tokens.clear();
      const { done } = forgetAccount(user.id, how);
      writeSignedInHint(false);
      announceAccountChange(false);
      await done;
      endHere();
    };
    return {
      authLoaded: true,
      isSignedIn: true,
      accountId: user.id,
      user: {
        id: user.id,
        name: user.name.trim() || null,
        email: user.email,
        createdAt: user.createdAt,
        pictureUrl: resolveProfilePicture(user),
      },
      getToken: tokens.getToken,
      refreshSession: async () => {
        await read();
        announceAccountChange(true);
      },
      signOut: async (opts) => {
        // While the session still stands: nobody can send them after it.
        const saved = await sendUnsentPreferences(user.id, readUserPreferences());
        if (!saved) {
          console.warn(`[auth] settings_unsent dropped=${opts?.dropUnsentSettings === true}`);
          if (!opts?.dropUnsentSettings) return 'settings-unsent';
        }
        if (!(await endSession({ apiBase: API_BASE }))) console.warn('[auth] sign_out_failed');
        await leave({ deleted: false });
        if (opts?.redirectUrl) window.location.assign(opts.redirectUrl);
        return 'signed-out';
      },
      deleteAccount: async () => {
        // A fresh token first: after verifying again, the held one still carries the old sign-in time.
        await tokens.getToken({ skipCache: true });
        const outcome = await apiDeleteAccount();
        if (outcome === 'deleted') await leave({ deleted: true });
        return outcome;
      },
    };
  }, [session, bridge, endHere, tokens, read]);

  return (
    <DeferredAuthContext.Provider value={workbenchRoute ? DEFERRED_AUTH_PENDING : state}>
      {children}
    </DeferredAuthContext.Provider>
  );
}

type BridgeState = {
  session: Settled | null;
  // A signed-in session ended without this page signing out.
  ended: boolean;
  // Settings the server had not confirmed went with an account whose session had ended.
  settingsLost: boolean;
};
const UNSETTLED: BridgeState = { session: null, ended: false, settingsLost: false };

// The next bridge state for a settled read: a signed-in session followed by a signed-out (or sign-in-off) answer has
// ended elsewhere; a signed-in answer clears that. The same answer keeps the state object.
function advance(prev: BridgeState, next: Settled, lostNow: boolean): BridgeState {
  const endedNow =
    prev.session?.status === 'signed-in' && (next.status === 'signed-out' || next.status === 'off');
  const signedIn = next.status === 'signed-in';
  const ended = !signedIn && (prev.ended || endedNow);
  const settingsLost = !signedIn && (prev.settingsLost || lostNow);
  const session = sameSession(prev.session, next) ? prev.session : next;
  const same =
    session === prev.session && ended === prev.ended && settingsLost === prev.settingsLost;
  return same ? prev : { session, ended, settingsLost };
}

// The same answer as before, so consumers keep the state they hold (a re-read on every tab focus or nudge must
// not re-render the app).
function sameSession(prev: Settled | null, next: Settled): boolean {
  if (!prev || prev.status !== next.status) return false;
  if (prev.status !== 'signed-in' || next.status !== 'signed-in') return true;
  const a = prev.user;
  const b = next.user;
  return (
    a.id === b.id &&
    a.name === b.name &&
    a.email === b.email &&
    a.emailVerified === b.emailVerified &&
    a.image === b.image
  );
}
