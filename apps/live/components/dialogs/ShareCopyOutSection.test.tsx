// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// Copy out's switch (docs/specs/013-workspace/copy-out.md "The Share dialog"): read with the share list, on by
// default, saved as it is flipped with telemetry first, and put back with a toast when the save fails.

const api = vi.hoisted(() => ({ apiListShareLinks: vi.fn(), apiSetViewersCopyOut: vi.fn() }));
const track = vi.hoisted(() => vi.fn());
const toastError = vi.hoisted(() => vi.fn());
vi.mock('@/lib/api-client', () => api);
vi.mock('@/lib/telemetry', () => ({ track }));
vi.mock('@/hooks/ui/useToast', () => ({ useToast: () => ({ error: toastError }) }));

const { ShareCopyOutSection, COPY_OUT_COPY } = await import('./ShareCopyOutSection');

const toggle = () =>
  screen.getByRole<HTMLInputElement>('switch', { name: new RegExp(COPY_OUT_COPY.label) });

beforeEach(() => {
  vi.clearAllMocks();
  api.apiListShareLinks.mockResolvedValue({ links: [], passwordSet: false, viewersCopyOut: true });
});
afterEach(() => cleanup());

describe('ShareCopyOutSection', () => {
  it('reads the setting and waits on it, then shows it', async () => {
    api.apiListShareLinks.mockResolvedValue({
      links: [],
      passwordSet: false,
      viewersCopyOut: false,
    });
    render(<ShareCopyOutSection ownerId="o1" documentId="d1" busy={false} />);
    expect(toggle().getAttribute('aria-disabled') === 'true' || toggle().disabled).toBe(true);
    await waitFor(() => expect(toggle().getAttribute('aria-checked')).toBe('false'));
    expect(api.apiListShareLinks).toHaveBeenCalledWith('o1', 'd1');
  });

  it('turns it off with telemetry first, and keeps what the api stored', async () => {
    api.apiSetViewersCopyOut.mockResolvedValue(false);
    render(<ShareCopyOutSection ownerId="o1" documentId="d1" busy={false} />);
    await waitFor(() => expect(toggle().getAttribute('aria-checked')).toBe('true'));
    fireEvent.click(toggle());
    expect(track).toHaveBeenCalledWith('Document', 'Shared', 'CopyOutOff');
    expect(api.apiSetViewersCopyOut).toHaveBeenCalledWith('o1', 'd1', false);
    await waitFor(() => expect(toggle().getAttribute('aria-checked')).toBe('false'));
  });

  it('puts the switch back and says so when the save fails', async () => {
    api.apiSetViewersCopyOut.mockRejectedValue(new Error('offline'));
    render(<ShareCopyOutSection ownerId="o1" documentId="d1" busy={false} />);
    await waitFor(() => expect(toggle().getAttribute('aria-checked')).toBe('true'));
    fireEvent.click(toggle());
    await waitFor(() => expect(toastError).toHaveBeenCalledWith(COPY_OUT_COPY.failed));
    expect(toggle().getAttribute('aria-checked')).toBe('true');
  });

  it('shows the default when the read fails', async () => {
    api.apiListShareLinks.mockRejectedValue(new Error('offline'));
    render(<ShareCopyOutSection ownerId="o1" documentId="d1" busy={false} />);
    await waitFor(() => expect(toggle().getAttribute('aria-checked')).toBe('true'));
    expect(toggle().disabled).toBe(false);
  });
});
