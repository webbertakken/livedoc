// @vitest-environment jsdom
// docs/specs/016-platform/abuse-reports.md "Where": Help > Report abuse is bound only where the deployment takes
// reports and the kind says where its content is; running it reads where on opening, counts it and opens the form.
import { act, cleanup, render, screen } from '@testing-library/react';
import { useEffect } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { AbuseReportPlace } from '@/lib/abuse-report/form';
import type { OfficeActions } from '@/lib/office/office-catalogue';
import { useOfficeAbuseReport, type OfficeAbuseReportPlace } from './useOfficeAbuseReport';

const tracked: unknown[][] = [];
vi.mock('@/lib/telemetry', () => ({ track: (...args: unknown[]) => tracked.push(args) }));
let takes = true;
vi.mock('@/hooks/persistence/useCapabilities', () => ({
  useCapabilities: () => ({ abuseReports: takes }),
}));
vi.mock('@/components/abuse-report/AbuseReportDialog', () => ({
  AbuseReportDialog: ({ place }: { place: AbuseReportPlace }) => (
    <div role="dialog" aria-label="Report abuse">
      {place.selection ? `${place.selection.from}-${place.selection.to}` : 'none'}
    </div>
  ),
}));

const where = (selection: AbuseReportPlace['selection']): AbuseReportPlace => ({
  documentId: 'doc_1',
  link: 'https://docs.nu/document/doc_1',
  shareCode: null,
  tab: null,
  selection,
});

let actions: OfficeActions = {};
function Host({ place }: { place: OfficeAbuseReportPlace | null }) {
  const report = useOfficeAbuseReport(place);
  useEffect(() => {
    actions = report.actions;
  }, [report.actions]);
  return <>{report.dialog}</>;
}

afterEach(() => {
  cleanup();
  tracked.length = 0;
  takes = true;
  actions = {};
});

describe('useOfficeAbuseReport', () => {
  it('binds Report abuse where the deployment takes reports and the kind says where', () => {
    render(<Host place={() => where(null)} />);
    expect(Object.keys(actions)).toEqual(['report-abuse']);
  });

  it('binds nothing where the deployment takes no reports, so the item is not drawn', () => {
    takes = false;
    render(<Host place={() => where(null)} />);
    expect(actions).toEqual({});
  });

  it('binds nothing where the kind cannot say where (This Browser)', () => {
    render(<Host place={null} />);
    expect(actions).toEqual({});
  });

  it('reads where on opening, counts the opening and opens the form', async () => {
    let selection: AbuseReportPlace['selection'] = null;
    render(<Host place={() => where(selection)} />);
    selection = { from: 2, to: 9 };
    await act(async () => actions['report-abuse']!.run());
    expect((await screen.findByRole('dialog', { name: 'Report abuse' })).textContent).toBe('2-9');
    expect(tracked).toEqual([['Feedback', 'Opened', 'Abuse']]);
  });
});
