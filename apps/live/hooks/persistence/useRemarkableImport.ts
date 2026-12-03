// The Explorer's reMarkable import (docs/specs/020-import-export/remarkable-import.md "Where it lives"): read the
// picked `.rmdoc` files in the browser, list what was found when there is more than one notebook (or a file was
// refused), make each ticked notebook its own document through the host's commit, and hand the report on with the
// refused files listed first.
import { useRef, useState } from 'react';
import type { RmNotebook } from '@livedoc/remarkable';
import { pluralGrouped } from '@livedoc/document';
import type { ImportChecklistRow } from '@/components/dialogs/ImportChecklist';
import type { BoardImportProgress } from '@/hooks/persistence/useBoardSceneImport';
import { importingStepOf, type BoardImportingStep } from '@/lib/board-scene-import';
import type { ImportOutcome } from '@/lib/import-tab';
import { toggled, toggledAll } from '@/lib/import-selection';
import type { RemarkableNotebookFiles } from '@/lib/remarkable/notebook-files';
import { track } from '@/lib/telemetry';

export const REMARKABLE_UNEXPECTED = "Couldn't import that. Check the files and try again.";

/** The host's commit: each notebook its own new document. */
export type ImportNotebooks = (
  notebooks: RmNotebook[],
  onProgress?: (p: BoardImportProgress) => void,
) => Promise<ImportOutcome>;

type Failure = { title: string; message: string };

export type RemarkableImportStep =
  | { step: 'pick'; error?: string }
  | { step: 'reading' }
  | { step: 'list'; rows: ImportChecklistRow[]; failures: Failure[]; checked: ReadonlySet<string> }
  | BoardImportingStep;

type DoneOutcome = Extract<ImportOutcome, { status: 'done' }>;

const DATE = new Intl.DateTimeFormat('en-GB', {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
  timeZone: 'UTC',
});

const rowsOf = (read: RemarkableNotebookFiles): ImportChecklistRow[] =>
  read.notebooks.map(({ notebook }, i) => ({
    key: String(i),
    name: notebook.name,
    detail: [
      notebook.modifiedAt !== undefined
        ? `Edited ${DATE.format(new Date(notebook.modifiedAt))}`
        : null,
      pluralGrouped(Math.max(1, notebook.pages.length), 'page', 'pages'),
    ]
      .filter(Boolean)
      .join(' · '),
  }));

export function useRemarkableImport(deps: {
  importNotebooks: ImportNotebooks;
  onDone: (outcome: DoneOutcome) => void;
}) {
  const [state, setState] = useState<RemarkableImportStep>({ step: 'pick' });
  const read = useRef<RemarkableNotebookFiles | null>(null);

  const run = async (checked: ReadonlySet<string>) => {
    const found = read.current!;
    const notebooks = found.notebooks
      .filter((_, i) => checked.has(String(i)))
      .map((n) => n.notebook);
    setState({ step: 'importing', board: 1, boards: notebooks.length });
    const outcome = await deps.importNotebooks(notebooks, (p) =>
      setState(importingStepOf(p, notebooks.length)),
    );
    if (outcome.status !== 'done') {
      setState({ step: 'pick', ...(outcome.status === 'error' ? { error: outcome.error } : {}) });
      return;
    }
    for (let i = 0; i < (outcome.documents?.length ?? 0); i++) {
      track('Tab', 'Imported', 'Remarkable');
    }
    const failures = [...found.failures, ...(outcome.failures ?? [])];
    setState({ step: 'pick' });
    deps.onDone({ ...outcome, ...(failures.length > 0 ? { failures } : {}) });
  };

  // Anything unexpected hands the panel back with a message, never a stuck spinner.
  const guarded = async (work: () => Promise<void>) => {
    try {
      await work();
    } catch (error) {
      console.warn('[remarkable-import] failed', { error: String(error) });
      setState({ step: 'pick', error: REMARKABLE_UNEXPECTED });
    }
  };

  /** Reads the picked files; a single notebook, nothing refused, imports straight away. */
  const open = (files: readonly File[]) =>
    guarded(async () => {
      if (files.length === 0) return;
      setState({ step: 'reading' });
      const { readNotebookFiles } = await import('@/lib/remarkable/notebook-files');
      const found = await readNotebookFiles(files);
      read.current = found;
      const rows = rowsOf(found);
      if (rows.length === 0) {
        setState({ step: 'pick', error: found.failures[0]?.message ?? REMARKABLE_UNEXPECTED });
        return;
      }
      const all = new Set(rows.map((r) => r.key));
      if (rows.length === 1 && found.failures.length === 0) return run(all);
      setState({ step: 'list', rows, failures: found.failures, checked: all });
    });

  const toggle = (key: string) =>
    setState((s) => (s.step !== 'list' ? s : { ...s, checked: toggled(s.checked, key) }));

  const toggleAll = () =>
    setState((s) =>
      s.step !== 'list'
        ? s
        : {
            ...s,
            checked: toggledAll(
              s.checked,
              s.rows.map((r) => r.key),
            ),
          },
    );

  const importChecked = () =>
    guarded(async () => {
      if (state.step !== 'list') return;
      await run(state.checked);
    });

  const reset = () => setState({ step: 'pick' });

  return { state, open, toggle, toggleAll, importChecked, reset };
}
