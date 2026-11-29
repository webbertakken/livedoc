// @vitest-environment jsdom
// docs/specs/034-text-documents/objects.md "Inserting" (By URL): an address pasted, Insert (or Enter) asks the api, and
// the file it answers is handed over; a refusal stays in the dialog, one line under the field, cleared by a new
// address; Insert waits for an address and for the answer.
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { apiImageByUrl, type ImageByUrl } from '@/lib/api/images';
import { IMAGE_BY_URL_LINES, TextDocumentImageByUrlDialog } from './TextDocumentImageByUrlDialog';

vi.mock('@/lib/api/images', async (original) => ({
  ...(await original<typeof import('@/lib/api/images')>()),
  apiImageByUrl: vi.fn(),
}));

function open() {
  const onFetched = vi.fn();
  const onClose = vi.fn();
  render(<TextDocumentImageByUrlDialog ownerId="me" onFetched={onFetched} onClose={onClose} />);
  const field = screen.getByLabelText('Image URL');
  const insert = () => screen.getByRole('button', { name: /^Insert/ });
  return { onFetched, onClose, field, insert };
}

afterEach(() => {
  cleanup();
  vi.mocked(apiImageByUrl).mockReset();
});

describe('TextDocumentImageByUrlDialog', () => {
  it('waits for an address, then asks for it and hands the picture over', async () => {
    const file = new File([new Uint8Array([1])], 'cat.png', { type: 'image/png' });
    vi.mocked(apiImageByUrl).mockResolvedValue({ ok: true, file });
    const { onFetched, field, insert } = open();
    expect((insert() as HTMLButtonElement).disabled).toBe(true);
    fireEvent.change(field, { target: { value: '  https://pics.example/cat.png ' } });
    expect((insert() as HTMLButtonElement).disabled).toBe(false);
    await act(async () => fireEvent.click(insert()));
    expect(apiImageByUrl).toHaveBeenCalledWith('me', 'https://pics.example/cat.png');
    expect(onFetched).toHaveBeenCalledWith(file);
  });

  it('asks on Enter in the field, once while the answer is awaited', async () => {
    let answer: (got: ImageByUrl) => void = () => {};
    vi.mocked(apiImageByUrl).mockReturnValue(new Promise((resolve) => (answer = resolve)));
    const { field, insert } = open();
    fireEvent.change(field, { target: { value: 'https://pics.example/a.png' } });
    fireEvent.submit(field.closest('form')!);
    expect((insert() as HTMLButtonElement).disabled).toBe(true);
    expect(insert().textContent).toContain('Inserting…');
    expect(screen.getByText('Getting the picture…')).toBeTruthy();
    fireEvent.submit(field.closest('form')!);
    expect(apiImageByUrl).toHaveBeenCalledTimes(1);
    await act(async () => answer({ ok: false, reason: 'timeout' }));
  });

  it.each(Object.entries(IMAGE_BY_URL_LINES))(
    'says %s under the field and stays open',
    async (reason, line) => {
      vi.mocked(apiImageByUrl).mockResolvedValue({ ok: false, reason } as ImageByUrl);
      const { onFetched, onClose, field, insert } = open();
      fireEvent.change(field, { target: { value: 'http://pics.example/a.png' } });
      await act(async () => fireEvent.click(insert()));
      expect(screen.getByRole('alert').textContent).toBe(line);
      expect(field.getAttribute('aria-invalid')).toBe('true');
      expect(onFetched).not.toHaveBeenCalled();
      expect(onClose).not.toHaveBeenCalled();
    },
  );

  it('clears a refusal when the address changes', async () => {
    vi.mocked(apiImageByUrl).mockResolvedValue({ ok: false, reason: 'url_refused' });
    const { field, insert } = open();
    fireEvent.change(field, { target: { value: 'http://pics.example/a.png' } });
    await act(async () => fireEvent.click(insert()));
    fireEvent.change(field, { target: { value: 'https://pics.example/a.png' } });
    expect(screen.queryByRole('alert')).toBeNull();
    expect(field.getAttribute('aria-invalid')).toBeNull();
  });

  it('closes on Cancel', () => {
    const { onClose } = open();
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(onClose).toHaveBeenCalled();
  });
});
