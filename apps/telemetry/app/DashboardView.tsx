'use client';

import type { TelemetrySummary, TelemetryWindowKey } from '@livedoc/api-schema';
import { GROUPS } from './dashboard-groups';
import { MetricGroups } from './MetricCards';
import type { SectionKey } from './view-keys';
import { windowLabel } from './windows';

export function DashboardView({
  summary,
  active,
  onOpenSection,
}: {
  summary: TelemetrySummary;
  active: TelemetryWindowKey;
  onOpenSection: (section: SectionKey) => void;
}) {
  return (
    <div className="mt-8">
      <p className="text-body text-slate-500 dark:text-slate-400">
        The key metrics we watch, for <span className="font-medium">{windowLabel(active)}</span>.
        Each card&rsquo;s line is the last 30 days; the selected window is highlighted. Every other
        event is on the Detail tabs.
      </p>
      <MetricGroups
        groups={GROUPS}
        summary={summary}
        active={active}
        onOpenSection={onOpenSection}
      />
    </div>
  );
}
