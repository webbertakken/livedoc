'use client';

// Combining files' dialog (docs/specs/035-pdf-documents/organising-pages.md "Combining files", "Errors"): the list of
// files, this PDF first, each a row with its pages, its Pages range, Move up, Move down and Remove, a protected one
// asking its password; Add PDF files… and files dropped on the dialog; what it makes; that the files stay as they
// are; Add a LiveDoc document… fills the dialog with the person's documents until one joins or Back; Combine reads "Combining…" while the document is made. What the list leaves out and what stops a combine are
// alerts under the list; each change to the list is said politely, and focus stays with the row it moved.
import { useEffect, useId, useRef, useState, type DragEvent, type ReactNode } from 'react';
import { lucideArrowDown, lucideArrowUp, lucideTrash2 } from '@livedoc/icons/lucide';
import type { IconPrim } from '@livedoc/icons';
import { Glyph, Prims, Tooltip } from '@livedoc/ui';
import { OfficeDialog } from '@/components/office/OfficeDialog';
import {
  combinePlan,
  PdfCombineFilesCopy,
  type CombineRow,
} from '@/lib/pdf-document/pdf-combine-files';
import type { PdfCombineFiles } from '@/lib/pdf-document/usePdfCombineFiles';
import { PdfCombineDocumentChooser } from './PdfCombineDocumentChooser';

const ACCEPT = 'application/pdf,.pdf';

export const COMBINE_FIELD =
  'block h-field w-28 rounded-control border border-(--office-line) bg-transparent px-2 text-body text-(--office-ink) tabular-nums outline-none placeholder:text-(--office-muted) focus-visible:ring-2 focus-visible:ring-(--office-focus) disabled:opacity-40 aria-invalid:border-(--office-error) pointer-coarse:h-11 pointer-coarse:text-base';

const ICON_BUTTON =
  'relative flex size-row touch-target-y shrink-0 items-center justify-center rounded-control text-(--office-icon) outline-none hover:bg-(--office-hover) focus-visible:ring-2 focus-visible:ring-(--office-focus) disabled:opacity-40 disabled:hover:bg-transparent';

export const COMBINE_WORD_BUTTON =
  'touch-target-y inline-flex h-field shrink-0 cursor-pointer items-center rounded-control border border-(--office-line) px-3 text-body text-(--office-ink) outline-none hover:bg-(--office-hover) has-focus-visible:ring-2 has-focus-visible:ring-(--office-focus) focus-visible:ring-2 focus-visible:ring-(--office-focus) disabled:opacity-40 pointer-coarse:h-11';

/** Where focus goes once the list changes: a row's control, Add PDF files…, or Add a LiveDoc document…. */
type FocusNext =
  { readonly row: string; readonly control: 'up' | 'down' | 'remove' } | 'add' | 'document' | null;

export function PdfCombineFilesDialogs({ combines }: { combines: PdfCombineFiles }) {
  return (
    <>
      {combines.rows ? <CombineFilesDialog combines={combines} rows={combines.rows} /> : null}
      <p aria-live="polite" aria-atomic="true" className="sr-only" data-pdf-combine-said="">
        {combines.said}
      </p>
    </>
  );
}

function CombineFilesDialog({
  combines,
  rows,
}: {
  combines: PdfCombineFiles;
  rows: readonly CombineRow[];
}) {
  const listId = useId();
  const [over, setOver] = useState(false);
  const focusNext = useRef<FocusNext>(null);
  const list = useRef<HTMLUListElement | null>(null);
  const addInput = useRef<HTMLInputElement | null>(null);
  const addDocument = useRef<HTMLButtonElement | null>(null);
  const [choosing, setChoosing] = useState(false);
  const { busy, reading } = combines;
  const plan = combinePlan(rows);

  // Focus follows the row it moved, or the next row's Remove; Add PDF files… where none is.
  useEffect(() => {
    const next = focusNext.current;
    focusNext.current = null;
    if (next === null) return;
    if (next === 'add') return addInput.current?.focus();
    if (next === 'document') return addDocument.current?.focus();
    const row = list.current?.querySelector(`[data-combine-row="${next.row}"]`);
    const control = row?.querySelector<HTMLButtonElement>(`[data-combine-${next.control}]`);
    const other = row?.querySelector<HTMLButtonElement>(
      `[data-combine-${next.control === 'up' ? 'down' : 'up'}]`,
    );
    (control && !control.disabled ? control : other)?.focus();
  }, [rows, choosing]);

  const move = (row: CombineRow, by: -1 | 1) => {
    focusNext.current = { row: row.id, control: by < 0 ? 'up' : 'down' };
    combines.move(row.id, by);
  };
  const remove = (row: CombineRow) => {
    const at = rows.indexOf(row);
    const next = rows[at + 1] ?? null;
    focusNext.current = next ? { row: next.id, control: 'remove' } : 'add';
    combines.remove(row.id);
  };
  const choose = (open: boolean) => {
    focusNext.current = open ? null : 'document';
    setChoosing(open);
  };
  const onDrop = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    setOver(false);
    void combines.add([...event.dataTransfer.files]);
  };

  if (choosing)
    return (
      <OfficeDialog open wide onClose={combines.cancel} title={PdfCombineFilesCopy.documentTitle}>
        <PdfCombineDocumentChooser
          combines={combines}
          onBack={() => choose(false)}
          onJoined={() => choose(false)}
        />
      </OfficeDialog>
    );

  return (
    <OfficeDialog
      open
      wide
      onClose={combines.cancel}
      title={PdfCombineFilesCopy.title}
      primary={{
        label: busy ? PdfCombineFilesCopy.busy : PdfCombineFilesCopy.action,
        onPress: () => void combines.combine(),
        disabled: busy || reading || !plan.ok,
      }}
    >
      <div
        data-pdf-combine-drop=""
        onDragOver={(event) => {
          event.preventDefault();
          setOver(true);
        }}
        onDragLeave={() => setOver(false)}
        onDrop={onDrop}
        className={`grid gap-3 rounded-control ${over ? 'bg-(--office-pressed)' : ''}`}
      >
        <ul ref={list} id={listId} className="grid gap-1" data-pdf-combine-list="">
          {rows.map((row, at) => (
            <CombineFileRow
              key={row.id}
              row={row}
              first={at === 0}
              last={at === rows.length - 1}
              busy={busy}
              rangeProblem={
                !plan.ok && plan.reason === 'range' && plan.row === row.id ? plan.problem : null
              }
              combines={combines}
              onMove={(by) => move(row, by)}
              onRemove={() => remove(row)}
            />
          ))}
        </ul>
        <div className="flex flex-wrap gap-2">
          <label className={COMBINE_WORD_BUTTON}>
            {reading ? PdfCombineFilesCopy.reading : PdfCombineFilesCopy.addFiles}
            <input
              ref={addInput}
              type="file"
              accept={ACCEPT}
              multiple
              disabled={busy || reading}
              className="sr-only"
              onChange={(event) => {
                const files = [...(event.target.files ?? [])];
                event.target.value = '';
                void combines.add(files);
              }}
            />
          </label>
          <button
            ref={addDocument}
            type="button"
            // Dimmed, never disabled, while files are read: focus comes back to it as a document joins.
            aria-disabled={busy || reading}
            onClick={() => {
              if (!busy && !reading) choose(true);
            }}
            className={`${COMBINE_WORD_BUTTON} aria-disabled:opacity-40`}
            data-pdf-combine-add-document=""
          >
            {reading ? PdfCombineFilesCopy.reading : PdfCombineFilesCopy.addDocument}
          </button>
        </div>
      </div>
      {combines.problems.map((problem) => (
        <p key={problem} role="alert" className="mt-2 text-body text-(--office-error)">
          {problem}
        </p>
      ))}
      <p className="mt-3 text-body" data-pdf-combine-makes="">
        {plan.ok
          ? PdfCombineFilesCopy.makes(plan.pages)
          : plan.reason === 'fewer' || plan.reason === 'too-many-pages'
            ? plan.problem
            : null}
      </p>
      <p className="text-supporting text-(--office-muted)">{PdfCombineFilesCopy.unchanged}</p>
    </OfficeDialog>
  );
}

function CombineFileRow({
  row,
  first,
  last,
  busy,
  rangeProblem,
  combines,
  onMove,
  onRemove,
}: {
  row: CombineRow;
  first: boolean;
  last: boolean;
  busy: boolean;
  rangeProblem: string | null;
  combines: PdfCombineFiles;
  onMove: (by: -1 | 1) => void;
  onRemove: () => void;
}) {
  const fieldId = useId();
  const problemId = useId();
  const lockId = useId();
  const [password, setPassword] = useState('');
  const { lock } = row;
  return (
    <li
      aria-label={row.name}
      data-combine-row={row.id}
      className="grid gap-1 border-b border-(--office-line) py-2 last:border-b-0"
    >
      <div className="flex flex-wrap items-center gap-2">
        <span className="min-w-0 flex-1">
          <span className="block truncate text-body">{row.name}</span>
          <span className="block text-supporting text-(--office-muted)">
            {row.pages === null
              ? lock?.asks === 'permissions'
                ? PdfCombineFilesCopy.limited
                : PdfCombineFilesCopy.locked
              : PdfCombineFilesCopy.pages(row.pages)}
          </span>
        </span>
        {row.pages !== null ? (
          <span className="flex items-center gap-2">
            <label htmlFor={fieldId} className="text-supporting text-(--office-muted)">
              {PdfCombineFilesCopy.rangeField}
            </label>
            <input
              id={fieldId}
              type="text"
              autoComplete="off"
              placeholder={PdfCombineFilesCopy.rangeAll}
              value={row.range}
              disabled={busy}
              aria-invalid={rangeProblem ? true : undefined}
              aria-describedby={rangeProblem ? problemId : undefined}
              onChange={(event) => combines.range(row.id, event.target.value)}
              className={COMBINE_FIELD}
            />
          </span>
        ) : null}
        <RowButton
          label={PdfCombineFilesCopy.moveUp(row.name)}
          icon={lucideArrowUp}
          control="up"
          disabled={busy || first}
          onPress={() => onMove(-1)}
        />
        <RowButton
          label={PdfCombineFilesCopy.moveDown(row.name)}
          icon={lucideArrowDown}
          control="down"
          disabled={busy || last}
          onPress={() => onMove(1)}
        />
        <RowButton
          label={PdfCombineFilesCopy.remove(row.name)}
          icon={lucideTrash2}
          control="remove"
          disabled={busy}
          onPress={onRemove}
        />
      </div>
      {rangeProblem ? (
        <p id={problemId} role="alert" className="text-supporting text-(--office-error)">
          {rangeProblem}
        </p>
      ) : null}
      {lock ? (
        <div className="flex flex-wrap items-center gap-2">
          <label htmlFor={lockId} className="text-supporting text-(--office-muted)">
            {PdfCombineFilesCopy.password}
          </label>
          <input
            id={lockId}
            type="password"
            autoComplete="off"
            value={password}
            disabled={busy}
            aria-invalid={lock.wrong ? true : undefined}
            onChange={(event) => setPassword(event.target.value)}
            onKeyDown={(event) => {
              // Enter unlocks this file, never combines.
              if (event.key !== 'Enter') return;
              event.preventDefault();
              if (password) void combines.unlock(row.id, password);
            }}
            className={`${COMBINE_FIELD} w-48`}
          />
          <button
            type="button"
            disabled={busy || password === ''}
            onClick={() => void combines.unlock(row.id, password)}
            className={COMBINE_WORD_BUTTON}
          >
            {PdfCombineFilesCopy.unlock}
          </button>
          {lock.wrong ? (
            <p role="alert" className="w-full text-supporting text-(--office-error)">
              {lock.asks === 'permissions'
                ? PdfCombineFilesCopy.wrongPermissions(row.name)
                : PdfCombineFilesCopy.wrongOpen(row.name)}
            </p>
          ) : null}
        </div>
      ) : null}
    </li>
  );
}

function RowButton({
  label,
  icon,
  control,
  disabled,
  onPress,
}: {
  label: string;
  icon: readonly IconPrim[];
  control: 'up' | 'down' | 'remove';
  disabled: boolean;
  onPress: () => void;
}): ReactNode {
  return (
    <Tooltip label={label}>
      <button
        type="button"
        aria-label={label}
        disabled={disabled}
        onClick={onPress}
        className={ICON_BUTTON}
        {...{ [`data-combine-${control}`]: '' }}
      >
        <Glyph size={18} units={24}>
          <Prims prims={icon} />
        </Glyph>
      </button>
    </Tooltip>
  );
}
