import { describe, expect, it } from 'vitest';
import {
  ABUSE_REPORT_LIMITS,
  ABUSE_REPORT_REASONS,
  abuseReasonLabel,
  isAbuseReportEmail,
  parseAbuseReportSubmission,
} from './abuse-report';

// docs/specs/016-platform/abuse-reports.md "The form", "Filing" step 3.

const explanation = 'This page publishes my home address and phone number.';

const body = (extra: Record<string, unknown> = {}) => ({
  documentId: 'doc_1',
  reason: 'privacy',
  explanation,
  name: 'Ada Lovelace',
  email: 'ada@example.com',
  goodFaith: true,
  ...extra,
});

const problem = (raw: unknown) => {
  const parsed = parseAbuseReportSubmission(raw);
  return parsed.ok ? null : parsed.problem;
};

describe('ABUSE_REPORT_REASONS', () => {
  it('lists the nine reasons, child sexual abuse material first (D667)', () => {
    expect(ABUSE_REPORT_REASONS.map((r) => r.label)).toEqual([
      'Child sexual abuse material',
      'Terrorist content',
      'Illegal hate speech',
      'Violence or threats',
      'Non-consensual intimate images',
      'Scam or fraud',
      'Intellectual property infringement',
      'Privacy or personal data',
      'Other illegal content',
    ]);
  });

  it('names each by its label', () => {
    expect(abuseReasonLabel('child-abuse')).toBe('Child sexual abuse material');
    expect(abuseReasonLabel('other')).toBe('Other illegal content');
  });
});

describe('isAbuseReportEmail', () => {
  it.each(['ada@example.com', 'a.b+c@mail.example.org'])('takes %s', (email) => {
    expect(isAbuseReportEmail(email)).toBe(true);
  });

  it.each(['ada', 'ada@example', 'a@b@c.com', '@example.com', 'ada@.com', 'ada@example.', ''])(
    'refuses %j',
    (email) => {
      expect(isAbuseReportEmail(email)).toBe(false);
    },
  );

  it('refuses an address over 254 characters', () => {
    expect(isAbuseReportEmail(`${'a'.repeat(243)}@example.com`)).toBe(false);
    expect(isAbuseReportEmail(`${'a'.repeat(242)}@example.com`)).toBe(true);
  });
});

describe('parseAbuseReportSubmission', () => {
  it('reads a whole report, trimmed, dropping any other field', () => {
    const parsed = parseAbuseReportSubmission(
      body({
        tabId: 'tab-1',
        selection: { from: 4, to: 19 },
        explanation: `  ${explanation}  `,
        name: ' Ada Lovelace ',
        email: ' ada@example.com ',
        content: 'the words',
      }),
    );
    expect(parsed).toEqual({
      ok: true,
      submission: {
        documentId: 'doc_1',
        tabId: 'tab-1',
        selection: { from: 4, to: 19 },
        reason: 'privacy',
        explanation,
        name: 'Ada Lovelace',
        email: 'ada@example.com',
        goodFaith: true,
      },
    });
  });

  it('refuses what is not an object', () => {
    expect(problem(null)).toBe('not_an_object');
    expect(problem([])).toBe('not_an_object');
  });

  it.each([undefined, '', 'a/b', 7, 'x'.repeat(201)])('refuses the document id %j', (id) => {
    expect(problem(body({ documentId: id }))).toBe('document_invalid');
  });

  it.each(['', 'a b', 3, 'x'.repeat(65)])('refuses the tab id %j', (tabId) => {
    expect(problem(body({ tabId }))).toBe('tab_invalid');
  });

  it.each([
    { from: 5, to: 5 },
    { from: 6, to: 5 },
    { from: -1, to: 5 },
    { from: 1.5, to: 5 },
    { from: 1 },
    [1, 2],
    'x',
  ])('refuses the selection %j', (selection) => {
    expect(problem(body({ selection }))).toBe('selection_invalid');
  });

  it.each([undefined, 'spam', 'Privacy or personal data'])('refuses the reason %j', (reason) => {
    expect(problem(body({ reason }))).toBe('reason_invalid');
  });

  it('holds the explanation to 20 to 5,000 characters, counted once trimmed (D669)', () => {
    expect(ABUSE_REPORT_LIMITS).toMatchObject({ explanationMin: 20, explanationMax: 5000 });
    expect(problem(body({ explanation: ` ${'x'.repeat(19)} ` }))).toBe('explanation_too_short');
    expect(problem(body({ explanation: undefined }))).toBe('explanation_too_short');
    expect(problem(body({ explanation: 'x'.repeat(20) }))).toBeNull();
    expect(problem(body({ explanation: 'x'.repeat(5000) }))).toBeNull();
    expect(problem(body({ explanation: 'x'.repeat(5001) }))).toBe('explanation_too_long');
  });

  it('asks for a name and an email', () => {
    expect(problem(body({ name: undefined }))).toBe('name_missing');
    expect(problem(body({ name: '   ' }))).toBe('name_missing');
    expect(problem(body({ email: undefined }))).toBe('email_missing');
    expect(problem(body({ email: '' }))).toBe('email_missing');
  });

  it('holds the name to 200 characters and the email to an address', () => {
    expect(problem(body({ name: 'x'.repeat(200) }))).toBeNull();
    expect(problem(body({ name: 'x'.repeat(201) }))).toBe('name_too_long');
    expect(problem(body({ name: 5 }))).toBe('name_missing');
    expect(problem(body({ email: 'ada' }))).toBe('email_invalid');
    expect(problem(body({ email: 5 }))).toBe('email_invalid');
  });

  it('lets a child sexual abuse material report leave out the name and email (Art. 16(2)(c))', () => {
    const parsed = parseAbuseReportSubmission(
      body({ reason: 'child-abuse', name: undefined, email: '  ' }),
    );
    expect(parsed).toEqual({
      ok: true,
      submission: { documentId: 'doc_1', reason: 'child-abuse', explanation, goodFaith: true },
    });
  });

  it('still checks a name or email a child sexual abuse material report gives', () => {
    expect(problem(body({ reason: 'child-abuse', email: 'ada' }))).toBe('email_invalid');
    expect(problem(body({ reason: 'child-abuse', name: 'x'.repeat(201) }))).toBe('name_too_long');
  });

  it.each([undefined, false, 'true', 1])(
    'asks for the good-faith statement, not %j',
    (goodFaith) => {
      expect(problem(body({ goodFaith }))).toBe('statement_missing');
    },
  );
});
