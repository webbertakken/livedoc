'use client';

// The Fields panel's calculation order while fields are built (docs/specs/035-pdf-documents/building-fields.md "Tab
// order and calculation order"): every calculated field in the order it calculates, each row moved up or down by its
// buttons or ⌥↑ and ⌥↓, a calculation reading a field calculated later saying so; All fields turns the panel back.
import { useEffect, useRef, type KeyboardEvent } from 'react';
import { lucideArrowDown, lucideArrowUp } from '@livedoc/icons/lucide';
import type {
  PdfCalculationOrder,
  PdfCalculationRow,
} from '@/lib/pdf-document/usePdfCalculationOrder';
import { PdfRowIconButton } from './PdfRowIconButton';

export const CALCULATION_ORDER_COPY = {
  title: 'Calculation order',
  back: 'All fields',
  reading: 'Reading fields…',
  none: 'No field is calculated yet. Give a text field a calculation in its properties.',
  later: (name: string) => `Reads '${name}', calculated later.`,
  moveUp: (name: string) => `Move ${name} up`,
  moveDown: (name: string) => `Move ${name} down`,
} as const;

const BACK =
  'inline-flex h-row items-center rounded-control px-2 text-body text-(--office-ink) outline-none touch-target-y hover:bg-(--office-hover) focus-visible:ring-2 focus-visible:ring-(--office-focus)';
const ROW =
  'flex min-h-row w-full min-w-0 flex-col items-start pointer-coarse:min-h-11 rounded-control px-2 py-1 text-left outline-none hover:bg-(--office-hover) focus-visible:ring-2 focus-visible:ring-(--office-focus)';

export function PdfCalculationOrderList({
  order,
  onGo,
}: {
  order: PdfCalculationOrder;
  // A press on a row goes to its field.
  onGo: (name: string) => void;
}) {
  // The panel turned to the order: the focus goes to its first control, as the item that opened it is gone.
  const back = useRef<HTMLButtonElement>(null);
  useEffect(() => back.current?.focus(), []);
  const onKeyDown = (row: PdfCalculationRow) => (event: KeyboardEvent<HTMLButtonElement>) => {
    const way = event.key === 'ArrowUp' ? 'up' : event.key === 'ArrowDown' ? 'down' : null;
    if (!way || !event.altKey) return;
    event.preventDefault();
    event.stopPropagation();
    if (order.can(row.name, way)) order.move(row.name, way);
  };
  return (
    <>
      <div className="flex items-center gap-2 px-1 pt-1">
        <button ref={back} type="button" className={BACK} onClick={() => order.setOpen(false)}>
          {CALCULATION_ORDER_COPY.back}
        </button>
      </div>
      <h3 className="px-2 pt-2 text-supporting text-(--office-muted)">
        {CALCULATION_ORDER_COPY.title}
      </h3>
      {order.rows === null ? (
        <p role="status" className="px-2 py-2 text-body text-(--office-muted)">
          {CALCULATION_ORDER_COPY.reading}
        </p>
      ) : order.rows.length === 0 ? (
        <p className="px-2 py-2 text-body text-(--office-muted)">{CALCULATION_ORDER_COPY.none}</p>
      ) : (
        <ol
          aria-label={CALCULATION_ORDER_COPY.title}
          className="flex flex-col gap-0.5 py-1 pointer-coarse:gap-0"
        >
          {order.rows.map((row) => (
            <li key={row.name} className="flex items-center gap-0.5">
              <button
                type="button"
                data-pdf-calculation-row={row.name}
                className={ROW}
                onClick={() => onGo(row.name)}
                onKeyDown={onKeyDown(row)}
              >
                <span className="w-full truncate text-body">{row.name}</span>
                {row.later ? (
                  <span className="w-full truncate text-supporting text-(--office-muted)">
                    {CALCULATION_ORDER_COPY.later(row.later)}
                  </span>
                ) : null}
              </button>
              <PdfRowIconButton
                label={CALCULATION_ORDER_COPY.moveUp(row.name)}
                icon={lucideArrowUp}
                data="data-pdf-calculation-up"
                disabled={!order.can(row.name, 'up')}
                onPress={() => order.move(row.name, 'up')}
              />
              <PdfRowIconButton
                label={CALCULATION_ORDER_COPY.moveDown(row.name)}
                icon={lucideArrowDown}
                data="data-pdf-calculation-down"
                disabled={!order.can(row.name, 'down')}
                onPress={() => order.move(row.name, 'down')}
              />
            </li>
          ))}
        </ol>
      )}
    </>
  );
}
