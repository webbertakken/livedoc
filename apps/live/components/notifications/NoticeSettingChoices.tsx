'use client';

// A text document's notification setting as two radio groups, Comments and Edits, in Google Docs' words
// (docs/specs/034-text-documents/review.md "Notifications"): Tools > Notification settings and an email's settings link
// draw the same choices.
import type { NoticeCommentChoice, NoticeEditChoice, NoticeSettingDto } from '@livedoc/api-schema';
import { NoticeChoiceGroup as ChoiceGroup } from './NoticeChoiceGroup';

const COMMENT_CHOICES: readonly { value: NoticeCommentChoice; label: string }[] = [
  { value: 'all', label: 'All comments' },
  { value: 'for-you', label: 'Comments for you' },
  { value: 'none', label: 'None' },
];
const EDIT_CHOICES: readonly { value: NoticeEditChoice; label: string }[] = [
  { value: 'added-or-removed', label: 'Added or removed content' },
  { value: 'none', label: 'None' },
];

export function NoticeSettingChoices({
  setting,
  disabled,
  onChange,
}: {
  setting: NoticeSettingDto;
  disabled: boolean;
  onChange: (setting: NoticeSettingDto) => void;
}) {
  return (
    <>
      <ChoiceGroup
        legend="Comments"
        choices={COMMENT_CHOICES}
        chosen={setting.comments}
        disabled={disabled}
        onChoose={(comments) => onChange({ ...setting, comments })}
      />
      <ChoiceGroup
        legend="Edits"
        choices={EDIT_CHOICES}
        chosen={setting.edits}
        disabled={disabled}
        onChoose={(edits) => onChange({ ...setting, edits })}
      />
    </>
  );
}
