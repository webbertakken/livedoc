// @vitest-environment jsdom

import { describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, renderHook, screen, waitFor } from '@testing-library/react';
import { RM_REJECTION_COPY } from '@livedoc/remarkable';
import { rmdoc } from '@livedoc/remarkable/testing';
import { useRemarkableImportLauncher } from '@/hooks/persistence/useRemarkableImportLauncher';
import { REMARKABLE_IMPORT_TITLE, RemarkableImportDialog } from './RemarkableImportDialog';
import { REMARKABLE_FILE_ACCEPT, RemarkableImportPanel } from './RemarkableImportPanel';
import '@/lib/remarkable/notebook-files';

vi.mock('@/lib/telemetry', () => ({ track: vi.fn() }));
vi.spyOn(console, 'info').mockImplementation(() => {});

// docs/specs/020-import-export/remarkable-import.md "Where it lives": one `.rmdoc` or several, several listed first,
// then the shared report.
const notebook = (name: string, id: string) =>
  new File(
    [rmdoc({ id, metadata: { visibleName: name, type: 'DocumentType' }, pages: [{ id: 'p' }] })],
    `${name}.rmdoc`,
  );
const done = vi.fn(async () => ({
  status: 'done' as const,
  documents: [{ id: 'd1', name: 'Ideas' }],
}));

describe('RemarkableImportPanel', () => {
  it('takes one notebook, imports it, and ends on the report with its document', async () => {
    const onClose = vi.fn();
    render(<RemarkableImportPanel importNotebooks={done} onClose={onClose} />);
    const input = screen.getByTestId<HTMLInputElement>('remarkable-file-input');
    expect(input.multiple).toBe(true);
    expect(input.accept).toBe(REMARKABLE_FILE_ACCEPT);
    fireEvent.change(input, { target: { files: [notebook('Ideas', 'a')] } });
    expect(await screen.findByRole('link', { name: 'Ideas' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Done' }));
    expect(onClose).toHaveBeenCalled();
  });

  it('lists several notebooks first, then imports the ticked ones', async () => {
    const importNotebooks = vi.fn(async () => ({ status: 'done' as const, documents: [] }));
    render(<RemarkableImportPanel importNotebooks={importNotebooks} onClose={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: 'Choose files' }));
    fireEvent.change(screen.getByTestId('remarkable-file-input'), {
      target: {
        files: [notebook('Ideas', 'a'), notebook('Plans', 'b'), new File(['x'], 'x.txt')],
      },
    });
    const list = await screen.findByRole('group', { name: 'Notebooks to import' });
    expect(list.textContent).toContain('Ideas');
    expect(list.textContent).toContain('Plans');
    expect(screen.getByRole('alert').textContent).toBe(
      '1 file will be left out; the report says why.',
    );
    fireEvent.click(screen.getByRole('button', { name: 'Import 2 notebooks' }));
    await waitFor(() => expect(importNotebooks).toHaveBeenCalledTimes(1));
    expect(await screen.findByTestId('import-image-report')).toBeTruthy();
  });

  it('shows how far the import has got while it runs', async () => {
    let finish: () => void = () => {};
    const importNotebooks = vi.fn(
      (
        _n: unknown,
        onProgress?: (p: { done: number; total: number; board?: number; boards?: number }) => void,
      ) =>
        new Promise<{ status: 'done' }>((resolve) => {
          onProgress?.({ done: 0, total: 0, board: 2, boards: 2 });
          finish = () => resolve({ status: 'done' });
        }),
    );
    render(<RemarkableImportPanel importNotebooks={importNotebooks} onClose={vi.fn()} />);
    fireEvent.change(screen.getByTestId('remarkable-file-input'), {
      target: { files: [notebook('Ideas', 'a'), notebook('Plans', 'b')] },
    });
    fireEvent.click(await screen.findByRole('button', { name: 'Import 2 notebooks' }));
    expect((await screen.findByRole('status')).textContent).toBe('Importing notebook 2 of 2…');
    await act(async () => finish());
  });

  it("says the file's rejection when nothing dropped is a notebook, and stays on the pick", async () => {
    const importNotebooks = vi.fn();
    render(<RemarkableImportPanel importNotebooks={importNotebooks} onClose={vi.fn()} />);
    fireEvent.drop(
      screen.getByRole('button', { name: 'Drop .rmdoc files here, or choose files' }),
      {
        dataTransfer: { files: [new File(['hello'], 'notes.txt', { type: 'text/plain' })] },
      },
    );
    expect((await screen.findByRole('alert')).textContent).toBe(RM_REJECTION_COPY['zip-damaged']);
    expect(importNotebooks).not.toHaveBeenCalled();
  });
});

describe('RemarkableImportDialog', () => {
  it('is a labelled dialog holding the panel, closing on its close button', () => {
    const onClose = vi.fn();
    render(<RemarkableImportDialog importNotebooks={vi.fn()} onClose={onClose} />);
    expect(screen.getByRole('dialog', { name: REMARKABLE_IMPORT_TITLE })).toBeTruthy();
    expect(
      screen.getByText('Each notebook becomes its own document, a tab per page.'),
    ).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /close/i }));
    expect(onClose).toHaveBeenCalled();
  });
});

describe('useRemarkableImportLauncher', () => {
  it('opens only when the host can commit', () => {
    const none = renderHook(() => useRemarkableImportLauncher(undefined));
    expect(none.result.current.openRemarkableImport).toBeUndefined();
    const some = renderHook(() => useRemarkableImportLauncher(vi.fn()));
    expect(some.result.current.dialog).toBeNull();
    act(() => some.result.current.openRemarkableImport!());
    expect(some.result.current.dialog).not.toBeNull();
  });
});
