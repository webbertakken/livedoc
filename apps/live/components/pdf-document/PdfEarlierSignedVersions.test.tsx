// @vitest-environment jsdom
// docs/specs/035-pdf-documents/signing.md "Changes after a signature": "Signed an earlier version" lists each signed
// version a rewrite left behind, read once as the panel opens, each with View signed version; nothing where none are,
// or where they cannot be read.
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { PdfEarlierSignedVersions } from './PdfEarlierSignedVersions';

const logged = vi.hoisted(() => ({ debugLog: vi.fn() }));
vi.mock('@/lib/debug-log', () => logged);

afterEach(cleanup);

describe('PdfEarlierSignedVersions', () => {
  it('lists each row, read once, and opens its version', async () => {
    const read = vi.fn(async () => [
      { id: 'v2', title: 'Signed by Ada, 21 December 2026' },
      { id: 'v1', title: 'Signed by Ben, 20 December 2026' },
    ]);
    const onView = vi.fn();
    const { rerender } = render(<PdfEarlierSignedVersions read={read} onView={onView} />);
    const region = await screen.findByRole('region', { name: 'Signed an earlier version' });
    const buttons = screen.getAllByRole('button', { name: 'View signed version' });
    expect(buttons).toHaveLength(2);
    expect(buttons[1]!.getAttribute('aria-describedby')).toBeTruthy();
    expect(region.textContent).toContain('Signed by Ben, 20 December 2026');
    fireEvent.click(buttons[1]!);
    expect(onView).toHaveBeenCalledWith('v1');
    rerender(<PdfEarlierSignedVersions read={async () => []} onView={onView} />);
    expect(read).toHaveBeenCalledTimes(1);
    expect(logged.debugLog).toHaveBeenCalledWith(
      expect.stringMatching(/^\[pdf\] earlier-signed-read rows=2 ms=\d+$/),
    );
  });

  it('shows nothing where there are none, or where they cannot be read, or once gone', async () => {
    const none = render(<PdfEarlierSignedVersions read={async () => []} onView={() => {}} />);
    await waitFor(() => expect(logged.debugLog).toHaveBeenCalled());
    expect(none.container.textContent).toBe('');
    none.unmount();
    const failing = render(
      <PdfEarlierSignedVersions read={() => Promise.reject(new Error('503'))} onView={() => {}} />,
    );
    await waitFor(() =>
      expect(logged.debugLog).toHaveBeenCalledWith('[pdf] earlier-signed-failed error=Error: 503'),
    );
    expect(failing.container.textContent).toBe('');
    failing.unmount();
    let answer: (rows: { id: string; title: string }[]) => void = () => {};
    const late = render(
      <PdfEarlierSignedVersions read={() => new Promise((r) => (answer = r))} onView={() => {}} />,
    );
    late.unmount();
    answer([{ id: 'v', title: 'x' }]);
  });
});
