'use client';

// The palette's Cards category (docs/specs/026-plan/item-types.md "Where types show"): card tiles
// drawn from the document's item types, so a type someone adds shows here and a renamed or deleted
// one changes or goes. Outside the editor (no PlanContext) the default types stand. In the editor the types are the Plan
// part's: opening Cards loads it, and until it is in the category says it is loading (docs/specs/006-document/
// kinds-outside-the-canvas.md "The Plan part").
import { ITEM_TYPES } from '@livedoc/items';
import { useEffect } from 'react';
import { usePlan } from '@/components/plan/PlanContext';
import { useOptionalEditorContext } from '@/app/document/[id]/EditorContext';
import { requestPlanPart } from '@/hooks/plan-part/plan-part-store';
import { PaletteTileGrid } from './PaletteTileGrid';
import { planCardTile } from './palette-plan-tiles';
import { openCardTypes } from '@/hooks/plan/card-types-opener';
import { track } from '@/lib/telemetry';

type GridProps = Omit<React.ComponentProps<typeof PaletteTileGrid>, 'tiles'>;

export function PalettePlanCardsTab(props: GridProps) {
  const plan = usePlan();
  const documentId = useOptionalEditorContext()?.documentId ?? null;
  // In the editor, before the Plan part is in.
  const waiting = documentId !== null && !plan;
  useEffect(() => {
    if (!waiting || !documentId) return;
    // A failed load is logged by the store; the next opening tries again.
    requestPlanPart(documentId, 'cards').catch(() => undefined);
  }, [waiting, documentId]);
  if (waiting)
    return (
      <p
        role="status"
        aria-busy="true"
        data-plan-pending=""
        className="px-1 py-2 text-supporting text-slate-500 dark:text-slate-400"
      >
        Loading cards…
      </p>
    );
  const types = plan?.types ?? ITEM_TYPES;
  return (
    <>
      {types.length > 0 ? (
        <PaletteTileGrid {...props} tiles={types.map(planCardTile)} />
      ) : (
        // A document starts with no card types (docs/specs/026-plan/item-types.md "The type catalogue").
        <p className="px-1 py-2 text-supporting text-slate-500 dark:text-slate-400">
          {plan?.canEdit
            ? 'No card types yet. Add one, or the default types, with Edit Cards.'
            : 'This document has no card types yet.'}
        </p>
      )}
      {/* Edit Cards: the Card Types panel, where types are added and their fields set
          (docs/specs/026-plan/item-types.md "The Card Types panel"). */}
      {plan?.canEdit ? (
        <div className="mt-3 border-t border-slate-100 pt-3 dark:border-slate-800">
          <button
            type="button"
            className="w-full rounded-control border border-slate-200 px-3 py-1.5 text-body text-slate-700 transition hover:bg-slate-50 hover:text-slate-900 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800 dark:hover:text-white"
            onClick={() => {
              track('Plan', 'Opened', 'EditCards');
              openCardTypes();
            }}
          >
            Edit Cards
          </button>
        </div>
      ) : null}
    </>
  );
}
