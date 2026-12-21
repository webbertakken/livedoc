// @vitest-environment jsdom
import { act, fireEvent, render, screen } from '@testing-library/react';
import type { DocumentSummary } from '@livedoc/api-schema';
import { describe, expect, it, vi } from 'vitest';
import type { InsertFile } from '@/lib/pdf-document/pdf-insert-from-pdf';
import type { PdfDocumentSource } from '@/lib/pdf-document/usePdfDocumentSource';
import type { PdfPageReplace } from '@/lib/pdf-document/usePdfPageReplace';
import { PdfReplacePagesDialogs } from './PdfReplacePagesDialogs';

// docs/specs/035-pdf-documents/organising-pages.md "Deleting, extracting and replacing": Replace, Choose a LiveDoc
// document…; "Errors".

const listDocuments = vi.hoisted(() => vi.fn());
vi.mock('@/lib/api/documents', () => ({ apiListDocuments: listDocuments }));
vi.mock('@/lib/debug-log', () => ({ debugLog: vi.fn() }));

const FILE: InsertFile = {
  name: 'Scan',
  bytes: new Uint8Array(1),
  pages: 14,
  password: null,
  lock: null,
};

const sourceOf = (extra: Partial<PdfDocumentSource> = {}): PdfDocumentSource => ({
  choosingDocument: false,
  place: { ownerId: 'ada', documentId: 'this' },
  documentTabs: vi.fn(async () => []),
  addDocument: vi.fn(async () => {}),
  listDocuments: vi.fn(),
  bake: vi.fn(),
  ...extra,
});

const documentOf = (id: string, name: string, savedAt: number) =>
  ({ id, name, savedAt, createdAt: 0, ownerId: 'ada' }) as DocumentSummary;

function replaceOf(over: Partial<PdfPageReplace> = {}): PdfPageReplace {
  return {
    actions: {},
    asking: [2],
    invalidating: null,
    with: 'pdf',
    file: null,
    documentSource: null,
    fromPage: '1',
    picture: null,
    reading: false,
    busy: false,
    problem: null,
    said: '',
    setWith: vi.fn(),
    setFromPage: vi.fn(),
    choosePdf: vi.fn(async () => {}),
    unlock: vi.fn(async () => {}),
    choosePicture: vi.fn(async () => {}),
    scaleDown: vi.fn(async () => {}),
    replace: vi.fn(async () => {}),
    editAnyway: vi.fn(),
    cancel: vi.fn(),
    ...over,
  };
}

const replaceButton = () => screen.getByRole('button', { name: 'Replace' });

describe('PdfReplacePagesDialogs', () => {
  it('asks for a PDF first, Replace dimmed, Pages of a PDF chosen', () => {
    render(<PdfReplacePagesDialogs replace={replaceOf()} />);
    expect(screen.getByRole('dialog', { name: 'Replace page 3' })).toBeTruthy();
    expect(screen.getByRole('radio', { name: 'Pages of a PDF' })).toHaveProperty('checked', true);
    expect(screen.getByText('Choose a PDF…')).toBeTruthy();
    expect(screen.getByText('Or drop a PDF here.')).toBeTruthy();
    expect(replaceButton().hasAttribute('disabled')).toBe(true);
  });

  it('shows the file read and what From page does, and replaces', () => {
    const replace = replaceOf({ asking: [2, 3, 4, 5], file: FILE, fromPage: '2' });
    render(<PdfReplacePagesDialogs replace={replace} />);
    expect(screen.getByRole('dialog', { name: 'Replace 4 pages' })).toBeTruthy();
    expect(screen.getByText('Scan, 14 pages')).toBeTruthy();
    expect(screen.getByText("Pages 3 to 6 take Scan's pages 2 to 5.")).toBeTruthy();
    fireEvent.change(screen.getByRole('textbox', { name: 'From page' }), {
      target: { value: '3' },
    });
    expect(replace.setFromPage).toHaveBeenCalledWith('3');
    fireEvent.click(replaceButton());
    expect(replace.replace).toHaveBeenCalled();
  });

  it('says a From page that leaves too few pages, Replace dimmed', () => {
    render(
      <PdfReplacePagesDialogs
        replace={replaceOf({ asking: [0, 1, 2, 3], file: FILE, fromPage: '12' })}
      />,
    );
    expect(screen.getByRole('alert').textContent).toBe(
      'From page 12, Scan has 3 pages for 4 pages. Choose an earlier page.',
    );
    expect(replaceButton().hasAttribute('disabled')).toBe(true);
  });

  it('asks a protected file’s password in its row', () => {
    const replace = replaceOf({
      file: { ...FILE, pages: null, lock: { asks: 'open', wrong: false } },
    });
    render(<PdfReplacePagesDialogs replace={replace} />);
    expect(screen.getByText('Protected. Enter its password to use it.')).toBeTruthy();
    fireEvent.change(screen.getByLabelText('Password'), { target: { value: 'open' } });
    fireEvent.click(screen.getByRole('button', { name: 'Unlock' }));
    expect(replace.unlock).toHaveBeenCalledWith('open');
  });

  it('shows a picture read, and offers Scale down for one too large', () => {
    const kept = {
      bytes: new Uint8Array(1),
      picture: { type: 'png', width: 1200, height: 800 },
    } as const;
    const { rerender } = render(
      <PdfReplacePagesDialogs
        replace={replaceOf({ with: 'picture', picture: { name: 'logo.png', kept } })}
      />,
    );
    expect(screen.getByRole('radio', { name: 'A picture' })).toHaveProperty('checked', true);
    expect(screen.getByText('logo.png, 1,200 × 800 pixels')).toBeTruthy();
    expect(replaceButton().hasAttribute('disabled')).toBe(false);
    const replace = replaceOf({
      with: 'picture',
      picture: { name: 'huge.png', larger: new Uint8Array(1) },
    });
    rerender(<PdfReplacePagesDialogs replace={replace} />);
    expect(screen.getByText('This picture is too large to use as it is.')).toBeTruthy();
    expect(replaceButton().hasAttribute('disabled')).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: 'Scale down' }));
    expect(replace.scaleDown).toHaveBeenCalled();
  });

  it('offers Choose a LiveDoc document… beside Choose a PDF… where documents are offered', () => {
    const documentSource = sourceOf();
    const { rerender } = render(<PdfReplacePagesDialogs replace={replaceOf()} />);
    expect(screen.queryByRole('button', { name: 'Choose a LiveDoc document…' })).toBeNull();
    rerender(<PdfReplacePagesDialogs replace={replaceOf({ documentSource })} />);
    fireEvent.click(screen.getByRole('button', { name: 'Choose a LiveDoc document…' }));
    expect(documentSource.listDocuments).toHaveBeenCalledWith(true);
    rerender(<PdfReplacePagesDialogs replace={replaceOf({ documentSource, with: 'picture' })} />);
    expect(screen.queryByRole('button', { name: 'Choose a LiveDoc document…' })).toBeNull();
  });

  it("lists the person's documents under its title, with Back, and says one with nothing to use", async () => {
    listDocuments.mockResolvedValue([
      documentOf('this', 'Contract', 3),
      documentOf('flows', 'Flows', 1),
    ]);
    const documentSource = sourceOf({ choosingDocument: true });
    render(<PdfReplacePagesDialogs replace={replaceOf({ documentSource })} />);
    expect(screen.getByRole('dialog', { name: 'Replace page 3' })).toBeTruthy();
    await screen.findByRole('list', { name: 'Your documents' });
    expect(screen.queryByRole('button', { name: 'Replace' })).toBeNull();
    expect(screen.queryByRole('button', { name: /Contract/ })).toBeNull();
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: /Flows/ }));
    });
    expect(await screen.findByText('Nothing in this document can be used.')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Back' }));
    await screen.findByRole('list', { name: 'Your documents' });
    fireEvent.click(screen.getByRole('button', { name: 'Back' }));
    expect(documentSource.listDocuments).toHaveBeenCalledWith(false);
  });

  it('shows a document’s row, Choose another document…, and focus back on it after the list', () => {
    const documentSource = sourceOf({ choosingDocument: true });
    const file = { ...FILE, name: 'Roadmap', pages: 3, document: { waiting: null } };
    const { rerender } = render(<PdfReplacePagesDialogs replace={replaceOf({ documentSource })} />);
    const back = sourceOf({ choosingDocument: false });
    rerender(<PdfReplacePagesDialogs replace={replaceOf({ documentSource: back, file })} />);
    expect(screen.getByText('Roadmap, 3 pages')).toBeTruthy();
    expect(screen.getByText('Choose a PDF…')).toBeTruthy();
    const another = screen.getByRole('button', { name: 'Choose another document…' });
    expect(document.activeElement).toBe(another);
  });

  it('reads Reading… on both buttons and waits while a document is written', () => {
    const documentSource = sourceOf();
    render(<PdfReplacePagesDialogs replace={replaceOf({ documentSource, reading: true })} />);
    const button = document.querySelector('[data-pdf-replace-document]')!;
    expect(button.textContent).toBe('Reading…');
    expect(button.getAttribute('aria-disabled')).toBe('true');
    fireEvent.click(button);
    expect(documentSource.listDocuments).not.toHaveBeenCalled();
    expect(screen.getAllByText('Reading…')).toHaveLength(2);
  });

  it('says what was replaced politely', () => {
    render(
      <PdfReplacePagesDialogs replace={replaceOf({ asking: null, said: 'Page 3 replaced.' })} />,
    );
    expect(screen.getByText('Page 3 replaced.').getAttribute('aria-live')).toBe('polite');
  });
});
