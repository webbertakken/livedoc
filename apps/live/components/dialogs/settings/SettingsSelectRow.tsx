'use client';

import { Select } from '@livedoc/ui';
import { SettingsRowShell } from './SettingsRowShell';
import type { SettingsSelectRowSpec } from './settings-catalogue';

// A setting with more options than a segmented control holds (a PDF's Default font): the shared select, labelled by
// the row and described by its description.
export function SettingsSelectRow({
  row,
  value,
  onChange,
  disabled = false,
  notice,
}: {
  row: SettingsSelectRowSpec;
  value: string;
  onChange: (next: string) => void;
  // A desktop-only row on a phone: greyed, takes no input, and `notice` says why.
  disabled?: boolean;
  notice?: string;
}) {
  return (
    <SettingsRowShell
      row={row}
      notice={notice}
      dimmed={disabled}
      control={
        <Select
          size="sm"
          value={value}
          disabled={disabled}
          aria-label={row.label}
          aria-describedby={`${row.key}-description`}
          onChange={(event) => onChange(event.target.value)}
          className="w-44 shrink-0"
        >
          {row.options.map((option) => (
            <option key={option.id} value={option.id}>
              {option.label}
            </option>
          ))}
        </Select>
      }
    />
  );
}
