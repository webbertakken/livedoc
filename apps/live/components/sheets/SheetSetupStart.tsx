'use client';

// Setup Sheet's first step (docs/specs/029-sheets/sheet.md "Setup Sheet"): Start From, an option row per start.
import type { ReactNode } from 'react';
import { lucideGlyph } from '@livedoc/ui';
import {
  lucideBookOpen,
  lucideCalculator,
  lucideChartNoAxesColumnIncreasing,
  lucideCircleCheck,
  lucideClipboardCheck,
  lucideClock,
  lucideCoins,
  lucideFileText,
  lucideFileUp,
  lucideGift,
  lucideGitFork,
  lucideHourglass,
  lucideListTodo,
  lucidePackage,
  lucideShieldCheck,
  lucideTable,
  lucideUsers,
} from '@livedoc/icons/lucide';
import {
  SHEET_TEMPLATE_GROUPS,
  SHEET_TEMPLATES,
  type SheetStartId,
  type SheetTemplateId,
} from '@livedoc/sheets';
import { OptionRows } from '@/components/plan/OptionRows';
import type { PlanPalette } from '@/components/plan/plan-palette';

export type SetupStart = SheetStartId | 'csv';

const HEADING = 'text-supporting';

const G = (prims: Parameters<typeof lucideGlyph>[0]) => lucideGlyph(prims, 15);
const BlankGlyph = G(lucideTable);
const CsvGlyph = G(lucideFileUp);

// Each template's glyph in its row.
const TEMPLATE_GLYPHS: Record<SheetTemplateId, ReturnType<typeof G>> = {
  budget: G(lucideCoins),
  tracker: G(lucideListTodo),
  timesheet: G(lucideClock),
  contacts: G(lucideUsers),
  invoice: G(lucideFileText),
  expenses: G(lucideClipboardCheck),
  pipeline: G(lucideChartNoAxesColumnIncreasing),
  inventory: G(lucidePackage),
  threats: G(lucideShieldCheck),
  drivers: G(lucideGitFork),
  'value-stream': G(lucideHourglass),
  guests: G(lucideGift),
  grades: G(lucideBookOpen),
  habits: G(lucideCircleCheck),
  loan: G(lucideCalculator),
};

type StartRow = { id: SetupStart; label: string; hint: string; icon: ReactNode };

// The starts that are not templates: nothing, a file.
const BASICS: readonly StartRow[] = [
  { id: 'blank', label: 'Blank', hint: 'An empty grid', icon: <BlankGlyph /> },
  { id: 'csv', label: 'Import CSV', hint: 'A .csv or .tsv file', icon: <CsvGlyph /> },
];

// The templates under their headings (Money, Work, People and Life), in the catalogue's order.
const TEMPLATE_GROUPS = SHEET_TEMPLATE_GROUPS.map((group) => ({
  group,
  rows: SHEET_TEMPLATES.filter((t) => t.group === group).map((t): StartRow => {
    const Glyph = TEMPLATE_GLYPHS[t.id];
    return { id: t.id, label: t.name, hint: t.line, icon: <Glyph /> };
  }),
}));

const iconChip = (icon: ReactNode) => (
  <span className="flex size-row items-center justify-center rounded-control bg-brand-50 text-brand-700 dark:bg-brand-500/15 dark:text-brand-300">
    {icon}
  </span>
);

export function SheetSetupStart({
  palette,
  start,
  onStart,
}: {
  palette: PlanPalette;
  start: SetupStart;
  onStart: (s: SetupStart) => void;
}) {
  const rowsOf = (rows: readonly StartRow[]) =>
    rows.map((s) => ({ id: s.id, label: s.label, detail: s.hint, icon: iconChip(s.icon) }));
  return (
    <div className="flex flex-col gap-4">
      <section className="flex flex-col gap-2" aria-labelledby="setup-sheet-start">
        <h3 id="setup-sheet-start" className={HEADING} style={{ color: palette.muted }}>
          Start From
        </h3>
        <OptionRows
          kind="single"
          label="Start From"
          palette={palette}
          selected={start}
          onPick={(id) => onStart(id as SetupStart)}
          rows={rowsOf(BASICS)}
        />
      </section>
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        {TEMPLATE_GROUPS.map(({ group, rows }) => {
          const id = `setup-sheet-${group.replace(/\W+/g, '-').toLowerCase()}`;
          return (
            <section key={group} className="flex min-w-0 flex-col gap-2" aria-labelledby={id}>
              <h3 id={id} className={HEADING} style={{ color: palette.muted }}>
                {group}
              </h3>
              <OptionRows
                kind="single"
                label={`${group} Templates`}
                palette={palette}
                selected={start}
                onPick={(pick) => onStart(pick as SetupStart)}
                rows={rowsOf(rows)}
              />
            </section>
          );
        })}
      </div>
    </div>
  );
}
