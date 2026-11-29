'use client';

// File > Language (docs/specs/034-text-documents/tools.md "Language"): the document's language, read live from the
// document map (anyone's choice shows at once); an Editor chooses it in the Language dialog, kept as one write outside
// the writing's undo, as the summary is, counted when it changed. Null while none is set: the browser's then.
import { useCallback, useState, useSyncExternalStore, type ReactNode, type RefObject } from 'react';
import type * as Y from 'yjs';
import { TextDocumentState } from '@livedoc/text-documents';
import { debugLog } from '@/lib/debug-log';
import { lazyPart } from '@/lib/lazy-part';
import type { OfficeActions } from '@/lib/office/office-catalogue';
import { track } from '@/lib/telemetry';

export const LANGUAGE_ITEM = 'language';

// Drawn only when asked for: loaded on first use (performance.md "Loaded on first use").
const TextDocumentLanguageDialog = lazyPart('TextDocumentLanguageDialog', () =>
  import('./TextDocumentLanguageDialog').then((m) => m.TextDocumentLanguageDialog),
);

const noSubscription = () => () => {};
const browserLanguage = () => (typeof navigator === 'undefined' ? 'en' : navigator.language);

export function useTextDocumentLanguage({
  liveDoc,
  ready,
  canEdit,
  onClosed,
}: {
  liveDoc: RefObject<Y.Doc | null>;
  ready: boolean;
  canEdit: boolean;
  // Gives the writing the keys back once the dialog is gone.
  onClosed: () => void;
}): { language: string | null; actions: OfficeActions; dialog: ReactNode } {
  const subscribe = useCallback(
    (notify: () => void) => {
      const doc = liveDoc.current;
      if (!ready || !doc) return noSubscription();
      const meta = TextDocumentState.metaType(doc);
      meta.observe(notify);
      return () => meta.unobserve(notify);
    },
    [liveDoc, ready],
  );
  const read = useCallback(() => {
    const doc = liveDoc.current;
    return ready && doc ? TextDocumentState.language(doc) : null;
  }, [liveDoc, ready]);
  const language = useSyncExternalStore(subscribe, read, () => null);
  const [open, setOpen] = useState(false);

  const close = useCallback(() => {
    setOpen(false);
    onClosed();
  }, [onClosed]);

  const choose = useCallback(
    (tag: string) => {
      close();
      const doc = liveDoc.current;
      if (!canEdit || !doc || !TextDocumentState.setLanguage(doc, tag)) return;
      track('Tab', 'Changed', 'TextDocumentLanguage');
      debugLog('[text-document] language set', { tag });
    },
    [canEdit, close, liveDoc],
  );

  const actions: OfficeActions = canEdit
    ? { [LANGUAGE_ITEM]: { run: () => setOpen(true), disabled: !ready } }
    : {};
  const dialog = open ? (
    <TextDocumentLanguageDialog
      current={language}
      locale={browserLanguage()}
      onChoose={choose}
      onClose={close}
    />
  ) : null;
  return { language, actions, dialog };
}
