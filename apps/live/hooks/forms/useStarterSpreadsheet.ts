'use client';

// The responses spreadsheet a sheet starter makes (docs/specs/029-sheets/plan-links.md "Form responses"): made and
// connected to the new Form tab before the tab changes. A document kept only in This Browser has no server copy a
// spreadsheet can connect to, so it offers none and the starter's form answers nowhere yet.
import { useCallback } from 'react';
import { useIsOfflineDocument } from '@/hooks/persistence/useIsOfflineDocument';
import { useLatest } from '@/hooks/ui/useLatest';
import type { SpreadsheetPlace } from '@/lib/spreadsheet/create-spreadsheet';
import { SPREADSHEET_MAKE_FAILED } from '@/lib/spreadsheet/spreadsheet-made';
import type {
  makeResponsesSpreadsheet,
  ResponsesSheet,
} from '@/lib/spreadsheet/responses-spreadsheet';

// Loaded when a starter makes one, so the editor's first load stays lean.
const makeOnDemand: typeof makeResponsesSpreadsheet = async (ownerId, request) =>
  (await import('@/lib/spreadsheet/responses-spreadsheet')).makeResponsesSpreadsheet(
    ownerId,
    request,
  );

export function useStarterSpreadsheet({
  ownerId,
  documentId,
  place,
  toast,
  make = makeOnDemand,
}: {
  ownerId: string;
  documentId: string | null;
  place: SpreadsheetPlace;
  toast: (message: string) => void;
  // Injected by tests.
  make?: typeof makeResponsesSpreadsheet;
}): ((heading: string, formTabId: string) => Promise<ResponsesSheet | null>) | undefined {
  const offline = useIsOfflineDocument(documentId);
  const latest = useLatest({ ownerId, documentId, place, toast, make });
  const run = useCallback(
    async (heading: string, formTabId: string) => {
      const {
        ownerId: owner,
        documentId: id,
        place: where,
        toast: say,
        make: build,
      } = latest.current;
      try {
        if (!id) throw new Error('form not on the server');
        return await build(owner, {
          heading,
          form: { documentId: id, tabId: formTabId },
          place: where,
        });
      } catch (error) {
        console.warn('[forms] form.starter_spreadsheet.failed', { reason: String(error) });
        say(SPREADSHEET_MAKE_FAILED);
        return null;
      }
    },
    [latest],
  );
  return documentId && !offline ? run : undefined;
}
