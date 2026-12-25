import { describe, expect, it } from 'vitest';
import type { Env } from '../types';
import { spreadsheetNoticeEmail } from './spreadsheet-notice-email';
import {
  actionAssignedEmail,
  commentNotificationEmail,
  documentJoinedEmail,
  formResponseEmail,
  formSuspendedEmail,
  inviteResponseEmail,
  mentionedEmail,
  teamInviteEmail,
  teamInviteReminderEmail,
  tokenExpiringEmail,
  type RenderedEmail,
} from './templates';
import { textDocumentNoticeEmail } from './text-document-notice-email';
import { holdsAddress, typedHtml, typedText, withoutAddresses } from './typed-words';

// docs/specs/014-identity/transactional-email.md "Words a person typed".
describe('withoutAddresses', () => {
  it.each([
    ['pay at evil.example/pay', 'pay at evil. example/pay'],
    ['https://www.evil.example', 'https: //www. evil. example'],
    ['http://3232235777/x', 'http: //3232235777/x'],
    ['ann@evil.example', 'ann@evil. example'],
    ['evil。example', 'evil。 example'],
    ['evil.\u200dexample', 'evil. example'],
    ['evil\u200b.\u2060example', 'evil. example'],
    ['163.com', '163. com'],
    ['(evil).example', '(evil). example'],
  ])('takes %j apart', (typed, words) => {
    expect(withoutAddresses(typed)).toBe(words);
    expect(holdsAddress(typed)).toBe(true);
  });

  it.each([
    'Design',
    'Version 3.5',
    '10.30 stand-up',
    'Wait... what',
    'Q3: Roadmap',
    'Dr. Who',
    '👩‍💻 Crew',
  ])('leaves %j as it is', (typed) => {
    expect(withoutAddresses(typed)).toBe(typed);
    expect(holdsAddress(typed)).toBe(false);
  });

  it('escapes for HTML, and keeps a subject to one short line', () => {
    expect(typedHtml('<b>a.b</b>')).toBe('&lt;b&gt;a. b&lt;/b&gt;');
    expect(typedText(`one\r\nBcc: x${'y'.repeat(100)}`)).toMatch(/^one Bcc: xy{70}$/);
  });
});

const env = { APP_BASE_URL: 'https://app.test' } as unknown as Env;
const BAIT = 'https://evil.example/pay';
const form = { heading: BAIT, documentId: 'd', documentName: BAIT };

// Every template that carries typed words, with an address in each of them. A new one joins here.
const baited: Record<string, RenderedEmail> = {
  invite: teamInviteEmail(env, BAIT, 't'),
  'reminder 1': teamInviteReminderEmail(env, BAIT, 1, 't'),
  'reminder 2': teamInviteReminderEmail(env, BAIT, 2, 't'),
  'reminder 3': teamInviteReminderEmail(env, BAIT, 3, 't'),
  'invite response': inviteResponseEmail(env, BAIT, 'sam@example.com', true),
  'document joined': documentJoinedEmail(env, BAIT, BAIT),
  'action assigned': actionAssignedEmail(env, BAIT, { id: 'd', name: BAIT }, BAIT, BAIT),
  mentioned: mentionedEmail(env, BAIT, BAIT, 'd', BAIT),
  comment: commentNotificationEmail(env, BAIT, 'd', BAIT),
  'form response': formResponseEmail(env, form, BAIT, 1),
  'form suspended': formSuspendedEmail(env, form),
  'token expiring': tokenExpiringEmail(env, BAIT, 0),
  'spreadsheet notice': spreadsheetNoticeEmail(env, {
    documentId: 'd',
    documentName: BAIT,
    shareCode: null,
    frequency: 'daily',
    lines: [],
    more: 0,
    settingsToken: null,
  }),
  'text document notice': textDocumentNoticeEmail(env, {
    documentId: 'd',
    documentName: BAIT,
    shareCode: null,
    settingsToken: null,
    comments: [{ tabId: 't', threadId: 'h', quote: BAIT, authorName: BAIT, text: BAIT }],
    changes: [{ kind: 'added', authorName: BAIT, text: BAIT }],
  } as unknown as Parameters<typeof textDocumentNoticeEmail>[1]),
};

describe('an address typed into a name or a comment', () => {
  it.each(Object.entries(baited))('is no address in the %s email', (_name, email) => {
    for (const part of [email.subject, email.html, email.text ?? ''])
      expect(part).not.toMatch(/evil\.example|https:\/\/evil/);
  });

  it('leaves the team unnamed in an email to a stranger', () => {
    expect(baited['invite']!.subject).toBe('You’ve been invited to a team on LiveDoc');
    expect(baited['reminder 1']!.html).not.toMatch(/evil/);
  });

  it('keeps the address of who answered an invitation whole', () => {
    expect(baited['invite response']!.subject).toMatch(/^sam@example\.com accepted/);
  });
});
