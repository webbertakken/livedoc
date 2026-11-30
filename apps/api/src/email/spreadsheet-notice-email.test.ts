import { describe, expect, it } from 'vitest';
import type { Env } from '../types';
import {
  lineWords,
  spreadsheetNoticeEmail,
  type SpreadsheetNoticeEmailInput,
} from './spreadsheet-notice-email';

// docs/specs/029-sheets/settings.md "Notification rules" (The email; D567, D568).

const env = { APP_BASE_URL: 'https://docs.test' } as Env;
const change = (over: object = {}) =>
  ({
    kind: 'change',
    name: 'Ann',
    cells: 12,
    sheets: ['Costs', 'Q3'],
    moreSheets: 0,
    workbook: false,
    ...over,
  }) as const;
const form = {
  kind: 'form',
  name: 'Survey form',
  responses: 3,
  sheets: ['Responses'],
  moreSheets: 0,
} as const;
const input: SpreadsheetNoticeEmailInput = {
  documentId: 'D 1',
  documentName: 'Budget <b>',
  shareCode: null,
  frequency: 'right-away',
  lines: [change()],
  more: 0,
  settingsToken: 'tok.sig',
};

describe('a spreadsheet’s notification email', () => {
  it('says who changed where, never what', () => {
    expect(lineWords(change())).toEqual({ who: 'Ann', what: 'changed 12 cells in Costs and Q3' });
    expect(lineWords(change({ cells: 1, sheets: ['Costs'] })).what).toBe('changed 1 cell in Costs');
    expect(lineWords(change({ cells: 0, sheets: ['Costs'] })).what).toBe('changed Costs');
    expect(lineWords(change({ sheets: ['A', 'B', null], moreSheets: 2 })).what).toBe(
      'changed 12 cells in A, B, a deleted sheet and 2 more sheets',
    );
    expect(lineWords(change({ cells: 0, sheets: [], workbook: true })).what).toBe(
      'changed the spreadsheet’s settings',
    );
    expect(lineWords(change({ workbook: true })).what).toBe(
      'changed 12 cells in Costs and Q3, and the spreadsheet’s settings',
    );
    expect(lineWords(form)).toEqual({
      who: 'Survey form',
      what: 'received 3 responses in Responses',
    });
    expect(lineWords({ ...form, responses: 1, moreSheets: 1 }).what).toBe(
      'received 1 response in Responses and 1 more sheet',
    );
  });

  it('names the spreadsheet, escaped, in its subject and intro', () => {
    const email = spreadsheetNoticeEmail(env, input);
    expect(email.kind).toBe('SpreadsheetChanges');
    expect(email.subject).toBe('Changes in Budget <b>');
    expect(email.html).toContain('<strong>Budget &lt;b&gt;</strong>');
    expect(email.html).not.toContain('Budget <b>');
    expect(email.html).toContain('<strong>Ann</strong> changed 12 cells in Costs and Q3');
  });

  it('says what it holds in its subject, a digest as one', () => {
    expect(spreadsheetNoticeEmail(env, { ...input, lines: [form] })).toMatchObject({
      kind: 'SpreadsheetFormResponses',
      subject: 'Form responses in Budget <b>',
    });
    const both = spreadsheetNoticeEmail(env, {
      ...input,
      lines: [change(), form],
      frequency: 'daily',
    });
    expect(both).toMatchObject({
      kind: 'SpreadsheetChangesAndFormResponses',
      subject: 'Daily digest: Changes and form responses in Budget <b>',
    });
    expect(both.html).toContain('Your daily digest');
  });

  it('escapes every name and title', () => {
    const { html } = spreadsheetNoticeEmail(env, {
      ...input,
      lines: [change({ name: '<i>Eve</i>', sheets: ['<script>'] })],
    });
    expect(html).toContain('&lt;i&gt;Eve&lt;/i&gt;');
    expect(html).toContain('&lt;script&gt;');
    expect(html).not.toContain('<script>');
  });

  it('counts the lines past the cap', () => {
    expect(spreadsheetNoticeEmail(env, { ...input, more: 4 }).html).toContain('and 4 more');
  });

  it('opens the spreadsheet through the person’s link, and carries the signed rules link', () => {
    const email = spreadsheetNoticeEmail(env, { ...input, shareCode: 'CODE' });
    expect(email.html).toContain('https://docs.test/document/D%201?s=CODE');
    expect(email.html).toContain('https://docs.test/notification-settings?token=tok.sig');
    expect(email.unsubscribeUrl).toBe('https://docs.test/notification-settings?token=tok.sig');
    expect(email.oneClickUrl).toBe('https://docs.test/api/notification-links/tok.sig');
  });

  it('falls back to the spreadsheet on a host that signs nothing', () => {
    const email = spreadsheetNoticeEmail(env, { ...input, settingsToken: null });
    expect(email.oneClickUrl).toBeNull();
    expect(email.unsubscribeUrl).toBe('https://docs.test/document/D%201');
    expect(email.html).not.toContain('notification-settings?token');
  });
});
