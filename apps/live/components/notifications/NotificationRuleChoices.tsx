'use client';

// A spreadsheet's notification rules as two radio groups, in Google Sheets' words (docs/specs/029-sheets/settings.md
// "Notification rules"): Tools › Notification Settings › Notification Rules and an email's link page draw the same.
import type { NotificationRuleFrequency, NotificationRulesDto } from '@livedoc/api-schema';
import { NoticeChoiceGroup } from './NoticeChoiceGroup';

const FREQUENCIES: readonly { value: NotificationRuleFrequency; label: string }[] = [
  { value: 'never', label: 'Never' },
  { value: 'right-away', label: 'Email Right Away' },
  { value: 'daily', label: 'Email Daily Digest' },
];

export function NotificationRuleChoices({
  rules,
  disabled,
  onChange,
}: {
  rules: NotificationRulesDto;
  disabled: boolean;
  onChange: (rules: NotificationRulesDto) => void;
}) {
  return (
    <>
      <NoticeChoiceGroup
        legend="When Any Changes Are Made"
        choices={FREQUENCIES}
        chosen={rules.changes}
        disabled={disabled}
        onChoose={(changes) => onChange({ ...rules, changes })}
      />
      <NoticeChoiceGroup
        legend="When a User Submits a Form"
        choices={FREQUENCIES}
        chosen={rules.form}
        disabled={disabled}
        onChoose={(form) => onChange({ ...rules, form })}
      />
    </>
  );
}
