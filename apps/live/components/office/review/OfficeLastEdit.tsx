'use client';

// The save status's "Last edit was 5 minutes ago by Ada" (docs/specs/034-text-documents/editing-surface.md "The title
// row"; docs/specs/035-pdf-documents/version-history.md "The mode"): read once as the details open, a link that opens
// version history. Nothing until it is read, and nothing when it cannot be.
import { useEffect, useRef, useState } from 'react';
import type { TextDocumentLastEditDto } from '@livedoc/api-schema';
import { debugLog } from '@/lib/debug-log';
import { lastEditWords } from '@/lib/text-document/text-document-last-edit';

export function OfficeLastEdit({
  read,
  onOpen,
  now = Date.now,
}: {
  /** Reads the tab's last edit: null before any. */
  read: () => Promise<TextDocumentLastEditDto | null>;
  /** Opens version history. */
  onOpen: () => void;
  now?: () => number;
}) {
  const [edit, setEdit] = useState<TextDocumentLastEditDto | null>(null);
  // Read once, as the details open: a reader made afresh by each draw of the host never reads again.
  const reader = useRef(read);
  useEffect(() => {
    let live = true;
    reader.current().then(
      (answer) => {
        if (live) setEdit(answer);
      },
      (error: unknown) => debugLog('[office] last edit unread', { error: String(error) }),
    );
    return () => {
      live = false;
    };
  }, []);
  if (!edit) return null;
  return (
    <button
      type="button"
      onClick={onOpen}
      className="mt-2 text-left text-(--office-primary) underline outline-none hover:no-underline focus-visible:ring-2 focus-visible:ring-(--office-focus)"
    >
      {lastEditWords(edit, now())}
    </button>
  );
}
