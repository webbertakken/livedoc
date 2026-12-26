'use client';

// Copy To › Existing Spreadsheet's picker (docs/specs/029-sheets/spreadsheet.md "Sheets in the sheet bar", D183): the
// person's own spreadsheets but this one (SpreadsheetPickList); picking one copies the sheet there.
import { Button } from '@livedoc/ui';
import { Dialog } from '@/components/dialogs/Dialog';
import { DialogFooter } from '@/components/dialogs/DialogFooter';
import { isOfflineIdSync } from '@/lib/offline/offline-ids';
import { SpreadsheetPickList } from './SpreadsheetPickList';

const TITLE_ID = 'copy-to-title';
/** Said over a spreadsheet kept in This Browser, whose copy leaves it: the picker lists LiveDoc's (default). */
export const COPY_LEAVES_THIS_BROWSER =
  'This spreadsheet is in This Browser. The ones below are on LiveDoc, so the sheet you copy is sent there.';

export function CopyToDialog({
  ownerId,
  currentId,
  sheetName,
  onPick,
  onClose,
}: {
  ownerId: string;
  currentId: string;
  sheetName: string;
  onPick: (target: { documentId: string; name: string }) => void;
  onClose: () => void;
}) {
  return (
    <Dialog open onClose={onClose} titleId={TITLE_ID}>
      <div data-copy-to="" className="flex flex-col gap-3 px-6 pt-6 pb-4">
        <h2 id={TITLE_ID} className="text-dialog-title text-slate-900 dark:text-slate-50">
          Copy {sheetName} to
        </h2>
        {isOfflineIdSync(currentId) ? (
          <p className="text-body text-slate-600 dark:text-slate-300">{COPY_LEAVES_THIS_BROWSER}</p>
        ) : null}
        <SpreadsheetPickList
          ownerId={ownerId}
          currentId={currentId}
          what="workbook copy to"
          onPick={onPick}
        />
      </div>
      <DialogFooter>
        <Button variant="secondary" onClick={onClose}>
          Cancel
        </Button>
      </DialogFooter>
    </Dialog>
  );
}
