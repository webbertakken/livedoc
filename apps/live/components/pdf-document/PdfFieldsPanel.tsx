'use client';

// The left panel's Fields (docs/specs/035-pdf-documents/fields.md "The Fields panel"): every field once, in the tab
// order, with its type and its state; the required fields still to fill at the head while there are any; how many
// fields carry a script LiveDoc does not run. A press goes to the field. While fields are built, each row of All moves
// its field up or down its page's tab order (building-fields.md "Tab order and calculation order": By hand), and More ▸
// Calculation order turns the panel to the calculation order.
import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { lucideArrowDown, lucideArrowUp } from '@livedoc/icons/lucide';
import type { FieldValue } from '@livedoc/pdf-documents';
import { ChevronDownIcon, CountBadge } from '@livedoc/ui';
import { OfficeMenuPanel } from '@/components/office/OfficeMenuPanel';
import { OfficePopup } from '@/components/office/OfficePopup';
import { noShortcuts, type OfficeEntry } from '@/lib/office/office-catalogue';
import { fieldsPanel, type PdfFieldsPanelRow } from '@/lib/pdf-document/pdf-fields-panel';
import type { PdfFormFieldsRead } from '@/lib/pdf-document/usePdfFormFields';
import type { PdfCalculationOrder } from '@/lib/pdf-document/usePdfCalculationOrder';
import type { PdfFieldsReorder } from '@/lib/pdf-document/usePdfFieldTabOrder';
import { PdfCalculationOrderList } from './PdfCalculationOrderList';
import { PdfRowIconButton } from './PdfRowIconButton';

export const FIELDS_COPY = {
  reading: 'Reading fields…',
  none: 'This PDF has no fields.',
  failed: 'The fields couldn’t be read.',
  all: 'All fields',
  stillToFill: 'Still to fill',
  // Its count spelled out for a screen reader; a badge shows it (counts.md).
  stillToFillLabel: (count: number) =>
    count === 1 ? 'Still to fill, 1 field' : `Still to fill, ${count} fields`,
  scripted: (count: number) =>
    count === 1
      ? '1 field has a custom script, which LiveDoc doesn’t run.'
      : `${count} fields have a custom script, which LiveDoc doesn’t run.`,
  required: 'Required',
  moveUp: (label: string) => `Move ${label} up`,
  moveDown: (label: string) => `Move ${label} down`,
  more: 'More',
} as const;

/** More's item that turns the panel to the calculation order. */
export const FIELDS_CALCULATION_ORDER = 'fields-calculation-order';
const MORE: readonly OfficeEntry[] = [
  {
    kind: 'item',
    id: FIELDS_CALCULATION_ORDER,
    label: 'Calculation order',
    level: 'edit',
    status: 'built',
  },
];
const MORE_BUTTON =
  'inline-flex h-row shrink-0 items-center gap-1 rounded-control px-2 text-body text-(--office-ink) outline-none touch-target-y hover:bg-(--office-hover) focus-visible:ring-2 focus-visible:ring-(--office-focus)';

/** While fields are built: More, whose Calculation order turns the panel to the calculation order. */
function FieldsMore({ calculation }: { calculation: PdfCalculationOrder }) {
  const [at, setAt] = useState<HTMLButtonElement | null>(null);
  const [open, setOpen] = useState(false);
  return (
    <div className="flex justify-end px-1 pt-1">
      <button
        ref={setAt}
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        data-pdf-fields-more=""
        onClick={() => setOpen((was) => !was)}
        className={MORE_BUTTON}
      >
        {FIELDS_COPY.more}
        <ChevronDownIcon size={12} />
      </button>
      {open ? (
        <OfficePopup anchor={at}>
          <OfficeMenuPanel
            entries={MORE}
            actions={{ [FIELDS_CALCULATION_ORDER]: { run: () => calculation.setOpen(true) } }}
            shortcutOf={noShortcuts}
            trigger={at}
            initialFocus="first"
            placement="popup"
            label={FIELDS_COPY.more}
            onClose={() => setOpen(false)}
            onDone={() => setOpen(false)}
          />
        </OfficePopup>
      ) : null}
    </div>
  );
}

const ROW =
  'flex min-h-row w-full min-w-0 flex-col items-start pointer-coarse:min-h-11 rounded-control px-2 py-1 text-left outline-none hover:bg-(--office-hover) focus-visible:ring-2 focus-visible:ring-(--office-focus)';
const HEADING = 'flex items-center gap-2 px-2 pt-2 text-supporting text-(--office-muted)';

function Rows({
  label,
  rows,
  onGo,
  reorder = null,
}: {
  label: string;
  rows: readonly PdfFieldsPanelRow[];
  onGo: (row: PdfFieldsPanelRow) => void;
  // While fields are built: each row moves its field up or down its page's tab order, ⌥↑ and ⌥↓ alike.
  reorder?: PdfFieldsReorder | null;
}) {
  const onKeyDown = (row: PdfFieldsPanelRow) => (event: KeyboardEvent<HTMLButtonElement>) => {
    const way = event.key === 'ArrowUp' ? 'up' : event.key === 'ArrowDown' ? 'down' : null;
    if (!reorder || !way || !event.altKey) return;
    event.preventDefault();
    event.stopPropagation();
    if (reorder.can(row, way)) reorder.move(row, way);
  };
  return (
    <ul aria-label={label} className="flex flex-col gap-0.5 py-1 pointer-coarse:gap-0">
      {rows.map((row) => (
        <li key={row.name} className="flex items-center gap-0.5">
          <button
            type="button"
            data-pdf-fields-row={row.name}
            className={ROW}
            onClick={() => onGo(row)}
            onKeyDown={onKeyDown(row)}
          >
            <span className="w-full truncate text-body">{row.label}</span>
            <span className="w-full truncate text-supporting text-(--office-muted)">
              {[row.type, row.state, row.required ? FIELDS_COPY.required : '']
                .filter(Boolean)
                .join(' · ')}
            </span>
          </button>
          {reorder ? (
            <>
              <PdfRowIconButton
                label={FIELDS_COPY.moveUp(row.label)}
                icon={lucideArrowUp}
                data="data-pdf-fields-up"
                disabled={!reorder.can(row, 'up')}
                onPress={() => reorder.move(row, 'up')}
              />
              <PdfRowIconButton
                label={FIELDS_COPY.moveDown(row.label)}
                icon={lucideArrowDown}
                data="data-pdf-fields-down"
                disabled={!reorder.can(row, 'down')}
                onPress={() => reorder.move(row, 'down')}
              />
            </>
          ) : null}
        </li>
      ))}
    </ul>
  );
}

export function PdfFieldsPanel({
  read,
  filled,
  onGo,
  reorder = null,
  calculation = null,
}: {
  read: PdfFormFieldsRead;
  // While fields are built, the calculation order (building-fields.md "Tab order and calculation order").
  calculation?: PdfCalculationOrder | null;
  // While fields are built, a field moved in its page's tab order by hand (building-fields.md: By hand).
  reorder?: PdfFieldsReorder | null;
  /** The values filled in LiveDoc, by field name. */
  filled: ReadonlyMap<string, FieldValue>;
  onGo: (row: PdfFieldsPanelRow) => void;
}) {
  const { fields } = read;
  // Today, as the panel opened: a value filled today says its time, an earlier one its day.
  const [now] = useState(() => new Date());
  const panel = useMemo(
    () => (fields ? fieldsPanel(fields, filled, now) : null),
    [fields, filled, now],
  );
  const ordering = calculation?.open === true;
  // Back from the calculation order, the focus returns to More.
  const more = useRef<HTMLDivElement>(null);
  const wasOrdering = useRef(ordering);
  useEffect(() => {
    if (wasOrdering.current && !ordering) more.current?.querySelector('button')?.focus();
    wasOrdering.current = ordering;
  }, [ordering]);
  if (calculation && ordering)
    return (
      <PdfCalculationOrderList
        order={calculation}
        onGo={(name) => {
          const row = panel?.rows.find((each) => each.name === name);
          if (row) onGo(row);
        }}
      />
    );
  if (read.failed)
    return (
      <p role="alert" className="px-2 py-2 text-body">
        {FIELDS_COPY.failed}
      </p>
    );
  if (!panel)
    return (
      <p role="status" className="px-2 py-2 text-body text-(--office-muted)">
        {FIELDS_COPY.reading}
      </p>
    );
  if (panel.rows.length === 0)
    return <p className="px-2 py-2 text-body text-(--office-muted)">{FIELDS_COPY.none}</p>;
  return (
    <>
      {calculation ? (
        <div ref={more}>
          <FieldsMore calculation={calculation} />
        </div>
      ) : null}
      {panel.scripted > 0 ? (
        <p className="px-2 py-2 text-supporting text-(--office-muted)">
          {FIELDS_COPY.scripted(panel.scripted)}
        </p>
      ) : null}
      {panel.stillToFill.length > 0 ? (
        <>
          <h3 aria-hidden="true" className={HEADING}>
            {FIELDS_COPY.stillToFill}
            <CountBadge count={panel.stillToFill.length} />
          </h3>
          <Rows
            label={FIELDS_COPY.stillToFillLabel(panel.stillToFill.length)}
            rows={panel.stillToFill}
            onGo={onGo}
          />
          <h3 aria-hidden="true" className={HEADING}>
            {FIELDS_COPY.all}
          </h3>
        </>
      ) : null}
      <Rows label={FIELDS_COPY.all} rows={panel.rows} onGo={onGo} reorder={reorder} />
    </>
  );
}
