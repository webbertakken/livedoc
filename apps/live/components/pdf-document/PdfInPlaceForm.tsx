'use client';

// A form asked for in place inside a PDF dialog, one at a time: a name typed with Save and Cancel, a deletion asked
// with Delete and Cancel. Enter saves the form, never the dialog's primary; Escape cancels it, never the dialog. Shared
// by Redaction codes (redaction-and-protection.md "Redaction codes") and header and footer presets
// (document-tools.md "Presets").
import { useState, type KeyboardEvent } from 'react';

export const IN_PLACE_FIELD =
  'h-field w-full min-w-0 rounded-control border border-(--office-line) bg-transparent px-2 text-body text-(--office-ink) outline-none focus-visible:ring-2 focus-visible:ring-(--office-focus) pointer-coarse:h-11 pointer-coarse:text-base';

export const IN_PLACE_BUTTON =
  'h-field shrink-0 rounded-control px-2 text-body text-(--office-ink) outline-none hover:bg-(--office-menu-hover) focus-visible:ring-2 focus-visible:ring-(--office-focus) disabled:opacity-40 disabled:hover:bg-transparent pointer-coarse:h-11';

/** A field asked for in place takes the caret as it appears; stable, so it is focused once. */
export const focusField = (field: HTMLInputElement | null) => field?.focus({ preventScroll: true });

/** Enter saves a form in place, never the dialog's primary; Escape cancels it, never the dialog. */
export const formKeys = (save: () => void, cancel: () => void) => (event: KeyboardEvent) => {
  if (event.key === 'Enter') {
    event.preventDefault();
    save();
  } else if (event.key === 'Escape') {
    event.preventDefault();
    event.stopPropagation();
    cancel();
  }
};

export function FormButtons({
  save,
  cancel,
  saveLabel = 'Save',
}: {
  save: () => void;
  cancel: () => void;
  saveLabel?: string;
}) {
  return (
    <div className="flex justify-end gap-2">
      <button type="button" className={IN_PLACE_BUTTON} onClick={cancel}>
        Cancel
      </button>
      <button
        type="button"
        className={`${IN_PLACE_BUTTON} border border-(--office-line)`}
        onClick={save}
      >
        {saveLabel}
      </button>
    </div>
  );
}

/** A name asked for in place: the group's label, the field's, what it starts as, and its longest. */
export function NameForm({
  label,
  fieldLabel,
  shown,
  maxLength,
  onSave,
  onCancel,
}: {
  label: string;
  fieldLabel: string;
  shown: string;
  maxLength: number;
  onSave: (typed: string) => void;
  onCancel: () => void;
}) {
  const [typed, setTyped] = useState(shown);
  const save = () => onSave(typed);
  return (
    <div
      role="group"
      aria-label={label}
      className="flex flex-col gap-2"
      onKeyDown={formKeys(save, onCancel)}
    >
      <input
        type="text"
        aria-label={fieldLabel}
        ref={focusField}
        value={typed}
        maxLength={maxLength}
        onChange={(event) => setTyped(event.target.value)}
        className={IN_PLACE_FIELD}
      />
      <FormButtons save={save} cancel={onCancel} />
    </div>
  );
}

/** A deletion asked first, in place. */
export function AskDelete({
  body,
  onDelete,
  onCancel,
}: {
  body: string;
  onDelete: () => void;
  onCancel: () => void;
}) {
  return (
    <div role="group" aria-label={body} className="flex flex-wrap items-center gap-2 py-1">
      <span className="min-w-0 flex-1 text-body">{body}</span>
      <button
        type="button"
        className={`${IN_PLACE_BUTTON} text-(--office-error)`}
        onClick={onDelete}
      >
        Delete
      </button>
      <button type="button" className={IN_PLACE_BUTTON} onClick={onCancel}>
        Cancel
      </button>
    </div>
  );
}
