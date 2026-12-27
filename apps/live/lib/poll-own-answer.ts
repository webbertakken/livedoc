// Which of the running poll's answers is ours (docs/specs/012-collaboration/live-poll.md "Anonymity"): the random name
// the room gave it, told to this page alone. Kept for this page's session, so a refresh finds our answer among the
// ones the room replays, and forgotten when the poll ends or its account leaves this browser.
import { POLL_OWN_ANSWER_KEY } from './account-keepings';

export function rememberOwnAnswer(pollId: string, name: string): void {
  try {
    sessionStorage.setItem(POLL_OWN_ANSWER_KEY, JSON.stringify([pollId, name]));
  } catch {
    // No storage: a refresh asks again, and the room replaces the answer.
  }
}

export function ownAnswerName(pollId: string): string | null {
  try {
    const kept: unknown = JSON.parse(sessionStorage.getItem(POLL_OWN_ANSWER_KEY) ?? 'null');
    return Array.isArray(kept) && kept[0] === pollId && typeof kept[1] === 'string'
      ? kept[1]
      : null;
  } catch {
    return null;
  }
}

export function forgetOwnAnswer(): void {
  try {
    sessionStorage.removeItem(POLL_OWN_ANSWER_KEY);
  } catch {
    // Nothing was kept.
  }
}
