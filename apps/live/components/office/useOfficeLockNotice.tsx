'use client';

// What a locked tab says on an office surface (docs/specs/006-document/locked-tabs.md "Somebody who is typing"): that
// it was locked, for a while, to whoever had it open; and that the last changes came too late, for as long as they wait
// in this browser. Once the tab is unlocked, `resend` sends those.
import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  LOCK_ARRIVED_NOTICE,
  LOCK_REFUSED_NOTICE,
  type OfficeLock,
} from '@/lib/office/office-lock';
import { debugLog } from '@/lib/debug-log';

/** How long a lock that arrived is said (ms, (default)). */
export const LOCK_ARRIVED_MS = 10_000;
/** How long after the unlock the changes kept here are sent (ms, (default)). */
export const LOCK_RESEND_MS = 500;

type Said = 'arrived' | 'refused' | null;

export function useOfficeLockNotice(lock: OfficeLock | null, resend: () => void) {
  const locked = lock !== null;
  const [was, setWas] = useState(locked);
  const [said, setSaid] = useState<Said>(null);
  if (was !== locked) {
    setWas(locked);
    // Changes kept here stay said until they are sent.
    if (said !== 'refused') setSaid(locked ? 'arrived' : null);
  }
  useEffect(() => {
    if (said !== 'arrived') return undefined;
    const timer = window.setTimeout(() => setSaid(null), LOCK_ARRIVED_MS);
    return () => window.clearTimeout(timer);
  }, [said]);
  useEffect(() => {
    if (said !== 'refused' || locked) return undefined;
    const timer = window.setTimeout(() => {
      debugLog('[office] kept changes sent after unlock');
      setSaid(null);
      resend();
    }, LOCK_RESEND_MS);
    return () => window.clearTimeout(timer);
  }, [said, locked, resend]);
  const refused = useCallback(() => {
    debugLog('[office] change refused by lock');
    setSaid('refused');
  }, []);
  const notice =
    said === null ? null : (
      <p
        role="status"
        className="border-b border-(--office-line) bg-(--office-chrome) px-4 py-2 text-center text-body text-(--office-ink)"
      >
        {said === 'refused' ? LOCK_REFUSED_NOTICE : LOCK_ARRIVED_NOTICE}
      </p>
    );
  return useMemo(() => ({ notice, refused }), [notice, refused]);
}
