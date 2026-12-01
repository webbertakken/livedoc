// @vitest-environment jsdom

// docs/specs/029-sheets/files-and-print.md "Copies, sharing and publishing" (D704): the Publish to the web dialog,
// unpublished and published, its Link and Embed, Opens on, the share password's note and Stop publishing.
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { PublishToWebDialog } from './PublishToWebDialog';

const trackMock = vi.fn<typeof import('@/lib/telemetry').track>();
vi.mock('@/lib/telemetry', () => ({
  track: (...a: Parameters<typeof trackMock>) => trackMock(...a),
}));

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

const SHEETS = [
  { id: 't1', name: 'Sheet1' },
  { id: 't2', name: 'Totals' },
];

function draw(props: Partial<Parameters<typeof PublishToWebDialog>[0]> = {}) {
  const onPublish = vi.fn<() => void>();
  const onStop = vi.fn<() => void>();
  const onClose = vi.fn<() => void>();
  render(
    <PublishToWebDialog
      origin="https://docs.nu"
      sheets={SHEETS}
      code={null}
      passwordSet={false}
      busy={false}
      failure={null}
      onPublish={onPublish}
      onStop={onStop}
      onClose={onClose}
      {...props}
    />,
  );
  const dialog = screen.getByRole('dialog', { name: 'Publish to the web' });
  return { dialog, onPublish, onStop, onClose };
}

const field = (dialog: HTMLElement) => dialog.querySelector<HTMLInputElement>('input[readonly]');

describe('PublishToWebDialog', () => {
  it('says who sees it and publishes on Publish, with nothing to copy yet', () => {
    const { dialog, onPublish } = draw();
    expect(dialog.textContent).toContain(
      'Anyone with the link can see this spreadsheet, without signing in.',
    );
    expect(dialog.textContent).toContain('Every sheet is visible.');
    expect(field(dialog)).toBeNull();
    expect(screen.queryByRole('button', { name: 'Stop publishing' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Publish' }));
    expect(onPublish).toHaveBeenCalledOnce();
  });

  it('hands out the share view on Link and the iframe on Embed once published', () => {
    const { dialog } = draw({ code: 'abc' });
    expect(field(dialog)!.value).toBe('https://docs.nu/document/shared?s=abc');
    fireEvent.click(screen.getByRole('tab', { name: 'Embed' }));
    expect(field(dialog)!.value).toContain('src="https://docs.nu/embed?s=abc"');
    expect(screen.queryByRole('button', { name: 'Publish' })).toBeNull();
  });

  it('opens on the sheet chosen, still saying every sheet is visible', () => {
    const { dialog } = draw({ code: 'abc' });
    fireEvent.change(screen.getByRole('combobox', { name: 'Opens on' }), {
      target: { value: 't2' },
    });
    expect(field(dialog)!.value).toBe('https://docs.nu/document/shared?s=abc#t=t2');
    expect(dialog.textContent).toContain('Opens on Totals. Every sheet is visible.');
  });

  it('counts a copy of the link and of the embed', async () => {
    Object.assign(navigator, { clipboard: { writeText: vi.fn(async () => undefined) } });
    draw({ code: 'abc' });
    fireEvent.click(screen.getByRole('button', { name: 'Copy' }));
    await vi.waitFor(() => expect(trackMock).toHaveBeenCalledWith('UI', 'Copied', 'ShareLink'));
    fireEvent.click(screen.getByRole('tab', { name: 'Embed' }));
    fireEvent.click(screen.getByRole('button', { name: 'Copy' }));
    await vi.waitFor(() => expect(trackMock).toHaveBeenCalledWith('UI', 'Copied', 'EmbedCode'));
  });

  it('stops publishing, saying it turns off every view link', () => {
    const { dialog, onStop } = draw({ code: 'abc' });
    expect(dialog.textContent).toContain(
      'Stop publishing turns off every view link to this spreadsheet, in Share too.',
    );
    fireEvent.click(screen.getByRole('button', { name: 'Stop publishing' }));
    expect(onStop).toHaveBeenCalledOnce();
  });

  it('says a share password is asked for, and a refusal', () => {
    const { dialog } = draw({ passwordSet: true, failure: 'Publishing didn’t work. Try again.' });
    expect(dialog.textContent).toContain('People are asked for the share password.');
    expect(screen.getByRole('alert').textContent).toBe('Publishing didn’t work. Try again.');
  });

  it('cannot be pressed twice while it works', () => {
    draw({ busy: true });
    expect(screen.getByRole('button', { name: 'Publishing…' })).toHaveProperty('disabled', true);
  });
});
