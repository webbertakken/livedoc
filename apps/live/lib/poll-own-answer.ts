// Which of the running poll's answers is ours (docs/specs/012-collaboration/live-poll.md "Anonymity"): the random name
// the room gave it, told to this page alone. Kept for this page's session, so a refresh finds our answer among the
// ones the room replays, and forgotten when the poll ends.

const KEY = 'livedoc:poll-own-answer';

export function rememberOwnAnswer(pollId: string, name: string): void {
  try {
    sessionStorage.setItem(KEY, JSON.stringify([pollId, name]));
  } catch {
    // No storage: a refresh asks again, and the room replaces the answer.
  }
}

export function ownAnswerName(pollId: string): string | null {
  try {
    const kept: unknown = JSON.parse(sessionStorage.getItem(KEY) ?? 'null');
    return Array.isArray(kept) && kept[0] === pollId && typeof kept[1] === 'string'
      ? kept[1]
      : null;
  } catch {
    return null;
  }
}

export function forgetOwnAnswer(): void {
  try {
    sessionStorage.removeItem(KEY);
  } catch {
    // Nothing was kept.
  }
}
