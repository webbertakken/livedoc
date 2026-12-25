// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { clockCopy, EmailCodeStep } from './EmailCodeStep';

// docs/specs/014-identity/auth-and-guest-access.md "Typing the code".

const NOW = new Date(2026, 11, 3, 12, 0, 0).getTime();
const onSubmit = vi.fn();

function show(nextCodeAt = NOW): HTMLInputElement {
  render(
    <EmailCodeStep
      email="ann@example.com"
      nextCodeAt={nextCodeAt}
      busy={false}
      outboxHref={null}
      onSubmit={onSubmit}
      onResend={() => {}}
    />,
  );
  return screen.getByLabelText<HTMLInputElement>('8-character code');
}

const enter = (field: HTMLInputElement, value: string) =>
  fireEvent.change(field, { target: { value } });

beforeEach(() => {
  vi.useFakeTimers({ now: NOW });
  onSubmit.mockClear();
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe('the field for the code', () => {
  it('asks a phone for a one-time code, in capitals, on the letter keyboard', () => {
    const field = show();

    expect(field.autocomplete).toBe('one-time-code');
    expect(field.getAttribute('autocapitalize')).toBe('characters');
    expect(field.inputMode).not.toBe('numeric');
    expect(field.maxLength).toBe(-1);
  });

  it.each([
    'K7QM-4XPB',
    'k7qm4xpb',
    'Your LiveDoc sign-in code is K7QM-4XPB. It works for 5 minutes.',
  ])('sends the code as soon as %j holds one', (value) => {
    const field = show();

    enter(field, value);

    expect(onSubmit).toHaveBeenCalledExactlyOnceWith('K7QM4XPB');
    expect(field.value).toBe('K7QM-4XPB');
  });

  it('leaves half a code as it was typed, and sends nothing', () => {
    const field = show();

    enter(field, 'k7qm-4');

    expect(field.value).toBe('k7qm-4');
    expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Sign in' }).disabled).toBe(true);
    expect(onSubmit).not.toHaveBeenCalled();
  });
});

describe('sending a new code', () => {
  it('counts a short wait down', () => {
    show(NOW + 30_000);

    expect(screen.getByRole('button', { name: 'Send a new code (30s)' })).toBeTruthy();
    act(() => void vi.advanceTimersByTime(30_000));

    expect(
      screen.getByRole<HTMLButtonElement>('button', { name: 'Send a new code' }).disabled,
    ).toBe(false);
  });

  it('names the end of a long wait on the clock', () => {
    const later = NOW + 40 * 60_000;
    show(later);

    expect(
      screen.getByRole('button', { name: `Send a new code ${clockCopy(later, NOW)}` }),
    ).toBeTruthy();
    expect(clockCopy(later, NOW)).toMatch(/^at 12:40/);
    expect(clockCopy(NOW + 13 * 3_600_000, NOW)).toMatch(/^tomorrow at 0?1:00/);
  });
});
