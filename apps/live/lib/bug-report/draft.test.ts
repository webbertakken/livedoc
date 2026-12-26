// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { BUG_REPORT_DRAFT_KEY, BUG_REPORT_DRAFT_SCREENSHOT_KEY } from '../account-keepings';
import { bugReportDrafts } from './draft';

// docs/specs/016-platform/bug-reports.md "The form" (the draft).

const shot = { contentType: 'image/webp', data: 'AAAA' } as const;

afterEach(() => {
  localStorage.clear();
  vi.restoreAllMocks();
});

describe('bug report draft', () => {
  const drafts = bugReportDrafts(null);

  it('reads an empty draft when nothing is kept', () => {
    expect(drafts.read()).toEqual({ title: '', details: '', screenshot: null });
  });

  it('keeps the words and the screenshot apart, and reads both back', () => {
    drafts.saveText({ title: 'Save fails', details: 'Spins' });
    expect(drafts.saveScreenshot(shot)).toBe(true);
    expect(localStorage.getItem(BUG_REPORT_DRAFT_KEY)).not.toContain('AAAA');
    expect(drafts.read()).toEqual({
      title: 'Save fails',
      details: 'Spins',
      screenshot: shot,
    });
  });

  it('forgets the words once both fields are empty, and the screenshot once removed', () => {
    drafts.saveText({ title: 'x', details: '' });
    drafts.saveScreenshot(shot);
    drafts.saveText({ title: '', details: '' });
    drafts.saveScreenshot(null);
    expect(localStorage.getItem(BUG_REPORT_DRAFT_KEY)).toBeNull();
    expect(localStorage.getItem(BUG_REPORT_DRAFT_SCREENSHOT_KEY)).toBeNull();
  });

  it('clears the whole draft', () => {
    drafts.saveText({ title: 'x', details: 'y' });
    drafts.saveScreenshot(shot);
    drafts.clear();
    expect(drafts.read()).toEqual({ title: '', details: '', screenshot: null });
  });

  it('reads anything unreadable as absent, field by field', () => {
    localStorage.setItem(BUG_REPORT_DRAFT_KEY, JSON.stringify({ title: 3, details: 'kept' }));
    localStorage.setItem(
      BUG_REPORT_DRAFT_SCREENSHOT_KEY,
      '{"contentType":"text/html","data":"AAAA"}',
    );
    expect(drafts.read()).toEqual({ title: '', details: 'kept', screenshot: null });
    localStorage.setItem(BUG_REPORT_DRAFT_KEY, 'not json');
    expect(drafts.read().title).toBe('');
  });

  it('cuts the words to the form limits', () => {
    localStorage.setItem(
      BUG_REPORT_DRAFT_KEY,
      JSON.stringify({ title: 'a'.repeat(500), details: '' }),
    );
    expect(drafts.read().title).toHaveLength(200);
  });

  it('says so, and logs, when the browser refuses the screenshot', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('full', 'QuotaExceededError');
    });
    expect(drafts.saveScreenshot(shot)).toBe(false);
    expect(warn).toHaveBeenCalledWith('[bug-reports] draft.screenshot-unsaved', expect.anything());
  });

  it('is an account’s own: nobody else in this browser reads it, and it is there on their return', () => {
    const adas = bugReportDrafts('acct_ada');
    adas.saveText({ title: 'Will lost', details: '' });
    adas.saveScreenshot(shot);

    expect(drafts.read()).toEqual({ title: '', details: '', screenshot: null });
    expect(bugReportDrafts('acct_bas').read().title).toBe('');
    expect(adas.read()).toEqual({ title: 'Will lost', details: '', screenshot: shot });
  });

  it('goes with a guest who signs in, once', () => {
    drafts.saveText({ title: 'Save fails', details: '' });
    drafts.saveScreenshot(shot);

    expect(bugReportDrafts('acct_ada').read()).toMatchObject({
      title: 'Save fails',
      screenshot: shot,
    });
    expect(bugReportDrafts('acct_bas').read().title).toBe('');
  });

  it('leaves a guest’s where it is when the account has one of its own', () => {
    const adas = bugReportDrafts('acct_ada');
    adas.saveText({ title: 'Hers', details: '' });
    drafts.saveText({ title: 'The guest’s', details: '' });

    expect(adas.read().title).toBe('Hers');
    expect(drafts.read().title).toBe('The guest’s');
  });
});
