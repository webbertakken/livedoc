'use client';

// Tools > Protect > Set passwords and permissions' dialog (docs/specs/035-pdf-documents/redaction-and-protection.md
// "The dialog", "Passwords"): two ticks, each showing its password, its Confirm and a strength meter; the permissions
// under the second; what is encrypted once either is on. Protect (Save on a protected file) is dimmed until every
// password shown is typed and confirmed; a mismatch, a repeat or a password too long is said under its field.
import { useId, useState } from 'react';
import {
  passwordStrength,
  Protection,
  tooLong,
  type PasswordEntry,
  type PdfProtectionRead,
  type ProtectionChoices,
  type ProtectionEncrypts,
  type ProtectionSettings,
} from '@livedoc/pdf-documents';
import { OfficeDialog } from '@/components/office/OfficeDialog';
import { OFFICE_PANEL_CONTROL, OFFICE_PANEL_SELECT } from '@/components/office/OfficePanel';
import {
  CHANGES_CHOICES,
  ENCRYPTS_CHOICES,
  PRINTING_CHOICES,
  PROBLEM_COPY,
  PROTECT_COPY as COPY,
  STRENGTH_WORDS,
} from '@/lib/pdf-document/pdf-protect';
import { PAGES_OPTION, PAGES_RADIO } from './PdfPagesChoice';

const GROUP = 'grid gap-2';
const NOTE = 'text-supporting text-(--office-muted)';
const PROBLEM = 'text-supporting text-(--office-error)';
const STEPS = ['weak', 'fair', 'good', 'strong'] as const;
const EMPTY: PasswordEntry = { password: '', confirm: '' };
const ALLOWED: ProtectionChoices = { printing: 'allowed', changes: 'any', copying: true };

/** A password's bar of four steps and its word: the word says it, the colour only follows. */
function StrengthMeter({ password }: { password: string }) {
  const { word } = passwordStrength(password);
  const filled = password === '' ? 0 : STEPS.indexOf(word) + 1;
  return (
    <div className="flex items-center gap-2" data-pdf-strength={password === '' ? '' : word}>
      <div aria-hidden className="grid w-24 grid-cols-4 gap-0.5">
        {STEPS.map((step, at) => (
          <span
            key={step}
            className={`h-1 rounded-control ${
              at >= filled
                ? 'bg-(--office-line)'
                : word === 'weak'
                  ? 'bg-(--office-error)'
                  : 'bg-(--office-primary)'
            }`}
          />
        ))}
      </div>
      <span className={NOTE}>{password === '' ? '' : `Strength: ${STRENGTH_WORDS[word]}`}</span>
    </div>
  );
}

/** A password, its second entry and its meter; what is wrong with them said under the field it concerns. */
function PasswordFields({
  label,
  entry,
  onChange,
  problem,
}: {
  label: string;
  entry: PasswordEntry;
  onChange: (entry: PasswordEntry) => void;
  // What is wrong beyond its own two fields: the same password as the other.
  problem: string | null;
}) {
  const id = useId();
  const long = tooLong(entry.password) ? PROBLEM_COPY['too-long']! : null;
  const mismatch =
    entry.confirm !== '' && entry.confirm !== entry.password ? PROBLEM_COPY.mismatch! : null;
  const first = long ?? problem;
  const field = `${OFFICE_PANEL_CONTROL} w-full`;
  return (
    <div className="grid gap-1 ps-6">
      <label htmlFor={`${id}-password`} className="text-body">
        {label}
      </label>
      <input
        id={`${id}-password`}
        type="password"
        autoComplete="new-password"
        value={entry.password}
        onChange={(event) => onChange({ ...entry, password: event.target.value })}
        aria-invalid={first ? true : undefined}
        aria-describedby={first ? `${id}-problem` : `${id}-strength`}
        className={field}
      />
      {first ? (
        <p id={`${id}-problem`} role="alert" className={PROBLEM}>
          {first}
        </p>
      ) : null}
      <div id={`${id}-strength`}>
        <StrengthMeter password={entry.password} />
      </div>
      <label htmlFor={`${id}-confirm`} className="text-body">
        {COPY.confirm}
      </label>
      <input
        id={`${id}-confirm`}
        type="password"
        autoComplete="new-password"
        value={entry.confirm}
        onChange={(event) => onChange({ ...entry, confirm: event.target.value })}
        aria-invalid={mismatch ? true : undefined}
        aria-describedby={mismatch ? `${id}-mismatch` : undefined}
        className={field}
      />
      {mismatch ? (
        <p id={`${id}-mismatch`} role="alert" className={PROBLEM}>
          {mismatch}
        </p>
      ) : null}
    </div>
  );
}

function Choice<T extends string>({
  label,
  value,
  choices,
  onChange,
}: {
  label: string;
  value: T;
  choices: readonly { readonly value: T; readonly name: string }[];
  onChange: (value: T) => void;
}) {
  const id = useId();
  return (
    <div className="grid gap-1">
      <label htmlFor={id} className="text-body">
        {label}
      </label>
      <select
        id={id}
        value={value}
        onChange={(event) => onChange(event.target.value as T)}
        className={OFFICE_PANEL_SELECT}
      >
        {choices.map((choice) => (
          <option key={choice.value} value={choice.value}>
            {choice.name}
          </option>
        ))}
      </select>
    </div>
  );
}

export function PdfProtectDialog({
  read,
  busy,
  onProtect,
  onCancel,
}: {
  // The file's protection, as the dialog opens on it.
  read: PdfProtectionRead;
  busy: boolean;
  onProtect: (settings: ProtectionSettings) => void;
  onCancel: () => void;
}) {
  const encryptsName = useId();
  const [openOn, setOpenOn] = useState(read.protected && read.open);
  const [limitOn, setLimitOn] = useState(read.protected && read.limits);
  const [open, setOpen] = useState(EMPTY);
  const [permissions, setPermissions] = useState(EMPTY);
  const [choices, setChoices] = useState<ProtectionChoices>(
    read.protected ? read.choices : ALLOWED,
  );
  const [encrypts, setEncrypts] = useState<ProtectionEncrypts>(
    read.protected ? read.encrypts : 'everything',
  );
  const problem = Protection.problemOf({
    open: openOn ? open : null,
    permissions: limitOn ? permissions : null,
  });
  const same = problem === 'same' ? PROBLEM_COPY.same! : null;
  const busyLabel = read.protected ? COPY.save : COPY.protect;
  return (
    <OfficeDialog
      helpArticle="pdfTools"
      open
      onClose={onCancel}
      title={COPY.title}
      primary={{
        label: busy ? COPY.protecting : busyLabel,
        onPress: () => {
          if (problem !== null) return;
          onProtect({
            open: openOn ? open.password : null,
            permissions: limitOn ? permissions.password : null,
            choices,
            encrypts,
          });
        },
        disabled: busy || problem !== null,
      }}
    >
      <div className="grid max-h-[70vh] min-h-0 gap-4 overflow-y-auto pe-1" data-pdf-protect="">
        <fieldset className={GROUP} disabled={busy}>
          <label className={PAGES_OPTION}>
            <input
              type="checkbox"
              className={PAGES_RADIO}
              checked={openOn}
              onChange={(event) => setOpenOn(event.target.checked)}
            />
            {COPY.openTick}
          </label>
          {openOn ? (
            <>
              <PasswordFields
                label={COPY.openPassword}
                entry={open}
                onChange={setOpen}
                problem={null}
              />
              <p className={`${NOTE} ps-6`}>{COPY.forget}</p>
            </>
          ) : null}
        </fieldset>
        <fieldset className={GROUP} disabled={busy}>
          <label className={PAGES_OPTION}>
            <input
              type="checkbox"
              className={PAGES_RADIO}
              checked={limitOn}
              onChange={(event) => setLimitOn(event.target.checked)}
            />
            {COPY.limitTick}
          </label>
          {limitOn ? (
            <>
              <PasswordFields
                label={COPY.permissionsPassword}
                entry={permissions}
                onChange={setPermissions}
                problem={same}
              />
              <div className="grid gap-2 ps-6">
                <Choice
                  label={COPY.printing}
                  value={choices.printing}
                  choices={PRINTING_CHOICES}
                  onChange={(printing) => setChoices({ ...choices, printing })}
                />
                <Choice
                  label={COPY.changes}
                  value={choices.changes}
                  choices={CHANGES_CHOICES}
                  onChange={(changes) => setChoices({ ...choices, changes })}
                />
                <Choice
                  label={COPY.copying}
                  value={choices.copying ? 'allowed' : 'none'}
                  choices={[
                    { value: 'allowed', name: 'Allowed' },
                    { value: 'none', name: 'Not allowed' },
                  ]}
                  onChange={(copying) => setChoices({ ...choices, copying: copying === 'allowed' })}
                />
                <p className={NOTE}>{COPY.request}</p>
              </div>
            </>
          ) : null}
        </fieldset>
        {openOn || limitOn ? (
          <fieldset className={GROUP} disabled={busy}>
            <legend className="mb-1 text-body">{COPY.encrypts}</legend>
            {ENCRYPTS_CHOICES.map((choice) => (
              <label key={choice.value} className={PAGES_OPTION}>
                <input
                  type="radio"
                  name={encryptsName}
                  className={PAGES_RADIO}
                  checked={encrypts === choice.value}
                  onChange={() => setEncrypts(choice.value)}
                />
                {choice.name}
              </label>
            ))}
            <p className={NOTE}>{COPY.cipher}</p>
            <p className={NOTE}>{COPY.purge}</p>
          </fieldset>
        ) : null}
      </div>
    </OfficeDialog>
  );
}
