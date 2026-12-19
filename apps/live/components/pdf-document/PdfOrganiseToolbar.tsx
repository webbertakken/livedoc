'use client';

// The organise view's toolbar (docs/specs/035-pdf-documents/organising-pages.md "The organise view"): how many pages
// are selected, Select pages (a range typed), the operations built for the selection, the grid's zoom and Done. Each
// operation runs the Pages menu's action, which takes the selection while the organise view is open; every one but
// Insert is dimmed while no page is selected.
import { useId, useState, type FormEvent } from 'react';
import { ChevronDownIcon } from '@livedoc/ui';
import { PDF_ORGANISE_MAX_BOX_PX, PDF_ORGANISE_MIN_BOX_PX } from '@livedoc/pdf-documents';
import { noShortcuts, type OfficeActions, type OfficeEntry } from '@/lib/office/office-catalogue';
import {
  PAGES_CROP,
  PAGES_DELETE,
  PAGES_DUPLICATE,
  PAGES_EXTRACT,
  PAGES_INSERT_BLANK,
  PAGES_INSERT_DOCUMENT,
  PAGES_INSERT_CLIPBOARD,
  PAGES_INSERT_PDF,
  PAGES_LABELS,
  PAGES_MOVE,
  PAGES_REPLACE,
  PAGES_RESIZE,
  PAGES_REVERSE,
  PAGES_SPLIT,
} from '@/lib/pdf-document/pdf-menus';
import { PdfOrganiseViewCopy, type PdfOrganiseView } from '@/lib/pdf-document/usePdfOrganiseView';
import { OfficeMenuPanel } from '@/components/office/OfficeMenuPanel';
import { OfficePopup } from '@/components/office/OfficePopup';

/** The toolbar's operations, built ones only, each the Pages menu's item it runs. */
const OPERATIONS = [
  { id: PAGES_DELETE, label: 'Delete' },
  { id: PAGES_EXTRACT, label: 'Extract' },
  { id: PAGES_REPLACE, label: 'Replace' },
  { id: PAGES_DUPLICATE, label: 'Duplicate' },
  { id: 'pages-rotate-counterclockwise', label: 'Rotate left' },
  { id: 'pages-rotate-clockwise', label: 'Rotate right' },
  { id: PAGES_CROP, label: 'Crop' },
  { id: PAGES_RESIZE, label: 'Resize' },
] as const;

/** Insert's items (organising-pages.md "Inserting"): offered with nothing selected. */
const INSERT: readonly OfficeEntry[] = [
  { kind: 'item', id: PAGES_INSERT_BLANK, label: 'Blank page', level: 'edit', status: 'built' },
  { kind: 'item', id: PAGES_INSERT_PDF, label: 'From a PDF…', level: 'edit', status: 'built' },
  {
    kind: 'item',
    id: PAGES_INSERT_DOCUMENT,
    label: 'From a LiveDoc document…',
    level: 'edit',
    status: 'built',
  },
  {
    kind: 'item',
    id: PAGES_INSERT_CLIPBOARD,
    label: 'From the clipboard',
    level: 'edit',
    status: 'built',
  },
];

/** More's items. */
const MORE: readonly OfficeEntry[] = [
  { kind: 'item', id: PAGES_SPLIT, label: 'Split…', level: 'participate', status: 'built' },
  { kind: 'item', id: PAGES_MOVE, label: 'Move to…', level: 'edit', status: 'built' },
  { kind: 'item', id: PAGES_REVERSE, label: 'Reverse order', level: 'edit', status: 'built' },
  { kind: 'item', id: PAGES_LABELS, label: 'Page labels…', level: 'edit', status: 'built' },
];

/** The size slider's step, in CSS pixels. */
const BOX_STEP_PX = 16;

const BUTTON =
  'inline-flex h-row shrink-0 items-center gap-1 rounded-control px-3 text-body text-(--office-ink) outline-none touch-target-y hover:bg-(--office-hover) focus-visible:ring-2 focus-visible:ring-(--office-focus) disabled:opacity-40 disabled:hover:bg-transparent';

export function PdfOrganiseToolbar({
  organise,
  count,
  actions,
}: {
  organise: PdfOrganiseView;
  /** How many pages there are. */
  count: number;
  /** The Pages menu's actions, taking the selection. */
  actions: OfficeActions;
}) {
  const none = organise.chosen.length === 0;
  const [range, setRange] = useState('');
  const [problem, setProblem] = useState<string | null>(null);
  const [moreAt, setMoreAt] = useState<HTMLButtonElement | null>(null);
  const [moreOpen, setMoreOpen] = useState(false);
  const [insertAt, setInsertAt] = useState<HTMLButtonElement | null>(null);
  const [insertOpen, setInsertOpen] = useState(false);
  const problemId = useId();
  const sizeId = useId();

  const select = (event: FormEvent) => {
    event.preventDefault();
    setProblem(organise.selectRange(range));
  };
  const runs = (id: string) => actions[id] && !actions[id]?.disabled;

  return (
    <div
      role="toolbar"
      aria-label="Selected pages"
      className="flex shrink-0 flex-wrap items-center gap-x-2 gap-y-1 border-b border-(--office-line) bg-(--office-toolbar) px-3 py-1.5"
    >
      <p
        aria-live="polite"
        data-pdf-organise-selected={organise.chosen.length}
        className="min-w-36 text-supporting text-(--office-muted) tabular-nums"
      >
        {PdfOrganiseViewCopy.selected(organise.chosen.length, count)}
      </p>
      <form onSubmit={select} className="flex items-center gap-1">
        <input
          type="text"
          value={range}
          onChange={(event) => {
            setRange(event.target.value);
            setProblem(null);
          }}
          aria-label={PdfOrganiseViewCopy.field}
          aria-invalid={problem ? true : undefined}
          aria-describedby={problem ? problemId : undefined}
          placeholder={PdfOrganiseViewCopy.placeholder}
          className="h-row w-40 rounded-control border border-(--office-line) bg-(--office-ground) px-2 text-body text-(--office-ink) outline-none placeholder:text-(--office-muted) focus-visible:ring-2 focus-visible:ring-(--office-focus) aria-invalid:border-(--office-error)"
        />
        <button type="submit" className={BUTTON}>
          {PdfOrganiseViewCopy.select}
        </button>
      </form>
      {problem ? (
        <p id={problemId} role="alert" className="text-supporting text-(--office-error)">
          {problem}
        </p>
      ) : null}
      <span aria-hidden="true" className="mx-1 h-icon-title w-px bg-(--office-line)" />
      <button
        ref={setInsertAt}
        type="button"
        aria-haspopup="menu"
        aria-expanded={insertOpen}
        disabled={!INSERT.some((entry) => entry.kind === 'item' && runs(entry.id))}
        onClick={() => setInsertOpen((open) => !open)}
        className={BUTTON}
      >
        Insert
        <ChevronDownIcon size={12} />
      </button>
      {insertOpen ? (
        <OfficePopup anchor={insertAt}>
          <OfficeMenuPanel
            entries={INSERT}
            actions={actions}
            shortcutOf={noShortcuts}
            trigger={insertAt}
            initialFocus="first"
            placement="popup"
            label="Insert"
            onClose={() => setInsertOpen(false)}
            onDone={() => setInsertOpen(false)}
          />
        </OfficePopup>
      ) : null}
      {OPERATIONS.map((operation) => (
        <button
          key={operation.id}
          type="button"
          data-pdf-organise-op={operation.id}
          disabled={!runs(operation.id) || none}
          onClick={() => actions[operation.id]?.run()}
          className={BUTTON}
        >
          {operation.label}
        </button>
      ))}
      <button
        ref={setMoreAt}
        type="button"
        aria-haspopup="menu"
        aria-expanded={moreOpen}
        disabled={none}
        onClick={() => setMoreOpen((open) => !open)}
        className={BUTTON}
      >
        More
        <ChevronDownIcon size={12} />
      </button>
      {moreOpen ? (
        <OfficePopup anchor={moreAt}>
          <OfficeMenuPanel
            entries={MORE}
            actions={actions}
            shortcutOf={noShortcuts}
            trigger={moreAt}
            initialFocus="first"
            placement="popup"
            label="More"
            onClose={() => setMoreOpen(false)}
            onDone={() => setMoreOpen(false)}
          />
        </OfficePopup>
      ) : null}
      <span className="ml-auto flex items-center gap-2">
        <label htmlFor={sizeId} className="text-supporting text-(--office-muted)">
          {PdfOrganiseViewCopy.size}
        </label>
        <input
          id={sizeId}
          type="range"
          min={PDF_ORGANISE_MIN_BOX_PX}
          max={PDF_ORGANISE_MAX_BOX_PX}
          step={BOX_STEP_PX}
          value={organise.boxPx}
          onChange={(event) => organise.setBoxPx(Number(event.target.value))}
          className="w-28 accent-(--office-focus)"
        />
        <button
          type="button"
          onClick={() => organise.leave()}
          className="relative inline-flex h-row items-center rounded-control bg-(--office-primary) px-3 text-body font-medium text-(--office-primary-ink) outline-none touch-target-y focus-visible:ring-2 focus-visible:ring-(--office-focus) focus-visible:ring-offset-2"
        >
          {PdfOrganiseViewCopy.done}
        </button>
      </span>
    </div>
  );
}
