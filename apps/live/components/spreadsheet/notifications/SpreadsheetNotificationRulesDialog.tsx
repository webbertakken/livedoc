'use client';

// Tools › Notification Settings › Notification Rules (docs/specs/029-sheets/settings.md "Notification rules"): how
// often this person is emailed of this spreadsheet's changes and form responses, as Google Sheets' Set notification
// rules. Read when it opens; nothing is kept until Save.
import { useEffect, useState } from 'react';
import {
  NO_NOTIFICATION_RULES,
  type NotificationRulesDto,
  type NotificationRulesReadDto,
} from '@livedoc/api-schema';
import { NotificationRuleChoices } from '@/components/notifications/NotificationRuleChoices';
import { OfficeDialog } from '@/components/office/OfficeDialog';

export const RULES_LOAD_FAILED = 'Your notification rules couldn’t be loaded. Try again.';
export const RULES_SAVE_FAILED = 'Your notification rules couldn’t be saved. Try again.';

type Step =
  | { readonly kind: 'loading' }
  | { readonly kind: 'unread' }
  | {
      readonly kind: 'choosing';
      readonly address: string | null;
      readonly refusal: string | null;
      readonly saving: boolean;
    };

export function SpreadsheetNotificationRulesDialog({
  read,
  write,
  onKeeping,
  onClose,
}: {
  /** The person's rules as kept, and the address they email. */
  read: () => Promise<NotificationRulesReadDto>;
  /** Keeps the rules; throws when it cannot. */
  write: (rules: NotificationRulesDto) => Promise<unknown>;
  /** Rules are being kept: told before the write, as every settings flip is counted before it lands. */
  onKeeping: (rules: NotificationRulesDto) => void;
  onClose: () => void;
}) {
  const [step, setStep] = useState<Step>({ kind: 'loading' });
  const [rules, setRules] = useState<NotificationRulesDto>(NO_NOTIFICATION_RULES);
  useEffect(() => {
    let live = true;
    read().then(
      (kept) => {
        if (!live) return;
        setRules(kept.rules);
        setStep({ kind: 'choosing', address: kept.address, refusal: null, saving: false });
      },
      () => {
        if (live) setStep({ kind: 'unread' });
      },
    );
    return () => {
      live = false;
    };
  }, [read]);

  const choosing = step.kind === 'choosing' ? step : null;
  const save = () => {
    if (!choosing) return;
    setStep({ ...choosing, refusal: null, saving: true });
    onKeeping(rules);
    write(rules).then(
      () => onClose(),
      () => setStep({ ...choosing, refusal: RULES_SAVE_FAILED, saving: false }),
    );
  };
  const disabled = !choosing || choosing.saving;
  const problem = step.kind === 'unread' ? RULES_LOAD_FAILED : (choosing?.refusal ?? null);
  return (
    <OfficeDialog
      helpArticle="spreadsheetReview"
      open
      onClose={onClose}
      title="Set Notification Rules"
      primary={{ label: 'Save', onPress: save, disabled }}
    >
      <div className="flex flex-col gap-6 pt-1" aria-busy={step.kind === 'loading'}>
        {choosing?.address ? (
          <p className="text-body">
            Notify me at <strong className="font-medium">{choosing.address}</strong>
          </p>
        ) : null}
        <NotificationRuleChoices rules={rules} disabled={disabled} onChange={setRules} />
        {problem ? (
          <p role="alert" className="text-body text-red-700 dark:text-red-300">
            {problem}
          </p>
        ) : null}
      </div>
    </OfficeDialog>
  );
}
