'use client';

// Makes a companion template's spreadsheet (docs/specs/029-sheets/templates.md "A companion template in the editor and
// New Document", D524): New Document made the drawing and left its template waiting (lib/pending-companion-spreadsheet.ts);
// once that tab is open, loaded and editable here, the spreadsheet is made and linked after the drawing as Start
// Planning's Spreadsheets make one, the drawing kept open. Renders nothing.
import { useEffect } from 'react';
import { useEditorContext } from '@/app/document/[id]/EditorContext';
import { debugLog } from '@/lib/debug-log';
import {
  hasPendingCompanionSpreadsheet,
  takePendingCompanionSpreadsheet,
} from '@/lib/pending-companion-spreadsheet';

export function PendingCompanionSpreadsheet() {
  const ctx = useEditorContext();
  const tabId = ctx.activeTab.id;
  const make = ctx.planSpreadsheets.make;
  const ready =
    ctx.hydrated && ctx.can.level === 'edit' && !ctx.isReadOnly && ctx.activeTab.locked !== true;
  useEffect(() => {
    if (!ready || !hasPendingCompanionSpreadsheet(tabId)) return;
    const kind = takePendingCompanionSpreadsheet(tabId);
    if (!kind) return;
    // The templates' catalogue loads only for this, so the editor's first load stays lean.
    void import('@/lib/template-builders').then(({ companionSheetOf }) => {
      const companion = companionSheetOf(kind);
      if (!companion) {
        console.warn('[sheets] companion.unknown', { template: kind });
        return;
      }
      debugLog('[sheets] companion.make', { template: kind });
      make({ start: companion.template, name: companion.name, keepTab: true });
    });
  }, [ready, tabId, make]);
  return null;
}
