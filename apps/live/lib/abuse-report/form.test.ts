import { describe, expect, it } from 'vitest';
import { parseAbuseReportSubmission } from '@livedoc/api-schema';
import {
  abuseReportFormNeeds,
  abuseReportSubmissionOf,
  EMPTY_ABUSE_REPORT_FORM,
  type AbuseReportForm,
  type AbuseReportPlace,
} from './form';

// docs/specs/016-platform/abuse-reports.md "The form": what each field still needs, and the report it makes.

const place: AbuseReportPlace = {
  documentId: 'doc_1',
  link: 'https://docs.nu/document/doc_1',
  shareCode: null,
  tab: { id: 'tab-1', name: 'Notes' },
  selection: { from: 4, to: 19 },
};

const filled: AbuseReportForm = {
  ...EMPTY_ABUSE_REPORT_FORM,
  onlyTab: true,
  withSelection: true,
  reason: 'privacy',
  explanation: '  This page publishes my home address.  ',
  name: ' Ada ',
  email: ' ada@example.com ',
  goodFaith: true,
};

describe('abuseReportFormNeeds', () => {
  it('needs nothing of a whole form', () => {
    expect(abuseReportFormNeeds(filled)).toEqual({});
  });

  it('names what every required field still needs, in the form’s order', () => {
    expect(Object.entries(abuseReportFormNeeds(EMPTY_ABUSE_REPORT_FORM))).toEqual([
      ['reason', 'Choose a reason.'],
      ['explanation', 'Write at least 20 characters.'],
      ['name', 'Enter your name.'],
      ['email', 'Enter your email address.'],
      ['goodFaith', 'Confirm the statement to send the report.'],
    ]);
  });

  it('holds the explanation and the name to their bounds', () => {
    expect(abuseReportFormNeeds({ ...filled, explanation: 'x'.repeat(5001) })).toEqual({
      explanation: 'Write at most 5,000 characters.',
    });
    expect(abuseReportFormNeeds({ ...filled, name: 'x'.repeat(201) })).toEqual({
      name: 'Use at most 200 characters.',
    });
  });

  it('asks for an address that reads as one', () => {
    expect(abuseReportFormNeeds({ ...filled, email: 'ada@home' })).toEqual({
      email: 'Enter an email address like name@example.com.',
    });
  });

  it('lets a child sexual abuse material report go without a name or email, still checking a given email', () => {
    const anonymous = { ...filled, reason: 'child-abuse' as const, name: '', email: '' };
    expect(abuseReportFormNeeds(anonymous)).toEqual({});
    expect(abuseReportFormNeeds({ ...anonymous, email: 'nope' })).toEqual({
      email: 'Enter an email address like name@example.com.',
    });
  });
});

describe('abuseReportSubmissionOf', () => {
  it('makes the report the api takes: where, trimmed, never the document’s words', () => {
    const submission = abuseReportSubmissionOf(filled, place);
    expect(submission).toEqual({
      documentId: 'doc_1',
      tabId: 'tab-1',
      selection: { from: 4, to: 19 },
      reason: 'privacy',
      explanation: 'This page publishes my home address.',
      name: 'Ada',
      email: 'ada@example.com',
      goodFaith: true,
    });
    expect(parseAbuseReportSubmission(submission).ok).toBe(true);
  });

  it('leaves out the tab and the selection unless asked, and an empty name and email', () => {
    expect(
      abuseReportSubmissionOf(
        {
          ...filled,
          onlyTab: false,
          withSelection: false,
          reason: 'child-abuse',
          name: '',
          email: '',
        },
        place,
      ),
    ).toEqual({
      documentId: 'doc_1',
      reason: 'child-abuse',
      explanation: 'This page publishes my home address.',
      goodFaith: true,
    });
  });

  it('leaves out what the place has not got', () => {
    const bare = { ...place, tab: null, selection: null };
    const submission = abuseReportSubmissionOf(filled, bare);
    expect(submission).not.toHaveProperty('tabId');
    expect(submission).not.toHaveProperty('selection');
  });
});
