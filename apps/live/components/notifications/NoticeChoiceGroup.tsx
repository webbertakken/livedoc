'use client';

// One radio group of a notification choice, its legend naming it: a text document's Comments and Edits
// (docs/specs/034-text-documents/review.md "Notifications") and a spreadsheet's two rules
// (docs/specs/029-sheets/settings.md "Notification rules") are drawn alike, in a dialog and on an email's link page.
import { useId } from 'react';

export function NoticeChoiceGroup<T extends string>({
  legend,
  choices,
  chosen,
  disabled,
  onChoose,
}: {
  legend: string;
  choices: readonly { value: T; label: string }[];
  chosen: T;
  disabled: boolean;
  onChoose: (value: T) => void;
}) {
  const name = useId();
  return (
    <fieldset className="flex flex-col gap-3" disabled={disabled}>
      <legend className="pb-2 text-body font-medium">{legend}</legend>
      {choices.map(({ value, label }) => (
        <label key={value} className="flex items-center gap-3 text-body">
          <input
            type="radio"
            name={name}
            className="size-icon-row shrink-0 accent-(--office-primary)"
            checked={chosen === value}
            onChange={() => onChoose(value)}
          />
          {label}
        </label>
      ))}
    </fieldset>
  );
}
