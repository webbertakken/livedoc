'use client';

// Setup Sheet (docs/specs/029-sheets/sheet.md "Setup Sheet"): a sheet placed from the palette shows this in place of
// its grid while it awaits setup and has no cells. Steps Start From and Style; Create Sheet writes the start, the look, the freeze and the sizes as one change. Start Blank and Import
// CSV end setup without a style.
import { useEffect, useState } from 'react';
import { Button, CheckIcon, ChevronLeftIcon } from '@livedoc/ui';
import { chartTypeOf } from '@livedoc/document';
import {
  designWrite,
  isSheetTemplateId,
  setupWrite,
  sheetTemplate,
  single,
  TEMPLATE_LOOK,
  type SheetCellSize,
  type SheetLook,
} from '@livedoc/sheets';
import { forgetSetupStart, setupStartOf } from '@/lib/sheet-seeds';
import { SetupCard } from '@/components/plan/SetupCard';
import { useCanvasSurface } from '@/components/canvas/CanvasSurfaceContext';
import { track } from '@/lib/telemetry';
import { useSheetController } from './sheet-controller';
import { SheetArt } from './sheet-art';
import { SheetSetupStart, type SetupStart } from './SheetSetupStart';
import { SheetSetupStyle } from './SheetSetupStyle';

// The wizard's steps.
type StepId = 'start' | 'style';
const STEP_LABELS: Record<StepId, string> = { start: 'Start From', style: 'Style' };
const STEPS: StepId[] = ['start', 'style'];

// Now, for a template's dates (the Tracker's due dates, the Timesheet's week), read when Create Sheet is pressed.
const todayMs = () => Date.now();

// `Sheet · Created · <Start>` (docs/specs/017-telemetry/telemetry.md): a closed set, one per start.
const TELEMETRY: Record<SetupStart, string> = {
  blank: 'Blank',
  budget: 'Budget',
  tracker: 'Tracker',
  timesheet: 'Timesheet',
  contacts: 'Contacts',
  invoice: 'Invoice',
  expenses: 'ExpenseReport',
  pipeline: 'SalesPipeline',
  inventory: 'Inventory',
  threats: 'ThreatRegister',
  drivers: 'DriverModel',
  'value-stream': 'ValueStream',
  guests: 'GuestList',
  grades: 'GradeBook',
  habits: 'HabitTracker',
  loan: 'LoanCalculator',
  csv: 'Csv',
};

// The look Style starts on: a template's own Banded, else Header.
const lookFor = (start: SetupStart | undefined): SheetLook =>
  isSheetTemplateId(start) ? TEMPLATE_LOOK : 'header';

export function SheetSetup({ onImportCsv }: { onImportCsv: () => void }) {
  const c = useSheetController();
  const dark = useCanvasSurface() === 'dark';
  // Placed from Start Planning as a sheet type (Budget, Tracker): that start, a step in.
  const preset = setupStartOf(c.sheet.id);
  const [step, setStep] = useState(preset ? 1 : 0);
  const [start, setStartOnly] = useState<SetupStart>(preset ?? 'blank');
  const [look, setLook] = useState<SheetLook>(lookFor(preset));
  // A new start brings its own first look (a template's Banded).
  const setStart = (s: SetupStart) => {
    setStartOnly(s);
    setLook(lookFor(s));
  };
  const [freeze, setFreeze] = useState(!!preset);
  const sheetId = c.sheet.id;
  useEffect(() => forgetSetupStart(sheetId), [sheetId]);
  const [size, setSize] = useState<SheetCellSize>('default');
  // Setup ends without a style: the sheet no longer awaits it (not an undo step; nothing on the grid changed).
  const done = () =>
    c.store.write(
      c.sheet.id,
      { kind: 'layout', changes: [{ k: 'options', setupPending: false }] },
      { undoable: false },
    );
  const create = () => {
    if (isSheetTemplateId(start)) {
      const made = designWrite(c.workbook, c.sheet.id, sheetTemplate(start, todayMs()), {
        look,
        freezeHeader: freeze,
        size,
        dark,
      });
      if (!made || !c.write(made.write, 'Setup')) return;
      track('Sheet', 'Created', TELEMETRY[start]);
      // The template's charts, over its cells (each one undo step, as Insert Chart's).
      for (const ch of made.charts)
        c.placeChart?.(
          chartTypeOf({ shape: ch.kind })!,
          { range: ch.range, ...(ch.cols ? { cols: ch.cols } : {}) },
          ch.anchor,
          {
            size: { width: ch.width, height: ch.height },
            palette: ch.palette,
            template: true,
          },
        );
      c.setSelection(single({ r: 0, c: 0 }));
      c.focusGrid();
      return;
    }
    const write = setupWrite(c.workbook, c.sheet.id, {
      start: null,
      look,
      freezeHeader: false,
      size,
      dark,
    });
    if (!write) return;
    if (c.write(write, 'Setup')) {
      track('Sheet', 'Created', TELEMETRY[start]);
      c.setSelection(single({ r: 0, c: 0 }));
      c.focusGrid();
    }
  };
  const steps = STEPS;
  const at = Math.min(step, steps.length - 1);
  const current = steps[at]!;
  const next = () => {
    if (start === 'csv') {
      track('Sheet', 'Created', TELEMETRY.csv);
      done();
      onImportCsv();
      return;
    }
    // Blank styles nothing but its gridlines and sizes, and has no header to freeze.
    if (current === 'start') setFreeze(start !== 'blank');
    setStep(at + 1);
  };
  const nextLabel =
    start === 'csv' && current === 'start'
      ? 'Choose File…'
      : `Next: ${STEP_LABELS[steps[at + 1] ?? 'style']}`;

  return (
    <SetupCard
      titleId={`setup-sheet-${c.sheet.id}`}
      title="Setup Sheet"
      line="Start from a layout, a file or a blank grid. Everything can change later from its cog."
      icon={<SheetArt size={20} />}
      help="planSheets"
      palette={c.palette}
      wide
      steps={steps.map((id) => ({ label: STEP_LABELS[id] }))}
      at={at}
      onStep={setStep}
      footer={
        <>
          {at > 0 ? (
            <Button variant="secondary" size="sm" onClick={() => setStep(at - 1)}>
              <ChevronLeftIcon size={12} />
              Back
            </Button>
          ) : (
            <Button
              variant="ghost"
              size="sm"
              onClick={() => {
                track('Sheet', 'Created', TELEMETRY.blank);
                done();
                c.focusGrid();
              }}
            >
              Start Blank
            </Button>
          )}
          {current !== 'style' ? (
            <Button variant="primary" size="sm" onClick={next}>
              {nextLabel}
            </Button>
          ) : (
            <Button variant="primary" size="sm" onClick={create}>
              <CheckIcon size={12} />
              Create Sheet
            </Button>
          )}
        </>
      }
    >
      {current === 'start' ? (
        <SheetSetupStart palette={c.palette} start={start} onStart={setStart} />
      ) : (
        <SheetSetupStyle
          palette={c.palette}
          look={look}
          onLook={setLook}
          freeze={freeze}
          onFreeze={setFreeze}
          size={size}
          onSize={setSize}
          hasRows={start !== 'blank'}
        />
      )}
    </SetupCard>
  );
}
