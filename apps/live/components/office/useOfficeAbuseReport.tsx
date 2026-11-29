'use client';

// Help > Report abuse (docs/specs/016-platform/abuse-reports.md "Where"), one for every office kind: bound only where
// the deployment takes abuse reports and the kind says where its content is, so unbound it is not drawn. Open to every
// share level. Where is read on opening (the tab, the selection then); the form loads on first use.
import { useMemo, useState, type ReactNode } from 'react';
import { useCapabilities } from '@/hooks/persistence/useCapabilities';
import type { AbuseReportPlace } from '@/lib/abuse-report/form';
import { debugLog } from '@/lib/debug-log';
import { lazyPart } from '@/lib/lazy-part';
import type { OfficeActions } from '@/lib/office/office-catalogue';
import { OFFICE_REPORT_ABUSE_ITEM } from '@/lib/office/office-help-pages';
import { track } from '@/lib/telemetry';

const AbuseReportDialog = lazyPart('AbuseReportDialog', () =>
  import('@/components/abuse-report/AbuseReportDialog').then((m) => m.AbuseReportDialog),
);

/** Where a kind's content is, read when the form opens; null where the kind cannot say. */
export type OfficeAbuseReportPlace = () => AbuseReportPlace;

export function useOfficeAbuseReport(place: OfficeAbuseReportPlace | null): {
  actions: OfficeActions;
  dialog: ReactNode;
} {
  const { abuseReports } = useCapabilities();
  const [opened, setOpened] = useState<AbuseReportPlace | null>(null);
  const actions = useMemo<OfficeActions>(() => {
    if (!abuseReports || !place) return {};
    return {
      [OFFICE_REPORT_ABUSE_ITEM]: {
        run: () => {
          const where = place();
          debugLog('[abuse-reports] opened', {
            tab: where.tab !== null,
            selection: where.selection !== null,
          });
          track('Feedback', 'Opened', 'Abuse');
          setOpened(where);
        },
      },
    };
  }, [abuseReports, place]);
  const dialog = opened ? (
    <AbuseReportDialog place={opened} onClose={() => setOpened(null)} />
  ) : null;
  return { actions, dialog };
}
