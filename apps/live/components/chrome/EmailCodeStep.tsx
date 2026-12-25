'use client';

// The code step of both auth pages, and of the re-verification before deleting the account
// (docs/specs/014-identity/auth-and-guest-access.md): "We sent a code
// to <email>", one field for the code, "Sign in", and the two ways out, "Use a different email" and "Send a new code"
// (held until the next one can be asked for, counting down silently and announced once it is available).

import { formatTypedCode, readSignInCode, SIGN_IN_CODE_LENGTH } from '@livedoc/api-schema';
import { Button, TextInput } from '@livedoc/ui';
import { useEffect, useId, useState } from 'react';

// A wait longer than this names its end on the clock instead of counting down.
const COUNTDOWN_S = 90;

const LINK =
  'font-medium text-brand-700 hover:underline disabled:cursor-not-allowed disabled:text-slate-400 disabled:no-underline dark:text-brand-400 dark:disabled:text-slate-500';

// "at 14:00", or "tomorrow at 01:00" where the day turns first (the ceilings renew in UTC).
export function clockCopy(at: number, now: number): string {
  const time = new Date(at).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  const sameDay = new Date(at).toDateString() === new Date(now).toDateString();
  return sameDay ? `at ${time}` : `tomorrow at ${time}`;
}

export function EmailCodeStep({
  email,
  nextCodeAt,
  newAddressesFrom = null,
  busy,
  submitLabel = 'Sign in',
  outboxHref,
  errorId,
  onSubmit,
  onResend,
  onBack,
  backLabel = 'Use a different email',
}: {
  email: string;
  // When the next code can be asked for (ms). The page keys the step on the last send, so a new code starts with an
  // empty field and the cursor in it.
  nextCodeAt: number;
  // Set while only an address with an account is sent a code: when the others can ask again (ms).
  newAddressesFrom?: number | null;
  busy: boolean;
  submitLabel?: string;
  // Previews send no email: a link to where the code landed (docs/specs/014-identity/auth-and-guest-access.md
  // "Previews"); null on a host that sends real email.
  outboxHref: string | null;
  // The page's error, so the field is described by it (and focus can move there).
  errorId?: string;
  onSubmit: (code: string) => void;
  onResend: () => void;
  onBack?: () => void;
  backLabel?: string;
}) {
  const fieldId = useId();
  // As typed: rewriting a field while a phone's keyboard is composing in it doubles letters.
  const [typed, setTyped] = useState('');
  const code = readSignInCode(typed);
  const now = useNowUntil(nextCodeAt);
  const remaining = secondsLeft(nextCodeAt, now);

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        if (code && !busy) onSubmit(code);
      }}
      className="space-y-4"
    >
      <p className="text-body text-slate-600 dark:text-slate-400">
        We sent a code to <strong className="text-slate-900 dark:text-slate-100">{email}</strong>.
        Use the newest code if you asked for more than one.
      </p>
      {newAddressesFrom ? (
        <p className="text-body text-slate-600 dark:text-slate-400">
          Many new addresses asked for a code today. If yours has no account yet, no code comes now:
          ask for one again {clockCopy(newAddressesFrom, now)}.
        </p>
      ) : null}
      {outboxHref ? (
        <p className="text-body">
          <a href={outboxHref} target="_blank" rel="noreferrer" className={LINK}>
            This preview sends no email: see the code
          </a>
        </p>
      ) : null}
      <div>
        <label
          htmlFor={fieldId}
          className="mb-1.5 block text-body text-slate-700 dark:text-slate-300"
        >
          {SIGN_IN_CODE_LENGTH}-character code
        </label>
        <TextInput
          id={fieldId}
          autoFocus
          name="code"
          type="text"
          autoComplete="one-time-code"
          autoCapitalize="characters"
          autoCorrect="off"
          spellCheck={false}
          value={typed}
          aria-describedby={errorId}
          onChange={(e) => {
            const next = readSignInCode(e.target.value);
            setTyped(next ? formatTypedCode(next) : e.target.value);
            // The last character sends it: nobody needs to reach for the button.
            if (next && !busy) onSubmit(next);
          }}
          className="text-center text-dialog-title uppercase tabular-nums"
        />
      </div>
      <Button type="submit" size="md" disabled={busy || !code} className="w-full shadow-sm">
        {busy ? 'Signing in…' : submitLabel}
      </Button>
      <div className="flex flex-wrap justify-between gap-2 text-body">
        {onBack ? (
          <button type="button" onClick={onBack} disabled={busy} className={LINK}>
            {backLabel}
          </button>
        ) : (
          <span />
        )}
        <button type="button" onClick={onResend} disabled={busy || remaining > 0} className={LINK}>
          <span aria-live="off">
            {remaining === 0
              ? 'Send a new code'
              : remaining > COUNTDOWN_S
                ? `Send a new code ${clockCopy(nextCodeAt, now)}`
                : `Send a new code (${remaining}s)`}
          </span>
        </button>
      </div>
      <p role="status" className="sr-only">
        {remaining === 0 ? 'You can send a new code now.' : ''}
      </p>
    </form>
  );
}

// Whole seconds from `now` until the next code can be asked for.
export function secondsLeft(nextCodeAt: number, now: number): number {
  return Math.max(0, Math.ceil((nextCodeAt - now) / 1000));
}

// The time, ticking once a second until the next code can be asked for.
function useNowUntil(nextCodeAt: number): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = window.setInterval(() => {
      setNow(Date.now());
      if (secondsLeft(nextCodeAt, Date.now()) === 0) window.clearInterval(id);
    }, 1000);
    return () => window.clearInterval(id);
  }, [nextCodeAt]);
  return now;
}
