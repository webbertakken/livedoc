'use client';

// The office dialogs loaded on first use (docs/specs/034-text-documents/performance.md "Loaded on first use"): one
// part each, shared by every place that opens it, so each is fetched once and prefetched once.
import { useState, type ComponentProps } from 'react';
import { lazyPart } from '@/lib/lazy-part';
import type { OfficeDialog as OfficeDialogNow } from './OfficeDialog';

/** The Insert emoji dialog: Insert › Emoji, a tab's emoji, a comment's More emoji. */
export const OfficeEmojiDialogPart = lazyPart('OfficeEmojiDialog', () =>
  import('./OfficeEmojiDialog').then((m) => m.OfficeEmojiDialog),
);

const OfficeDialogPart = lazyPart('OfficeDialog', () =>
  import('./OfficeDialog').then((m) => m.OfficeDialog),
);

/** Prefetches the office dialog (a control that opens one met by a pointer or focus). */
export const prefetchOfficeDialog = (): Promise<boolean> => OfficeDialogPart.prefetch();

/**
 * The office dialog for one that only confirms or reports: nothing until it first opens, then mounted from there, so
 * it closes as the dialog does (focus handed back).
 */
export function OfficeDialogOnFirstUse(props: ComponentProps<typeof OfficeDialogNow>) {
  const [opened, setOpened] = useState(props.open);
  if (props.open && !opened) setOpened(true);
  return opened ? <OfficeDialogPart {...props} /> : null;
}
