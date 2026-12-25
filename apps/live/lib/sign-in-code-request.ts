// Asking for a sign-in code (docs/specs/014-identity/auth-and-guest-access.md "How often a code may be asked for"):
// the one call of both auth pages and of verifying again before deleting the account, and what its answer means for
// the code step.
import type { AuthClient } from '@/lib/auth-client';
import { authErrorCopy } from '@/lib/auth-errors';

// How long "Send a new code" waits after a send (D19). Safe range: 15 to 60 s.
export const CODE_RESEND_COOLDOWN_S = 30;

export type CodeAnswer =
  // `newAddressesFrom` (ms): only an address with an account is sent this code; the others can ask again from then on.
  | { kind: 'sent'; nextCodeAt: number; newAddressesFrom: number | null }
  // No new code before `nextCodeAt`; the last one sent works until it runs out.
  | { kind: 'used-up'; nextCodeAt: number; error: string }
  | { kind: 'failed'; error: string };

const momentIn = (answer: unknown, field: 'nextAt' | 'newAddressesFrom'): number | null => {
  const value = (answer as Record<string, unknown> | null)?.[field];
  return typeof value === 'number' ? value : null;
};

export async function askForSignInCode(
  client: Pick<AuthClient, 'emailOtp'>,
  email: string,
): Promise<CodeAnswer> {
  try {
    const { data, error } = await client.emailOtp.sendVerificationOtp({ email, type: 'sign-in' });
    if (!error) {
      return {
        kind: 'sent',
        nextCodeAt: Date.now() + CODE_RESEND_COOLDOWN_S * 1000,
        newAddressesFrom: momentIn(data, 'newAddressesFrom'),
      };
    }
    const nextCodeAt = momentIn(error, 'nextAt');
    if (nextCodeAt === null) return { kind: 'failed', error: authErrorCopy(error) };
    return { kind: 'used-up', nextCodeAt, error: authErrorCopy(error) };
  } catch (err) {
    return { kind: 'failed', error: authErrorCopy(err) };
  }
}
