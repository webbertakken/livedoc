'use client';

// Orchestrates the Spreadsheet tour (docs/specs/029-sheets/spreadsheet-tour.md). Mounted by EditorTours once a
// spreadsheet's sheet has been open. While an Editor has one open, it offers the tour on the Start Tour button, which a
// spreadsheet draws in its title row ("Start Spreadsheets Tour"); a press there, or Settings' row turned back on,
// starts it. It never starts on its own, and it changes nothing: its steps point at what every sheet has.
import { useEffect } from 'react';
import { surfaceOf } from '@livedoc/document';
import { useEditorContext } from '@/app/document/[id]/EditorContext';
import { helpArticleHref } from '@/lib/help-articles';
import { useLatest } from '@/hooks/ui/useLatest';
import { debugLog } from '@/lib/debug-log';
import { SPREADSHEET_TOUR_RELAUNCH_EVENT } from '@/lib/spreadsheet-tour';
import { track } from '@/lib/telemetry';
import { setActiveTour, useActiveTour } from '@/lib/tour-active';
import { rebaseUserPreferences } from '@/lib/user-preferences';
import {
  spreadsheetTourSteps,
  spreadsheetTourStepTelemetryType,
  type SpreadsheetTourApi,
} from './spreadsheet-tour-steps';
import { TourStage } from './TourStage';
import { useTourEngine, type TourOutcome } from './useTourEngine';
import { TOUR_OFFER_RANK, useOfferTour } from './tour-offer';

// The last card's Learn More: the Spreadsheets landing, which leads to every guide (D517).
const SPREADSHEET_TOUR_COPY = {
  helpHref: helpArticleHref('spreadsheet'),
};

const NO_API: SpreadsheetTourApi = {};
const STEPS = spreadsheetTourSteps();

export function SpreadsheetTourHost() {
  const ctx = useEditorContext();
  const apiRef = useLatest(NO_API);
  const engine = useTourEngine<SpreadsheetTourApi>({
    steps: STEPS,
    apiRef,
    onStepView: (step) => track('UI', 'View', spreadsheetTourStepTelemetryType(step.id)),
    onStart: () => track('UI', 'Started', 'SpreadsheetTour'),
    onFinish: (outcome) => endTour(outcome),
  });
  const { active } = engine;

  // One tour at a time: published while on screen, and nothing starts while another is.
  const shown = useActiveTour();
  const otherTour = shown !== null && shown !== 'spreadsheet';
  useEffect(() => {
    setActiveTour('spreadsheet', active);
  }, [active]);

  // A spreadsheet's sheet, never a Plan Sheet tab (a `sheet` tab in a document with no workbook), which keeps the Plan
  // tour's Sheets track (D518).
  const onSpreadsheet = surfaceOf(ctx.activeTab, ctx.documentWorkbook !== null) === 'spreadsheet';
  const canWork =
    ctx.hydrated &&
    !ctx.anyWelcomeOpen &&
    ctx.can.level === 'edit' &&
    !ctx.isReadOnly &&
    !ctx.embedMode &&
    ctx.activeTab.locked !== true;
  const canStart = onSpreadsheet && canWork;

  const endTour = (outcome: TourOutcome) => {
    // Onto the freshest preferences, not this render's: the whole blob is written.
    const next = rebaseUserPreferences(ctx.userPreferences, {
      ...ctx.userPreferences,
      spreadsheetTourSeen: true,
    });
    ctx.setUserPreferences(next);
    ctx.writeUserPreferences(next, ctx.selfParticipant?.id ?? null);
    debugLog('[spreadsheet-tour] end', { outcome });
    track(
      'UI',
      'Ended',
      outcome === 'completed' ? 'SpreadsheetTourCompleted' : 'SpreadsheetTourSkipped',
    );
  };
  const endTourRef = useLatest(endTour);
  const engineRef = useLatest(engine);

  const start = () => {
    if (active || otherTour) return;
    debugLog('[spreadsheet-tour] start');
    engineRef.current.start();
  };
  // The Start Tour button: offered on a spreadsheet the person can edit, taken or not (it is how it is taken again).
  useOfferTour(
    'spreadsheet',
    canStart
      ? {
          name: 'Spreadsheets',
          rank: TOUR_OFFER_RANK.mode,
          start,
          onShown: () => track('UI', 'Opened', 'SpreadsheetTourOffer'),
        }
      : null,
  );

  // Settings rerun (Tours › "Spreadsheets Tour", turned on from off and closed): runs it on a spreadsheet; elsewhere
  // the button is there once one is open.
  const startRef = useLatest(start);
  const canStartRef = useLatest(canStart);
  useEffect(() => {
    const onRelaunch = () => {
      if (canStartRef.current) startRef.current();
    };
    window.addEventListener(SPREADSHEET_TOUR_RELAUNCH_EVENT, onRelaunch);
    return () => window.removeEventListener(SPREADSHEET_TOUR_RELAUNCH_EVENT, onRelaunch);
  }, [canStartRef, startRef]);

  // Ends as skipped when it can no longer run: edit rights gone, the tab locked, or a tab open that is not a
  // spreadsheet's. Another sheet of the spreadsheet keeps it going: every step points at what each sheet has.
  useEffect(() => {
    if (!active || canStart) return;
    engineRef.current.stop();
    endTourRef.current('skipped');
  }, [active, canStart, engineRef, endTourRef]);

  useEffect(() => () => setActiveTour('spreadsheet', false), []);

  return <TourStage engine={engine} ariaPrefix="Spreadsheet tour" copy={SPREADSHEET_TOUR_COPY} />;
}
