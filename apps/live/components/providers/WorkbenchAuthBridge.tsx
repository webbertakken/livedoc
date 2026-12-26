'use client';

// Signs the editor in as the workbench session's person (docs/specs/013-workspace/workbench-embeds.md): a
// nested DeferredAuthContext with the session's
// identity, the session itself in WorkbenchSessionContext, and the `lvw_` secret as the api client's
// token. The provider and the confinement are in place before any child's layout effect runs, so the
// editor's first request already presents the session (and is judged by the allow-list).
import { useLayoutEffect, useMemo, type ReactNode, type RefObject } from 'react';
import { readSignedInHint } from '@livedoc/account-session';
import type { WorkbenchConfinementSession } from '@livedoc/api-schema';
import { registerTokenProvider, setWorkbenchConfinement } from '@/lib/api/core';
import { useLatest } from '@/hooks/ui/useLatest';
import { settleBrowserAccount } from '@/lib/forget-account';
import { DeferredAuthContext, type DeferredAuthState } from './deferred-auth';
import { WorkbenchSessionContext, type WorkbenchSession } from './workbench-session-context';

export function WorkbenchAuthBridge({
  session,
  children,
}: {
  session: WorkbenchSession;
  children: ReactNode;
}) {
  // Renewal swaps the secret; the provider and the published getter read the newest one.
  const secretRef = useLatest(session.secret);
  const { person } = session;
  // What the api's allow-list judges every request by: the document scope's one document, or the workspace.
  const confinement = useMemo<WorkbenchConfinementSession>(
    () =>
      session.scope === 'document' && session.documentId !== null
        ? { scope: 'document', documentId: session.documentId, ownerId: person.id }
        : { scope: 'workspace', documentId: null, ownerId: person.id },
    [session.scope, session.documentId, person.id],
  );

  const auth = useMemo<DeferredAuthState>(
    () => ({
      authLoaded: true,
      isSignedIn: true,
      accountId: person.id,
      user: {
        id: person.id,
        name: person.name,
        email: null,
        createdAt: null,
        pictureUrl: person.pictureUrl,
      },
      getToken: async () => secretRef.current,
      signOut: async () => 'signed-out',
      deleteAccount: null,
    }),
    [person, secretRef],
  );

  return (
    <DeferredAuthContext.Provider value={auth}>
      <WorkbenchSessionContext.Provider value={session}>
        {/* First: siblings' layout effects run in order, and a child's before its parent's, so this
            leaf's run before any in the editor (its bootstrap fetches from one). */}
        <SessionCredentials
          personId={person.id}
          secretRef={secretRef}
          secret={session.secret}
          confinement={confinement}
        />
        {children}
      </WorkbenchSessionContext.Provider>
    </DeferredAuthContext.Provider>
  );
}

function SessionCredentials({
  personId,
  secretRef,
  secret,
  confinement,
}: {
  personId: string;
  secretRef: RefObject<string>;
  secret: string;
  confinement: WorkbenchConfinementSession;
}) {
  // The frame's storage is the session's person's, apart from the browser's own (docs/specs/014-identity/
  // what-a-browser-keeps.md). Where a browser does not keep them apart, whoever is signed in there keeps theirs.
  useLayoutEffect(() => {
    if (readSignedInHint() !== true) settleBrowserAccount(personId);
  }, [personId]);
  useLayoutEffect(() => registerTokenProvider(async () => secretRef.current), [secretRef]);
  // Set on mount and on every renewal; never cleared, so a dead bearer keeps refusing locally.
  useLayoutEffect(() => {
    setWorkbenchConfinement(confinement);
  }, [confinement, secret]);
  return null;
}
