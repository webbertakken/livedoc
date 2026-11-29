// @vitest-environment jsdom
// docs/specs/016-platform/abuse-reports.md "The form": the fields in order, what each still needs once Send report is
// pressed, child sexual abuse material making the name and email optional, the receipt on screen with focus on it,
// and a failure keeping every field.
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { AbuseReportPlace } from '@/lib/abuse-report/form';
import { sendAbuseReport, type AbuseReportSendResult } from '@/lib/abuse-report/send';
import { AbuseReportDialog } from './AbuseReportDialog';

const tracked: unknown[][] = [];
vi.mock('@/lib/telemetry', () => ({ track: (...args: unknown[]) => tracked.push(args) }));
vi.mock('@/lib/abuse-report/send', () => ({ sendAbuseReport: vi.fn() }));
vi.mock('@/lib/api/core', () => ({
  apiFetch: vi.fn(),
  apiHeaders: vi.fn(async () => ({ 'X-Owner-Id': 'g-1' })),
}));

const EXPLANATION = 'This page publishes my home address and phone number.';
const place: AbuseReportPlace = {
  documentId: 'doc_1',
  link: 'https://docs.nu/document/doc_1',
  shareCode: null,
  tab: { id: 'tab-1', name: 'Notes' },
  selection: { from: 4, to: 19 },
};

function open(where: AbuseReportPlace = place) {
  const onClose = vi.fn();
  render(<AbuseReportDialog place={where} onClose={onClose} />);
  const send = () => screen.getByRole('button', { name: /^Send report|^Sending/ });
  const fill = (fields: Partial<Record<'reason' | 'explanation' | 'name' | 'email', string>>) => {
    if (fields.reason !== undefined)
      fireEvent.change(screen.getByLabelText('Reason'), { target: { value: fields.reason } });
    if (fields.explanation !== undefined)
      fireEvent.change(screen.getByLabelText('Why is it illegal?'), {
        target: { value: fields.explanation },
      });
    if (fields.name !== undefined)
      fireEvent.change(screen.getByLabelText('Your name'), { target: { value: fields.name } });
    if (fields.email !== undefined)
      fireEvent.change(screen.getByLabelText('Your email'), { target: { value: fields.email } });
  };
  const confirm = () => fireEvent.click(screen.getByRole('checkbox', { name: /good faith/ }));
  return { onClose, send, fill, confirm };
}

afterEach(() => {
  cleanup();
  tracked.length = 0;
  vi.mocked(sendAbuseReport).mockReset();
});

describe('AbuseReportDialog', () => {
  it('draws the form’s fields in Art. 16(2)’s order', () => {
    open();
    const dialog = screen.getByRole('dialog', { name: 'Report abuse' });
    const labels = [...dialog.querySelectorAll('label, legend')].map((l) => l.textContent);
    expect(labels).toEqual([
      'Where',
      'This document',
      'Only this tab (Tab: Notes)',
      'The selected text',
      'Reason',
      'Why is it illegal?',
      'Your name',
      'Your email',
      expect.stringMatching(/^I believe in good faith/),
    ]);
    expect(screen.getByLabelText<HTMLInputElement>('This document').readOnly).toBe(true);
    expect(screen.getByLabelText<HTMLInputElement>('This document').value).toBe(place.link);
    expect(screen.getByRole<HTMLInputElement>('checkbox', { name: /Only this tab/ }).checked).toBe(
      true,
    );
    expect(
      screen.getByRole<HTMLInputElement>('checkbox', { name: 'The selected text' }).checked,
    ).toBe(true);
    expect(screen.getAllByRole('option').map((o) => o.textContent)).toHaveLength(10);
  });

  it('leaves out the tab and selection choices where there are none', () => {
    open({ ...place, tab: null, selection: null });
    expect(screen.queryByRole('checkbox', { name: /Only this tab/ })).toBeNull();
    expect(screen.queryByRole('checkbox', { name: 'The selected text' })).toBeNull();
  });

  it('says what each field needs once Send report is pressed, sending nothing', async () => {
    const { send } = open();
    expect(screen.queryByText('Choose a reason.')).toBeNull();
    await act(async () => fireEvent.click(send()));
    for (const need of [
      'Choose a reason.',
      'Write at least 20 characters.',
      'Enter your name.',
      'Enter your email address.',
      'Confirm the statement to send the report.',
    ])
      expect(screen.getByText(need)).toBeTruthy();
    expect(screen.getByLabelText('Reason').getAttribute('aria-invalid')).toBe('true');
    expect(sendAbuseReport).not.toHaveBeenCalled();
  });

  it('counts the explanation', () => {
    const { fill } = open();
    fill({ explanation: 'abc ' });
    expect(screen.getByText('3 / 5,000')).toBeTruthy();
  });

  it('sends the report, then shows the receipt with focus on it and counts it', async () => {
    vi.mocked(sendAbuseReport).mockResolvedValue({
      kind: 'filed',
      reference: 'AR-7',
      emailed: true,
    });
    const { send, fill, confirm, onClose } = open();
    fill({ reason: 'privacy', explanation: EXPLANATION, name: 'Ada', email: 'ada@example.com' });
    fireEvent.click(screen.getByRole('checkbox', { name: 'The selected text' }));
    confirm();
    await act(async () => fireEvent.click(send()));
    expect(vi.mocked(sendAbuseReport).mock.calls[0]![0]).toEqual({
      documentId: 'doc_1',
      tabId: 'tab-1',
      reason: 'privacy',
      explanation: EXPLANATION,
      name: 'Ada',
      email: 'ada@example.com',
      goodFaith: true,
    });
    const receipt = screen.getByRole('status');
    expect(receipt.textContent).toContain('Report received');
    expect(receipt.textContent).toContain('Reference: AR-7.');
    expect(receipt.textContent).toContain('We have sent a confirmation to ada@example.com.');
    expect(document.activeElement).toBe(receipt);
    expect(tracked).toEqual([['Feedback', 'Completed', 'Abuse']]);
    fireEvent.click(screen.getByRole('button', { name: 'Done' }));
    expect(onClose).toHaveBeenCalled();
  });

  it('says a stored report is saved, and names no email that was not sent', async () => {
    vi.mocked(sendAbuseReport).mockResolvedValue({ kind: 'stored', emailed: false });
    const { send, fill, confirm } = open();
    fill({ reason: 'scam', explanation: EXPLANATION, name: 'Ada', email: 'ada@example.com' });
    confirm();
    await act(async () => fireEvent.click(send()));
    expect(screen.getByRole('status').textContent).toContain(
      'Your report is saved and will be reviewed.',
    );
    expect(screen.queryByText(/We have sent a confirmation/)).toBeNull();
  });

  it('lets a child sexual abuse material report go without a name or email, and says so', async () => {
    vi.mocked(sendAbuseReport).mockResolvedValue({
      kind: 'filed',
      reference: 'AR-1',
      emailed: false,
    });
    const { send, fill, confirm } = open();
    expect(screen.queryByText('You may report this anonymously.')).toBeNull();
    fill({ reason: 'child-abuse', explanation: EXPLANATION });
    expect(screen.getByText('You may report this anonymously.')).toBeTruthy();
    confirm();
    await act(async () => fireEvent.click(send()));
    const sent = vi.mocked(sendAbuseReport).mock.calls[0]![0];
    expect(sent).not.toHaveProperty('name');
    expect(sent).not.toHaveProperty('email');
    expect(screen.getByRole('status').textContent).toContain('Reference: AR-1.');
  });

  const failures: [Extract<AbuseReportSendResult, { kind: 'failed' }>['reason'], string][] = [
    ['rate_limited', 'You have sent several reports just now. Try again later.'],
    ['failed', 'Sending failed. Please try again.'],
  ];
  it.each(failures)('keeps every field when sending fails (%s)', async (reason, line) => {
    vi.mocked(sendAbuseReport).mockResolvedValue({ kind: 'failed', reason });
    const { send, fill, confirm } = open();
    fill({ reason: 'privacy', explanation: EXPLANATION, name: 'Ada', email: 'ada@example.com' });
    confirm();
    await act(async () => fireEvent.click(send()));
    expect(screen.getByRole('alert').textContent).toBe(line);
    expect(screen.getByLabelText<HTMLTextAreaElement>('Why is it illegal?').value).toBe(
      EXPLANATION,
    );
    expect(screen.getByLabelText<HTMLInputElement>('Your email').value).toBe('ada@example.com');
    expect(tracked).toEqual([]);
  });
});

describe('AbuseReportDialog’s explanation', () => {
  it('is described by its hint, its count and, once pressed, what it needs', async () => {
    const { send } = open();
    const field = screen.getByLabelText('Why is it illegal?');
    const described = () =>
      field
        .getAttribute('aria-describedby')!
        .split(' ')
        .map((id) => document.getElementById(id)?.textContent);
    expect(described()).toEqual([
      'Explain why you believe this content is illegal, and under which law if you know.',
      '0 / 5,000',
    ]);
    await act(async () => fireEvent.click(send()));
    expect(described()).toContain('Write at least 20 characters.');
  });
});
