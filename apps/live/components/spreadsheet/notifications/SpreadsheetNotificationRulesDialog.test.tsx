// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { NotificationRulesReadDto } from '@livedoc/api-schema';
import {
  RULES_LOAD_FAILED,
  RULES_SAVE_FAILED,
  SpreadsheetNotificationRulesDialog,
} from './SpreadsheetNotificationRulesDialog';

// docs/specs/029-sheets/settings.md "Notification rules" (The rules).

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

const KEPT: NotificationRulesReadDto = {
  rules: { changes: 'daily', form: 'never' },
  address: 'me@x.test',
};

async function open({
  read = vi.fn(async () => KEPT),
  write = vi.fn(async (): Promise<unknown> => undefined),
} = {}) {
  const onKeeping = vi.fn();
  const onClose = vi.fn();
  render(
    <SpreadsheetNotificationRulesDialog
      read={read}
      write={write}
      onKeeping={onKeeping}
      onClose={onClose}
    />,
  );
  await act(async () => {});
  return { read, write, onKeeping, onClose };
}

const group = (name: string) => screen.getByRole('group', { name });
const radioIn = (g: string, name: string) =>
  group(g).querySelectorAll<HTMLInputElement>('input[type="radio"]')[
    ['Never', 'Email Right Away', 'Email Daily Digest'].indexOf(name)
  ]!;

describe('Set Notification Rules', () => {
  it('shows the rules as kept and the address they email', async () => {
    await open();
    expect(screen.getByRole('dialog', { name: 'Set Notification Rules' })).toBeTruthy();
    expect(screen.getByText('me@x.test')).toBeTruthy();
    expect(radioIn('When Any Changes Are Made', 'Email Daily Digest').checked).toBe(true);
    expect(radioIn('When a User Submits a Form', 'Never').checked).toBe(true);
  });

  it('keeps nothing until Save, then tells, keeps and closes', async () => {
    const { write, onKeeping, onClose } = await open();
    fireEvent.click(radioIn('When a User Submits a Form', 'Email Right Away'));
    expect(write).not.toHaveBeenCalled();
    await act(async () => fireEvent.click(screen.getByRole('button', { name: /^Save$/ })));
    const rules = { changes: 'daily', form: 'right-away' };
    expect(onKeeping).toHaveBeenCalledWith(rules);
    expect(write).toHaveBeenCalledWith(rules);
    expect(onClose).toHaveBeenCalled();
  });

  it('stays open saying so when the save fails', async () => {
    const { onClose } = await open({ write: vi.fn(async () => Promise.reject(new Error('x'))) });
    await act(async () => fireEvent.click(screen.getByRole('button', { name: /^Save$/ })));
    expect(screen.getByRole('alert').textContent).toBe(RULES_SAVE_FAILED);
    expect(onClose).not.toHaveBeenCalled();
    expect(screen.getByRole<HTMLButtonElement>('button', { name: /^Save$/ }).disabled).toBe(false);
  });

  it('says so when the rules cannot be read, and Save waits', async () => {
    await open({ read: vi.fn(async () => Promise.reject(new Error('x'))) });
    expect(screen.getByRole('alert').textContent).toBe(RULES_LOAD_FAILED);
    expect(screen.getByRole<HTMLButtonElement>('button', { name: /^Save$/ }).disabled).toBe(true);
  });

  it('waits on Save while the rules load', async () => {
    await open({ read: vi.fn(() => new Promise<NotificationRulesReadDto>(() => {})) });
    expect(screen.getByRole<HTMLButtonElement>('button', { name: /^Save$/ }).disabled).toBe(true);
  });
});
