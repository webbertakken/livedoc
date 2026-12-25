'use client';

// Says once, on whatever page a change was refused, that saving is paused, why and until when
// (docs/specs/016-platform/written-rows.md "What a person reads"). The canvas's banner and an office document's save
// status go on saying it.

import { useEffect } from 'react';
import { useToast } from '@/hooks/ui/useToast';
import { useWritesPausedUntil } from '@/hooks/ui/useWritesPausedUntil';
import { pausedUntilTime } from '@/lib/writes-paused';

export const writesPausedMessage = (until: number): string =>
  `Saving is paused until ${pausedUntilTime(until)}: very many changes were made from here today. ` +
  'Keep this tab open and yours are saved then. You can still open, export and delete.';

export function WritesPausedNotice() {
  const until = useWritesPausedUntil();
  const toast = useToast();
  useEffect(() => {
    if (until !== null) toast.warning(writesPausedMessage(until));
  }, [until, toast]);
  return null;
}
