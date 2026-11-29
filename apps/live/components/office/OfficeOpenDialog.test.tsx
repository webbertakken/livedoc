// @vitest-environment jsdom
// docs/specs/034-text-documents/files-and-print.md "Opening": the Open a file dialog's LiveDoc tab lists the person's
// documents but this one, newest first, searched, each a link; its Upload tab takes a file chosen or dropped and
// refuses another type in words.
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { DocumentSummary } from '@livedoc/api-schema';
import { apiListDocuments } from '@/lib/api/documents';
import { OfficeOpenDialog } from './OfficeOpenDialog';

vi.mock('@/lib/api/documents', async (original) => ({
  ...(await original<typeof import('@/lib/api/documents')>()),
  apiListDocuments: vi.fn(),
}));

const doc = (id: string, name: string, savedAt: number) =>
  ({ id, name, savedAt }) as unknown as DocumentSummary;

const DOCUMENTS = [
  doc('here', 'This one', 5),
  doc('a', 'Alpha draft', Date.UTC(2026, 0, 2, 12)),
  doc('b', 'Budget', Date.UTC(2026, 0, 3, 12)),
];

function draw(listed: Promise<DocumentSummary[]> = Promise.resolve(DOCUMENTS)) {
  vi.mocked(apiListDocuments).mockReturnValueOnce(listed);
  const props = { onFile: vi.fn(), onOpened: vi.fn(), onClose: vi.fn() };
  render(
    <OfficeOpenDialog
      ownerId="me"
      currentId="here"
      accept=".odt,.docx"
      formats="Word and OpenDocument"
      {...props}
    />,
  );
  return props;
}

const upload = () => fireEvent.click(screen.getByRole('tab', { name: 'Upload' }));
const dropOn = (target: HTMLElement, file: File) =>
  fireEvent.drop(target, { dataTransfer: { files: [file], types: ['Files'] } });

afterEach(() => {
  cleanup();
  vi.mocked(apiListDocuments).mockReset();
});

describe('OfficeOpenDialog: LiveDoc', () => {
  it('opens on LiveDoc, listing the other documents newest first as links', async () => {
    draw();

    const list = await screen.findByRole('list', { name: 'Your documents' });

    expect(screen.getByRole('tab', { name: 'LiveDoc' }).getAttribute('aria-selected')).toBe('true');
    const links = within(list).getAllByRole('link');
    expect(links.map((l) => l.getAttribute('href'))).toEqual(['/document/b', '/document/a']);
    expect(links[0]!.textContent).toContain('Budget');
    expect(screen.queryByRole('link', { name: /This one/ })).toBeNull();
  });

  it('narrows the list by name and says when nothing matches', async () => {
    draw();
    await screen.findByRole('list', { name: 'Your documents' });
    const search = screen.getByRole('searchbox', { name: 'Search your documents' });

    fireEvent.change(search, { target: { value: 'alp' } });
    expect(screen.getAllByRole('link').map((l) => l.getAttribute('href'))).toEqual(['/document/a']);

    fireEvent.change(search, { target: { value: 'zzz' } });
    expect(screen.queryByRole('link')).toBeNull();
    expect(screen.getByText('No document is called that')).toBeTruthy();
    fireEvent.keyDown(search, { key: 'ArrowDown' });
    expect(document.activeElement).not.toBeInstanceOf(HTMLAnchorElement);
  });

  it('says so while loading, and when there is no other document', async () => {
    let answer: (documents: DocumentSummary[]) => void = () => {};
    draw(new Promise((resolve) => (answer = resolve)));
    expect(screen.getByText('Loading your documents…')).toBeTruthy();

    await act(async () => answer([doc('here', 'This one', 1)]));

    expect(screen.getByText('You have no other documents yet')).toBeTruthy();
  });

  it('offers Try again after a failed list, and lists on a retry', async () => {
    draw(Promise.reject(new Error('offline')));
    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toContain('Your documents could not be listed');
    vi.mocked(apiListDocuments).mockResolvedValueOnce(DOCUMENTS);

    fireEvent.click(within(alert).getByRole('button', { name: 'Try again' }));

    expect(await screen.findByRole('list', { name: 'Your documents' })).toBeTruthy();
  });

  it('tells the caller a document was opened from the list', async () => {
    const { onOpened } = draw();
    const link = (await screen.findAllByRole('link'))[0]!;
    link.addEventListener('click', (e) => e.preventDefault());

    fireEvent.click(link);

    expect(onOpened).toHaveBeenCalledOnce();
  });

  it('moves through the list with the arrow keys, Down from the search going into it', async () => {
    draw();
    await screen.findByRole('list', { name: 'Your documents' });
    const [first, second] = screen.getAllByRole('link');
    expect(first!.tabIndex).toBe(0);
    expect(second!.tabIndex).toBe(-1);

    fireEvent.keyDown(screen.getByRole('searchbox'), { key: 'ArrowDown' });
    expect(document.activeElement).toBe(first);
    fireEvent.keyDown(first!, { key: 'ArrowDown' });
    expect(document.activeElement).toBe(second);
    fireEvent.keyDown(second!, { key: 'ArrowDown' });
    expect(document.activeElement).toBe(second);
    fireEvent.keyDown(second!, { key: 'Home' });
    expect(document.activeElement).toBe(first);
    fireEvent.keyDown(first!, { key: 'End' });
    expect(document.activeElement).toBe(second);
    fireEvent.keyDown(second!, { key: 'ArrowUp' });
    expect(document.activeElement).toBe(first);
    fireEvent.keyDown(first!, { key: 'a' });
    fireEvent.keyDown(screen.getByRole('searchbox'), { key: 'ArrowUp' });
    expect(document.activeElement).toBe(first);
  });
});

describe('OfficeOpenDialog: Upload', () => {
  it('names the formats and takes a file chosen with Browse', () => {
    const { onFile } = draw();
    upload();
    expect(screen.getByText(/Word and OpenDocument/)).toBeTruthy();
    const input = screen.getByLabelText<HTMLInputElement>('Choose a file to open');
    const click = vi.spyOn(input, 'click');

    fireEvent.click(screen.getByRole('button', { name: 'Browse' }));
    expect(click).toHaveBeenCalledOnce();
    const file = new File(['x'], 'letter.docx');
    fireEvent.change(input, { target: { files: [file] } });

    expect(onFile).toHaveBeenCalledWith(file);
  });

  it('takes a file dropped on the tab', () => {
    const { onFile } = draw();
    upload();
    const file = new File(['x'], 'notes.odt');

    dropOn(screen.getByRole('tabpanel'), file);

    expect(onFile).toHaveBeenCalledWith(file);
  });

  it('refuses a dropped file of another type in words, the dialog kept', () => {
    const { onFile, onClose } = draw();
    upload();

    dropOn(screen.getByRole('tabpanel'), new File(['x'], 'photo.png', { type: 'image/png' }));

    expect(onFile).not.toHaveBeenCalled();
    expect(onClose).not.toHaveBeenCalled();
    expect(screen.getByRole('alert').textContent).toBe('photo.png cannot be opened here.');
  });

  it('marks the tab while a file is dragged over it, never for other things dragged', () => {
    draw();
    upload();
    const panel = screen.getByRole('tabpanel');

    fireEvent.dragOver(panel, { dataTransfer: { types: ['text/plain'] } });
    expect(panel.dataset.over).toBeUndefined();
    fireEvent.dragOver(panel, { dataTransfer: { types: ['Files'] } });
    expect(panel.dataset.over).toBe('true');
    fireEvent.dragLeave(panel);
    expect(panel.dataset.over).toBeUndefined();
  });

  it('ignores a Browse that comes back with no file', () => {
    const { onFile } = draw();
    upload();

    fireEvent.change(screen.getByLabelText('Choose a file to open'), { target: { files: [] } });

    expect(onFile).not.toHaveBeenCalled();
  });

  it('takes a file after one refused, the refusal gone', () => {
    const { onFile } = draw();
    upload();
    const panel = screen.getByRole('tabpanel');
    dropOn(panel, new File(['x'], 'photo.png'));
    const file = new File(['x'], 'notes.odt');

    dropOn(panel, file);

    expect(onFile).toHaveBeenCalledWith(file);
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('ignores a drop that holds no file', () => {
    const { onFile } = draw();
    upload();

    fireEvent.drop(screen.getByRole('tabpanel'), { dataTransfer: { files: [], types: [] } });

    expect(onFile).not.toHaveBeenCalled();
    expect(screen.queryByRole('alert')).toBeNull();
  });
});
