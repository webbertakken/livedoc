import { useRef, useState } from 'react';
import { Button } from '@livedoc/ui';
import { pluralGrouped } from '@livedoc/document';
import type { ImportOutcome } from '@/lib/import-tab';
import {
  useRemarkableImport,
  type ImportNotebooks,
  type RemarkableImportStep,
} from '@/hooks/persistence/useRemarkableImport';
import { ImportChecklist } from './ImportChecklist';
import { ImportDropZone } from './ImportDropZone';
import { ImportImageReport } from './ImportImageReport';

type DoneOutcome = Extract<ImportOutcome, { status: 'done' }>;

// What the file input offers: notebooks as the reMarkable desktop app exports them.
export const REMARKABLE_FILE_ACCEPT = '.rmdoc';

// The Explorer's reMarkable import, whole (docs/specs/020-import-export/remarkable-import.md "Where it lives"): pick
// or drop notebooks, choose which when there are several, watch them import, read the report. The host supplies the
// commit and what Done does.
export function RemarkableImportPanel({
  importNotebooks,
  onClose,
}: {
  importNotebooks: ImportNotebooks;
  onClose: () => void;
}) {
  const [done, setDone] = useState<DoneOutcome | null>(null);
  const flow = useRemarkableImport({ importNotebooks, onDone: setDone });
  const { state } = flow;

  if (done) {
    return (
      <ImportImageReport
        scene={done.scene}
        failures={done.failures}
        documents={done.documents}
        onDone={onClose}
      />
    );
  }
  if (state.step === 'pick') {
    return <PickStep error={state.error} onPicked={(files) => void flow.open(files)} />;
  }
  if (state.step === 'list') {
    return (
      <ImportChecklist
        legend="Notebooks to import"
        rows={state.rows}
        checked={state.checked}
        onToggle={flow.toggle}
        onToggleAll={flow.toggleAll}
        {...(state.failures.length > 0
          ? {
              leftOut: `${pluralGrouped(state.failures.length, 'file', 'files')} will be left out; the report says why.`,
            }
          : {})}
        importLabel={`Import ${pluralGrouped(state.checked.size, 'notebook', 'notebooks')}`}
        onImport={() => void flow.importChecked()}
        onCancel={flow.reset}
      />
    );
  }
  return (
    <p
      role="status"
      className="py-10 text-center text-body text-slate-600 tabular-nums dark:text-slate-300"
    >
      {progressText(state)}
    </p>
  );
}

function progressText(state: Exclude<RemarkableImportStep, { step: 'pick' | 'list' }>): string {
  if (state.step === 'reading') return 'Reading notebooks…';
  return state.boards > 1
    ? `Importing notebook ${state.board} of ${state.boards}…`
    : 'Importing notebook…';
}

function PickStep({ error, onPicked }: { error?: string; onPicked: (files: File[]) => void }) {
  const input = useRef<HTMLInputElement>(null);
  const choose = () => input.current?.click();
  return (
    <>
      <p className="mb-3 text-body text-slate-600 dark:text-slate-300">
        Pick notebooks exported from the reMarkable app (.rmdoc files). Each notebook becomes its
        own document, a tab per page that opens in Sketch mode, named and dated after the notebook.
        Nothing leaves your browser.
      </p>
      <input
        ref={input}
        type="file"
        multiple
        accept={REMARKABLE_FILE_ACCEPT}
        className="hidden"
        data-testid="remarkable-file-input"
        onChange={(e) => {
          const files = [...(e.target.files ?? [])];
          e.target.value = '';
          onPicked(files);
        }}
      />
      <ImportDropZone
        label="Drop .rmdoc files here, or choose files"
        onChoose={choose}
        onDropData={(data) => onPicked([...data.files])}
        {...(error ? { error } : {})}
      />
      <div className="mt-4 flex justify-end gap-2">
        <Button variant="primary" size="md" onClick={choose}>
          Choose files
        </Button>
      </div>
    </>
  );
}
