import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Env } from '../types';
import { rowsNotice, type RowsNews } from '../written-rows/tell-operator';
import { tellOperator } from './operator-notice';

// docs/specs/016-platform/written-rows.md "Webber hears of it".

const { sendEmail, operatorAddress } = vi.hoisted(() => ({
  sendEmail: vi.fn(async (_env: unknown, _email: Record<string, string>) => ({ sent: true })),
  operatorAddress: vi.fn(async (): Promise<string | null> => 'webber@docs.test'),
}));
vi.mock('../email/client', async (original) => ({
  ...(await original<typeof import('../email/client')>()),
  emailEnabled: (env: { EMAIL_ON?: boolean }) => env.EMAIL_ON === true,
  sendEmail,
}));
vi.mock('./operator-email', () => ({ operatorAddress }));

const env = { EMAIL_ON: true } as unknown as Env;
const COUNTS = { all: 15_200_000, guests: 9_900_000 };

afterEach(() => {
  sendEmail.mockClear();
  vi.restoreAllMocks();
});

describe('telling the operator', () => {
  it('writes to the Bug Tracker owner in plain words', async () => {
    vi.spyOn(console, 'info').mockImplementation(() => {});
    expect(await tellOperator(env, rowsNotice('guest-mark', COUNTS), 0)).toBe(true);
    const email = sendEmail.mock.calls[0]![1];
    expect(email).toMatchObject({ to: 'webber@docs.test', kind: 'OperatorNotice' });
    expect(email.subject).toBe('Guests write no more today');
    expect(email.text).toContain('15.2 million rows, 9.9 million of them by guests');
    expect(email.html).toContain('Your own documents go on');
  });

  it('says of each thing what it is', () => {
    const news: RowsNews[] = ['early', 'guest-payer', 'new-account-group', 'account-mark'];
    expect(news.map((each) => rowsNotice(each, COUNTS).subject)).toEqual([
      'LiveDoc writes more than usual today',
      'A guest network reached its ceiling for today',
      'New accounts write no more today',
      'All accounts but yours write no more today',
    ]);
  });

  it('is done where there is nobody to tell, and not when the email did not go', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const notice = rowsNotice('early', COUNTS);
    expect(await tellOperator({} as Env, notice, 0)).toBe(true);
    operatorAddress.mockResolvedValueOnce(null);
    expect(await tellOperator(env, notice, 0)).toBe(true);
    expect(sendEmail).not.toHaveBeenCalled();
    sendEmail.mockResolvedValueOnce({ sent: false });
    expect(await tellOperator(env, notice, 0)).toBe(false);
    sendEmail.mockRejectedValueOnce(new Error('down'));
    expect(await tellOperator(env, notice, 0)).toBe(false);
  });
});
