'use client';

// Extensions > Agents (docs/specs/034-text-documents/editing-surface.md "Extensions holds Agents"): for everyone who sees
// the document, its dialog (loaded on first use), counted as it opens; closed, the writing has the keys back.
import { useCallback, useState, type ReactNode } from 'react';
import { lazyPart } from '@/lib/lazy-part';
import type { OfficeActions } from '@/lib/office/office-catalogue';
import { track } from '@/lib/telemetry';

export const AGENTS_ITEM = 'agents';

const TextDocumentAgentsDialog = lazyPart('TextDocumentAgentsDialog', () =>
  import('./TextDocumentAgentsDialog').then((m) => m.TextDocumentAgentsDialog),
);

export function useTextDocumentAgents({
  documentId,
  onClosed,
}: {
  documentId: string;
  onClosed: () => void;
}): { actions: OfficeActions; dialog: ReactNode } {
  const [open, setOpen] = useState(false);
  const close = useCallback(() => {
    setOpen(false);
    onClosed();
  }, [onClosed]);
  const actions: OfficeActions = {
    [AGENTS_ITEM]: {
      run: () => {
        track('UI', 'Opened', 'TextDocumentAgents');
        setOpen(true);
      },
    },
  };
  const dialog = open ? <TextDocumentAgentsDialog documentId={documentId} onClose={close} /> : null;
  return { actions, dialog };
}
