// @vitest-environment jsdom

// docs/specs/029-sheets/files-and-print.md "Copies, sharing and publishing" (D704): Publish to Web bound only for
// whoever may share; Publish makes a view link, Stop publishing turns off every one; a refusal said in the dialog.
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { useState } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ShareLink } from '@livedoc/api-schema';
import type { SpreadsheetPublishSource } from '@/lib/spreadsheet/publish-to-web';
import { PUBLISH_FAILED, PUBLISH_TO_WEB_ITEM, usePublishToWeb } from './usePublishToWeb';

const trackMock = vi.fn<typeof import('@/lib/telemetry').track>();
vi.mock('@/lib/telemetry', () => ({
  track: (...a: Parameters<typeof trackMock>) => trackMock(...a),
}));

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

const link = (code: string, createdAt: number): ShareLink => ({
  code,
  documentId: 'd',
  role: 'view',
  createdAt,
  expiry: 'never',
  expiresAt: null,
  tabId: null,
});

function Host({
  initial,
  made,
  shares = true,
}: {
  initial: ShareLink[];
  made: ShareLink | undefined;
  shares?: boolean;
}) {
  const [links, setLinks] = useState(initial);
  const source: SpreadsheetPublishSource = {
    links,
    passwordSet: false,
    create: async () => {
      if (made) setLinks((l) => [...l, made]);
      return made;
    },
    revoke: async (code) => setLinks((l) => l.filter((x) => x.code !== code)),
  };
  const publishing = usePublishToWeb(shares ? source : null, [{ id: 't1', name: 'Sheet1' }]);
  const run = publishing.actions[PUBLISH_TO_WEB_ITEM]?.run;
  return (
    <>
      {run ? (
        <button type="button" onClick={run}>
          Open
        </button>
      ) : null}
      <output data-links="">{links.map((l) => l.code).join(',')}</output>
      {publishing.dialog}
    </>
  );
}

const flush = () => act(() => new Promise((r) => setTimeout(r, 0)));
const links = () => document.querySelector('[data-links]')!.textContent;

describe('usePublishToWeb', () => {
  it('is not bound for anyone who may not share', () => {
    render(<Host initial={[]} made={undefined} shares={false} />);
    expect(screen.queryByRole('button', { name: 'Open' })).toBeNull();
  });

  it('publishes with a view link and shows its address', async () => {
    render(<Host initial={[]} made={link('new1', 5)} />);
    fireEvent.click(screen.getByRole('button', { name: 'Open' }));
    fireEvent.click(screen.getByRole('button', { name: 'Publish' }));
    await flush();
    expect(links()).toBe('new1');
    expect(screen.getByRole('textbox', { name: 'Link' })).toHaveProperty(
      'value',
      `${window.location.origin}/document/shared?s=new1`,
    );
    expect(trackMock).toHaveBeenCalledWith('Document', 'Shared', 'Publish');
  });

  it('says a refusal and stays unpublished', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    render(<Host initial={[]} made={undefined} />);
    fireEvent.click(screen.getByRole('button', { name: 'Open' }));
    fireEvent.click(screen.getByRole('button', { name: 'Publish' }));
    await flush();
    expect(screen.getByRole('alert').textContent).toBe(PUBLISH_FAILED);
    expect(warn).toHaveBeenCalledWith('[spreadsheet] publish failed');
    warn.mockRestore();
  });

  it('shows the oldest view link, and Stop publishing turns off every one', async () => {
    render(<Host initial={[link('late', 9), link('first', 1)]} made={undefined} />);
    fireEvent.click(screen.getByRole('button', { name: 'Open' }));
    expect(screen.getByRole('textbox', { name: 'Link' })).toHaveProperty(
      'value',
      `${window.location.origin}/document/shared?s=first`,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Stop publishing' }));
    await flush();
    expect(links()).toBe('');
    expect(screen.getByRole('button', { name: 'Publish' })).toBeTruthy();
    expect(trackMock).toHaveBeenCalledWith('Document', 'Removed', 'Publish');
  });
});
