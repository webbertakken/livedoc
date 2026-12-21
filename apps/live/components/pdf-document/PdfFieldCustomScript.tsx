'use client';

// A field of the file's custom script (docs/specs/035-pdf-documents/building-fields.md "A field of the file"): a
// script of the field's that LiveDoc does not understand, shown on its tab as read-only text, never edited as code,
// with Remove script, which takes the tab's scripts away in one step. A locked field's is dimmed.
import { useId } from 'react';
import { PANEL_LABEL } from '@/components/text-document/TextDocumentPanelFields';

/** The heading over a custom script. */
export const CUSTOM_SCRIPT_COPY = 'Custom script (not run by LiveDoc)';
/** What removing it does, said under it. */
export const REMOVE_SCRIPT_COPY = 'Remove script to choose here instead.';

export function PdfFieldCustomScript({
  scripts,
  disabled,
  onRemove,
}: {
  // The tab's scripts not understood, as the file wrote them.
  scripts: readonly string[];
  disabled: boolean;
  onRemove: () => void;
}) {
  const id = useId();
  return (
    <div role="group" aria-labelledby={`${id}-heading`} className="flex flex-col gap-2">
      <span id={`${id}-heading`} className={PANEL_LABEL}>
        {CUSTOM_SCRIPT_COPY}
      </span>
      {scripts.map((script, at) => (
        <pre
          key={at}
          tabIndex={0}
          aria-label={scripts.length > 1 ? `Script ${at + 1}` : 'Script'}
          className="max-h-48 overflow-auto rounded-control border border-(--office-line) bg-(--office-ground) p-2 font-mono text-supporting whitespace-pre-wrap break-words text-(--office-ink) outline-none focus-visible:ring-2 focus-visible:ring-(--office-focus)"
        >
          {script}
        </pre>
      ))}
      <p className="text-supporting text-(--office-muted)">{REMOVE_SCRIPT_COPY}</p>
      <button
        type="button"
        disabled={disabled}
        onClick={onRemove}
        className="touch-target relative flex h-row items-center gap-1 self-start rounded-control px-2 text-body text-(--office-primary) outline-none hover:bg-(--office-hover) focus-visible:ring-2 focus-visible:ring-(--office-focus) disabled:opacity-40"
      >
        Remove script
      </button>
    </div>
  );
}
