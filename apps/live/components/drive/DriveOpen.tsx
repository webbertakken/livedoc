'use client';

// /drive/open: the Drive UI integration's Open URL
// (docs/specs/022-drive-mirror/drive-mirror.md, "Open with"). Google passes
// `state`; this reads the file and opens the document, offers **Import a copy**
// (or **Import as new document** for a copy of a mirrored file), or says the
// file cannot be opened.

import { useEffect, useState, useSyncExternalStore } from 'react';
import { Button } from '@livedoc/ui';
import { ApiError } from '@/lib/api/core';
import { apiDriveToken } from '@/lib/api/drive';
import { useAccountApiBootstrap } from '@/hooks/persistence/useAccountApiBootstrap';
import { googleClientId } from '@/lib/drive/config';
import { requestBrowserAccessToken } from '@/lib/drive/google-scripts';
import { driveWarn } from '@/lib/drive/log';
import {
  openWithTelemetryType,
  parseOpenState,
  type OpenWithImportReason,
  type OpenWithOutcome,
  type OpenWithState,
} from '@/lib/drive/open-with-state';
import { track } from '@/lib/telemetry';
import { Body, Heading, LandingCard, PrimaryLink } from '@/components/chrome/LandingCard';
import { useDriveMirror } from './drive-mirror-context';

const loadOpenWith = () => import('@/lib/drive/open-with-browser');

const noSubscription = () => () => {};
let cachedSearch = '';
let cachedState: OpenWithState | null = null;
const readState = (): OpenWithState | null => {
  if (window.location.search !== cachedSearch) {
    cachedSearch = window.location.search;
    cachedState = parseOpenState(cachedSearch);
  }
  return cachedState;
};
const beforeHydration = (): OpenWithState | null | undefined => undefined;
// This page's own path and query, for the sign-in return; empty while
// prerendering, where there is no window.
const readHere = () => `${window.location.pathname}${window.location.search}`;
const hereBeforeHydration = () => '';

type Phase =
  | { kind: 'loading' }
  | { kind: 'needs-access' }
  | { kind: 'outcome'; outcome: OpenWithOutcome }
  | { kind: 'importing' }
  | { kind: 'import-failed' };

export function DriveOpen() {
  const { authLoaded, isSignedIn, accountId } = useAccountApiBootstrap();
  const drive = useDriveMirror();
  const state = useSyncExternalStore(noSubscription, readState, beforeHydration);
  const here = useSyncExternalStore(noSubscription, readHere, hereBeforeHydration);
  const [phase, setPhase] = useState<Phase>({ kind: 'loading' });
  const [token, setToken] = useState<string | null>(null);

  // Beside the token, which takes a round trip or a click; one that does not load is told of where it is used, below.
  useEffect(() => {
    if (accountId && state) void loadOpenWith().catch(() => undefined);
  }, [accountId, state]);

  // A token: the broker's, or a click away in browser-only mode.
  useEffect(() => {
    if (!accountId || drive.mode !== 'broker' || token) return;
    let live = true;
    void apiDriveToken(accountId)
      .then((t) => live && setToken(t.accessToken))
      .catch((err: unknown) => {
        if (!live) return;
        if (err instanceof ApiError && (err.status === 404 || err.status === 409)) {
          setPhase({ kind: 'needs-access' });
        } else setPhase({ kind: 'outcome', outcome: { kind: 'error', reason: 'unreadable' } });
      });
    return () => {
      live = false;
    };
  }, [accountId, drive.mode, token]);

  useEffect(() => {
    if (!token || !state || !accountId) return;
    let live = true;
    void loadOpenWith()
      .then(({ openWithInBrowser }) => openWithInBrowser(accountId, token).resolve(state))
      .then((outcome) => {
        if (!live) return;
        track('Drive', 'Opened', openWithTelemetryType(outcome));
        if (outcome.kind === 'open')
          window.location.assign(`/document/${encodeURIComponent(outcome.documentId)}`);
        else setPhase({ kind: 'outcome', outcome });
      })
      .catch((err: unknown) => {
        driveWarn('open-with-failed', { error: err instanceof Error ? err.message : String(err) });
        if (live) setPhase({ kind: 'outcome', outcome: { kind: 'error', reason: 'unreadable' } });
      });
    return () => {
      live = false;
    };
  }, [token, state, accountId]);

  const allowAccess = async () => {
    if (drive.mode === 'browser') {
      setToken((await requestBrowserAccessToken(googleClientId, () => Date.now(), '')).accessToken);
      return;
    }
    await drive.connect();
  };

  const importCopy = async (reason: OpenWithImportReason) => {
    if (!token || !state || !accountId) return;
    setPhase({ kind: 'importing' });
    try {
      const { openWithInBrowser } = await loadOpenWith();
      const id = await openWithInBrowser(accountId, token).importCopy(state, reason);
      window.location.assign(`/document/${encodeURIComponent(id)}`);
    } catch (err) {
      driveWarn('open-with-import-failed', {
        error: err instanceof Error ? err.message : String(err),
      });
      setPhase({ kind: 'import-failed' });
    }
  };

  if (authLoaded && !isSignedIn) {
    const back = encodeURIComponent(here);
    return (
      <LandingCard>
        <Heading>Sign in to open this document</Heading>
        <Body>
          Files from Google Drive open in your LiveDoc account. We&apos;ll bring you right back.
        </Body>
        <PrimaryLink href={`/sign-in/?redirect_url=${back}`}>Sign in</PrimaryLink>
      </LandingCard>
    );
  }
  if (
    state === null ||
    (authLoaded && isSignedIn && drive.mode === 'off' && drive.status.state !== 'starting')
  ) {
    return <CannotOpen />;
  }
  if (phase.kind === 'needs-access') {
    return (
      <LandingCard>
        <Heading>Allow LiveDoc to read this file</Heading>
        <Body>Connect Google Drive once, and files open straight from Drive.</Body>
        <div className="mt-5 flex justify-center">
          <Button size="md" onClick={() => void allowAccess()}>
            Allow access
          </Button>
        </div>
      </LandingCard>
    );
  }
  if (phase.kind === 'outcome' && phase.outcome.kind === 'error') return <CannotOpen />;
  if (phase.kind === 'outcome' && phase.outcome.kind === 'import') {
    const { reason, name } = phase.outcome;
    // A copy of one of your mirrored files (docs/specs/022-drive-mirror/drive-mirror.md,
    // "Copies made in Drive"): a new document, never the original.
    const copy = reason === 'copy';
    return (
      <LandingCard>
        <Heading>{name}</Heading>
        <Body>
          {copy
            ? 'This is a copy made in Google Drive. Import it as a new document to open it here; the original stays as it is.'
            : "This document isn't in your LiveDoc. Import a copy to open it here."}
        </Body>
        <div className="mt-5 flex justify-center">
          <Button size="md" onClick={() => void importCopy(reason)}>
            {copy ? 'Import as new document' : 'Import a copy'}
          </Button>
        </div>
      </LandingCard>
    );
  }
  if (phase.kind === 'import-failed') {
    return (
      <LandingCard>
        <Heading>The copy couldn&apos;t be made</Heading>
        <Body>The file isn&apos;t a readable LiveDoc document.</Body>
        <PrimaryLink href="/explorer">Go to Explorer</PrimaryLink>
      </LandingCard>
    );
  }
  return (
    <LandingCard>
      <Body>{phase.kind === 'importing' ? 'Importing…' : 'Opening from Google Drive…'}</Body>
    </LandingCard>
  );
}

function CannotOpen() {
  return (
    <LandingCard>
      <Heading>This file can&apos;t be opened in LiveDoc</Heading>
      <Body>It isn&apos;t a LiveDoc file, or LiveDoc can&apos;t read it.</Body>
      <PrimaryLink href="/explorer">Go to Explorer</PrimaryLink>
    </LandingCard>
  );
}
