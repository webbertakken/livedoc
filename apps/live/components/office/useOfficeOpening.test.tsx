// @vitest-environment jsdom
// docs/specs/034-text-documents/files-and-print.md "Opening": File > Open shows the Open a file dialog for a kind that
// names the person's documents, the chooser at once for any other; a file taken closes the dialog and opens.
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { DocumentSummary } from '@livedoc/api-schema';
import { apiListDocuments } from '@/lib/api/documents';
import { track } from '@/lib/telemetry';
import { useOfficeOpening, type OfficeFileOpening } from './useOfficeOpening';

vi.mock('@/lib/api/documents', async (original) => ({
  ...(await original<typeof import('@/lib/api/documents')>()),
  apiListDocuments: vi.fn(),
}));
vi.mock('@/lib/telemetry', () => ({ track: vi.fn() }));

// File > Open, pressed as the menu item would run it.
function Host({
  opening,
  kind = 'TextDocument',
}: {
  opening?: OfficeFileOpening;
  kind?: 'TextDocument' | null;
}) {
  const { actions, element } = useOfficeOpening(opening, kind ?? undefined);
  const open = actions.open;
  return (
    <>
      {open ? (
        <button type="button" onClick={() => open.run()}>
          File open
        </button>
      ) : null}
      {element}
    </>
  );
}
const run = () => fireEvent.click(screen.getByRole('button', { name: 'File open' }));

const DIALOG = { ownerId: 'me', currentId: 'here', formats: 'Word files' };

afterEach(() => {
  cleanup();
  vi.mocked(track).mockReset();
});

describe('useOfficeOpening', () => {
  it('binds nothing for a kind that opens no file', () => {
    const { container } = render(<Host />);

    expect(container.innerHTML).toBe('');
  });

  it('opens the chooser at once without a dialog, a picked file going to the kind', () => {
    const onFile = vi.fn();
    render(<Host opening={{ accept: '.odt', onFile }} />);
    const input = screen.getByLabelText<HTMLInputElement>('Open a file');
    const click = vi.spyOn(input, 'click');

    run();
    const file = new File(['x'], 'a.odt');
    fireEvent.change(input, { target: { files: [file] } });

    expect(click).toHaveBeenCalledOnce();
    expect(onFile).toHaveBeenCalledWith(file);
    fireEvent.change(input, { target: { files: [] } });
    expect(onFile).toHaveBeenCalledOnce();
    expect(track).not.toHaveBeenCalled();
  });

  it('shows the dialog, and a file taken closes it and opens', async () => {
    vi.mocked(apiListDocuments).mockResolvedValue([] as DocumentSummary[]);
    const onFile = vi.fn();
    render(<Host opening={{ accept: '.odt', onFile, dialog: DIALOG }} />);

    run();
    expect(await screen.findByRole('dialog', { name: 'Open a file' })).toBeTruthy();
    expect(track).toHaveBeenCalledWith('UI', 'Opened', 'TextDocumentOpen');
    fireEvent.click(screen.getByRole('tab', { name: 'Upload' }));
    const file = new File(['x'], 'a.odt');
    fireEvent.change(screen.getByLabelText('Choose a file to open'), {
      target: { files: [file] },
    });

    expect(onFile).toHaveBeenCalledWith(file);
    expect(track).toHaveBeenCalledWith('UI', 'Used', 'TextDocumentOpenUpload');
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('counts nothing for a kind that asks for no telemetry', async () => {
    vi.mocked(apiListDocuments).mockResolvedValue([
      { id: 'b', name: 'Budget', savedAt: 1 } as DocumentSummary,
    ]);
    render(<Host kind={null} opening={{ accept: '.odt', onFile: vi.fn(), dialog: DIALOG }} />);
    run();
    const link = await screen.findByRole('link', { name: /Budget/ });
    link.addEventListener('click', (e) => e.preventDefault());
    fireEvent.click(link);
    fireEvent.click(screen.getByRole('tab', { name: 'Upload' }));
    fireEvent.change(screen.getByLabelText('Choose a file to open'), {
      target: { files: [new File(['x'], 'a.odt')] },
    });

    expect(track).not.toHaveBeenCalled();
  });

  it('counts a document opened from the list, and closes on the ×', async () => {
    vi.mocked(apiListDocuments).mockResolvedValue([
      { id: 'b', name: 'Budget', savedAt: 1 } as DocumentSummary,
    ]);
    render(<Host opening={{ accept: '.odt', onFile: vi.fn(), dialog: DIALOG }} />);
    run();
    const link = await screen.findByRole('link', { name: /Budget/ });
    link.addEventListener('click', (e) => e.preventDefault());

    fireEvent.click(link);
    expect(track).toHaveBeenCalledWith('UI', 'Used', 'TextDocumentOpenLiveDoc');
    fireEvent.click(screen.getByRole('button', { name: 'Close' }));

    expect(screen.queryByRole('dialog')).toBeNull();
  });
});
