'use client';

// The Pages migration's one-time notice (docs/specs/034-text-documents/migration.md "What a person sees"): once the
// document's tabs are in, a document the migration changed says so once in this browser, an article's with Open it.
import { useEffect } from 'react';
import { documentPath } from '@livedoc/api-schema';
import type { PagesRetired } from '@livedoc/document';
import { useToast } from '@/hooks/ui/useToast';
import { assignAppLocation } from '@/lib/app-location';
import { debugLog } from '@/lib/debug-log';
import {
  notePagesRetiredSeen,
  pagesRetiredNoticeOf,
  pagesRetiredSeen,
} from './pages-retired-notice';

export function usePagesRetiredNotice(
  documentId: string | null,
  tabs: readonly { pagesRetired?: PagesRetired }[],
): void {
  const toast = useToast();
  const notice = pagesRetiredNoticeOf(tabs);
  useEffect(() => {
    if (!documentId || !notice || pagesRetiredSeen(localStorage, documentId)) return;
    debugLog('[migrate-pages] notice', { documentId, kind: notice.kind });
    if (notice.kind === 'article')
      toast.action({
        key: `pages-retired:${documentId}`,
        message: notice.message,
        actions: [
          { label: 'Open it', onSelect: () => assignAppLocation(documentPath(notice.documentId)) },
        ],
      });
    else toast.info(notice.message);
    notePagesRetiredSeen(localStorage, documentId);
    // Asked again as the tabs change; the browser's record answers at once after the first time.
  }, [documentId, notice, toast]);
}
