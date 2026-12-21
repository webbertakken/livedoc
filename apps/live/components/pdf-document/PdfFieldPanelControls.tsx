'use client';

// The Field panel's own controls (docs/specs/035-pdf-documents/building-fields.md "Properties"): a question asked of a
// change with its two answers; a text taken by Enter or by leaving it and put back by Escape, saying why one typed
// was refused; and a check applied at once.
import { useId, useState, type ReactNode } from 'react';
import { OFFICE_PANEL_CONTROL, OFFICE_PANEL_START } from '@/components/office/OfficePanel';
import {
  PANEL_CHECK,
  PANEL_CHECK_ROW,
  PANEL_LABEL,
} from '@/components/text-document/TextDocumentPanelFields';

const BUTTON =
  'touch-target relative h-row rounded-full border border-(--office-line) px-3 text-body text-(--office-primary) outline-none hover:bg-(--office-hover) focus-visible:ring-2 focus-visible:ring-(--office-focus)';

/** A question the panel asks of a change, with its two answers. */
export function Question({
  question,
  yes,
  no,
}: {
  question: string;
  yes: readonly [string, () => void];
  no: readonly [string, () => void];
}) {
  return (
    <div
      role="group"
      aria-label={question}
      className="flex flex-col gap-2 rounded-control border border-(--office-line) p-2"
    >
      <p className="text-body text-(--office-ink)">{question}</p>
      <div className="flex flex-wrap gap-2">
        <button type="button" className={BUTTON} onClick={yes[1]}>
          {yes[0]}
        </button>
        <button type="button" className={BUTTON} onClick={no[1]}>
          {no[0]}
        </button>
      </div>
    </div>
  );
}

/** A text taken by Enter or by leaving its field; Escape puts back what it shows. */
export function PanelTextField({
  label,
  shown,
  most,
  start = false,
  disabled = false,
  readOnly = false,
  problem,
  note,
  onTake,
}: {
  label: string;
  shown: string;
  most: number;
  start?: boolean;
  disabled?: boolean;
  // Shown to read and select, never changed.
  readOnly?: boolean;
  // Why what was typed was refused, said under it; null where it was not.
  problem: string | null;
  // What is said under it while there is no problem.
  note?: string | null;
  onTake: (typed: string) => void;
}) {
  const id = useId();
  const [typed, setTyped] = useState(shown);
  const said = problem ?? note ?? null;
  return (
    <div className="flex flex-col">
      <label htmlFor={id} className={PANEL_LABEL}>
        {label}
      </label>
      <input
        id={id}
        {...(start ? { [OFFICE_PANEL_START]: '' } : {})}
        className={`${OFFICE_PANEL_CONTROL} w-full`}
        value={typed}
        maxLength={most}
        disabled={disabled}
        readOnly={readOnly}
        aria-invalid={problem !== null}
        aria-describedby={said ? `${id}-said` : undefined}
        onChange={(event) => setTyped(event.target.value)}
        onBlur={() => {
          if (!readOnly) onTake(typed);
        }}
        onKeyDown={(event) => {
          if (readOnly) return;
          if (event.key === 'Enter') {
            event.preventDefault();
            onTake(typed);
          } else if (event.key === 'Escape' && typed !== shown) {
            event.preventDefault();
            event.stopPropagation();
            setTyped(shown);
          }
        }}
      />
      {said ? (
        <p
          id={`${id}-said`}
          {...(problem ? { role: 'alert' } : {})}
          className={`mt-1 text-supporting ${problem ? 'text-(--office-error)' : 'text-(--office-muted)'}`}
        >
          {said}
        </p>
      ) : null}
    </div>
  );
}

/** A check applied at once, dimmed where it is not offered, with what it does said under it where given. */
export function PanelCheck({
  checked,
  disabled = false,
  note,
  onCheck,
  children,
}: {
  checked: boolean;
  disabled?: boolean;
  note?: string;
  onCheck: (checked: boolean) => void;
  children: ReactNode;
}) {
  const id = useId();
  const check = (
    <label className={PANEL_CHECK_ROW}>
      <input
        type="checkbox"
        className={PANEL_CHECK}
        checked={checked}
        disabled={disabled}
        aria-describedby={note ? `${id}-note` : undefined}
        onChange={(event) => onCheck(event.target.checked)}
      />
      {children}
    </label>
  );
  if (!note) return check;
  return (
    <div className="flex flex-col">
      {check}
      <p id={`${id}-note`} className="text-supporting text-(--office-muted)">
        {note}
      </p>
    </div>
  );
}
