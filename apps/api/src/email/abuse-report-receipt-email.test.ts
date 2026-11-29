import { describe, expect, it } from 'vitest';
import type { Env } from '../types';
import { abuseReportReceiptEmail } from './abuse-report-receipt-email';

// docs/specs/016-platform/abuse-reports.md "Filing" step 7: the receipt Art. 16(4) asks to be sent.

const env = { APP_BASE_URL: 'https://app.test' } as unknown as Env;
const receipt = {
  reference: 'AR-7',
  location: 'https://app.test/document/doc_1#t=tab-1',
  reason: 'privacy',
} as const;

describe('abuseReportReceiptEmail', () => {
  it('names the reference, the document’s link and the reason, and that a decision follows', () => {
    const email = abuseReportReceiptEmail(env, receipt);
    expect(email.kind).toBe('AbuseReportReceipt');
    expect(email.subject).toBe('We received your report');
    expect(email.html).toContain('Reference: AR-7');
    expect(email.html).toContain('href="https://app.test/document/doc_1#t=tab-1"');
    expect(email.html).toContain('Reason: Privacy or personal data');
    expect(email.html).toContain('We will tell you what we decide.');
    expect(email.text).toContain('Reference: AR-7');
    expect(email.text).toContain('Document: https://app.test/document/doc_1#t=tab-1');
    expect(email.unsubscribeUrl).toBeUndefined();
  });

  it('says a stored report is saved for review, with no reference', () => {
    const email = abuseReportReceiptEmail(env, { ...receipt, reference: null });
    expect(email.html).not.toContain('Reference');
    expect(email.html).toContain('Your report is saved and will be reviewed.');
  });

  it('escapes the link', () => {
    const email = abuseReportReceiptEmail(env, { ...receipt, location: 'https://app.test/"<x>' });
    expect(email.html).not.toContain('"<x>');
  });
});
