// @vitest-environment jsdom
// editing-surface.md "The title row" (Last edit): read once as the details open, a link to version history; nothing
// until read, nothing when it cannot be.
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { TextDocumentLastEditDto } from '@livedoc/api-schema';
import { OfficeLastEdit } from './OfficeLastEdit';

afterEach(cleanup);

const now = () => 1_000_000;

describe('OfficeLastEdit', () => {
  it('reads the last edit once and opens version history from it', async () => {
    const read = vi.fn<() => Promise<TextDocumentLastEditDto | null>>().mockResolvedValue({
      at: 1_000_000 - 120_000,
      editor: { key: 'k', name: 'Ada', color: null },
    });
    const onOpen = vi.fn();
    const { rerender } = render(<OfficeLastEdit read={read} onOpen={onOpen} now={now} />);
    fireEvent.click(
      await screen.findByRole('button', { name: 'Last edit was 2 minutes ago by Ada' }),
    );
    rerender(<OfficeLastEdit read={() => read()} onOpen={onOpen} now={now} />);
    expect(onOpen).toHaveBeenCalled();
    expect(read).toHaveBeenCalledTimes(1);
  });

  it('says nothing before any edit, when it cannot be read, or once gone', async () => {
    const read = vi.fn<() => Promise<TextDocumentLastEditDto | null>>().mockResolvedValueOnce(null);
    const { container, unmount } = render(<OfficeLastEdit read={read} onOpen={() => {}} />);
    await waitFor(() => expect(read).toHaveBeenCalledTimes(1));
    expect(container.textContent).toBe('');
    unmount();
    read.mockRejectedValueOnce(new Error('403'));
    render(<OfficeLastEdit read={read} onOpen={() => {}} />);
    await waitFor(() => expect(read).toHaveBeenCalledTimes(2));
    expect(screen.queryByRole('button')).toBeNull();
    let answer: (v: unknown) => void = () => {};
    read.mockReturnValueOnce(new Promise((r) => (answer = r as (v: unknown) => void)));
    const late = render(<OfficeLastEdit read={read} onOpen={() => {}} />);
    late.unmount();
    answer({ at: 0, editor: { key: null, name: null, color: null } });
  });
});
