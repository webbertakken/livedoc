// @vitest-environment jsdom
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import type { DocumentSummary, TabSummary } from '@livedoc/api-schema';
import { describe, expect, it, vi } from 'vitest';
import type { CombineRow } from '@/lib/pdf-document/pdf-combine-files';
import type { PdfCombineFiles } from '@/lib/pdf-document/usePdfCombineFiles';
import { PdfCombineFilesDialogs } from './PdfCombineFilesDialogs';

// docs/specs/035-pdf-documents/organising-pages.md "Combining files"; "Errors".

const listDocuments = vi.hoisted(() => vi.fn());
vi.mock('@/lib/api/documents', () => ({ apiListDocuments: listDocuments }));
vi.mock('@/lib/debug-log', () => ({ debugLog: vi.fn() }));

const row = (id: string, extra: Partial<CombineRow> = {}): CombineRow => ({
  id,
  name: id,
  own: false,
  bytes: Uint8Array.of(1),
  size: 1,
  pages: 3,
  range: '',
  password: null,
  lock: null,
  ...extra,
});

function combinesOf(
  rows: readonly CombineRow[],
  extra: Partial<PdfCombineFiles> = {},
): PdfCombineFiles {
  return {
    actions: {},
    rows,
    reading: false,
    busy: false,
    problems: [],
    said: '',
    ask: vi.fn(),
    add: vi.fn(async () => {}),
    place: { ownerId: 'ada', documentId: 'this' },
    documentTabs: vi.fn(async () => []),
    addDocument: vi.fn(async () => {}),
    unlock: vi.fn(async () => {}),
    range: vi.fn(),
    move: vi.fn(),
    remove: vi.fn(),
    combine: vi.fn(async () => {}),
    cancel: vi.fn(),
    ...extra,
  };
}

describe('Combine files', () => {
  it('lists each file with its pages and range, says what it makes and that the files stay', () => {
    const combines = combinesOf([row('Contract', { own: true }), row('Scan', { pages: 2 })]);
    render(<PdfCombineFilesDialogs combines={combines} />);
    expect(screen.getByRole('dialog', { name: 'Combine files' })).toBeTruthy();
    const items = screen.getAllByRole('listitem');
    expect(items.map((item) => item.getAttribute('aria-label'))).toEqual(['Contract', 'Scan']);
    expect(within(items[1]!).getByText('2 pages')).toBeTruthy();
    expect(
      within(items[1]!).getByRole('textbox', { name: 'Pages' }).getAttribute('placeholder'),
    ).toBe('All');
    expect(screen.getByText('Makes a PDF document of 5 pages.')).toBeTruthy();
    expect(screen.getByText('These files stay as they are.')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Combine' }));
    expect(combines.combine).toHaveBeenCalled();
  });

  it('dims Combine with one file, saying to add another', () => {
    render(<PdfCombineFilesDialogs combines={combinesOf([row('Contract', { own: true })])} />);
    expect(screen.getByRole('button', { name: 'Combine' })).toHaveProperty('disabled', true);
    expect(screen.getByText('Add another file to combine.')).toBeTruthy();
  });

  it('dims the first row\u2019s Move up and the last row\u2019s Move down, and moves and removes by name', () => {
    const combines = combinesOf([row('A'), row('B')]);
    render(<PdfCombineFilesDialogs combines={combines} />);
    expect(screen.getByRole('button', { name: 'Move A up' })).toHaveProperty('disabled', true);
    expect(screen.getByRole('button', { name: 'Move B down' })).toHaveProperty('disabled', true);
    fireEvent.click(screen.getByRole('button', { name: 'Move A down' }));
    expect(combines.move).toHaveBeenCalledWith('A', 1);
    fireEvent.click(screen.getByRole('button', { name: 'Remove B' }));
    expect(combines.remove).toHaveBeenCalledWith('B');
  });

  it('says a range that is none under its row, and refuses to combine', () => {
    const combines = combinesOf([row('A'), row('B', { range: '9' })]);
    render(<PdfCombineFilesDialogs combines={combines} />);
    const field = screen.getByRole('textbox', {
      name: 'Pages',
      description: 'Pages like 1-3, 8, from 1 to 3.',
    });
    expect(field.getAttribute('aria-invalid')).toBe('true');
    expect(screen.getByRole('button', { name: 'Combine' })).toHaveProperty('disabled', true);
    fireEvent.change(field, { target: { value: '2' } });
    expect(combines.range).toHaveBeenCalledWith('B', '2');
  });

  it('asks a protected file for its password in its row, saying a wrong one', () => {
    const combines = combinesOf([
      row('A'),
      row('Scan', { pages: null, lock: { asks: 'open', wrong: true } }),
    ]);
    render(<PdfCombineFilesDialogs combines={combines} />);
    expect(screen.getByText('Protected. Enter its password to combine it.')).toBeTruthy();
    expect(screen.getByRole('alert').textContent).toBe("That password didn't open Scan.");
    expect(screen.getByRole('button', { name: 'Combine' })).toHaveProperty('disabled', true);
    fireEvent.change(screen.getByLabelText('Password'), { target: { value: 'pw' } });
    fireEvent.click(screen.getByRole('button', { name: 'Unlock' }));
    expect(combines.unlock).toHaveBeenCalledWith('Scan', 'pw');
  });

  it('asks the permissions password of a file that asks not to have its pages organised', () => {
    render(
      <PdfCombineFilesDialogs
        combines={combinesOf([
          row('A'),
          row('Form', { pages: null, lock: { asks: 'permissions', wrong: true } }),
        ])}
      />,
    );
    expect(
      screen.getByText(
        'This PDF asks not to have its pages organised. Enter its permissions password to combine it.',
      ),
    ).toBeTruthy();
    expect(screen.getByRole('alert').textContent).toBe("That password didn't lift Form's limits.");
  });

  it('adds the PDF files chosen and dropped', () => {
    const combines = combinesOf([row('A')]);
    const { container } = render(<PdfCombineFilesDialogs combines={combines} />);
    const file = new File(['%PDF-1.7'], 'scan.pdf', { type: 'application/pdf' });
    fireEvent.change(screen.getByLabelText('Add PDF files…'), { target: { files: [file] } });
    expect(combines.add).toHaveBeenCalledWith([file]);
    const drop = document.querySelector('[data-pdf-combine-drop]') ?? container;
    fireEvent.drop(drop, { dataTransfer: { files: [file] } });
    expect(combines.add).toHaveBeenCalledTimes(2);
  });

  it('says what the list left out, and reads Combining… while it is made', () => {
    render(
      <PdfCombineFilesDialogs
        combines={combinesOf([row('A'), row('B')], {
          problems: ['notes.txt is not a PDF.'],
          busy: true,
        })}
      />,
    );
    expect(screen.getByRole('alert').textContent).toBe('notes.txt is not a PDF.');
    expect(screen.getByRole('button', { name: 'Combining…' })).toHaveProperty('disabled', true);
  });
});

const documentOf = (id: string, name: string, savedAt: number) =>
  ({ id, name, savedAt, createdAt: 0, ownerId: 'ada' }) as DocumentSummary;
const tabOf = (id: string, name: string) => ({ id, name }) as TabSummary;

describe('Add a LiveDoc document…', () => {
  const open = async (
    extra: Partial<PdfCombineFiles> = {},
    others: readonly DocumentSummary[] = [],
  ) => {
    listDocuments.mockResolvedValue([
      documentOf('this', 'Contract', 3),
      documentOf('roadmap', 'Roadmap', 2),
      documentOf('flows', 'Flows', 1),
      ...others,
    ]);
    const combines = combinesOf([row('Contract', { own: true })], extra);
    render(<PdfCombineFilesDialogs combines={combines} />);
    fireEvent.click(screen.getByRole('button', { name: 'Add a LiveDoc document…' }));
    await screen.findByRole('list', { name: 'Your documents' });
    return combines;
  };

  it("lists the person's documents, this one left out, with Back and no Combine", async () => {
    await open();
    expect(screen.getByRole('dialog', { name: 'Add a LiveDoc document' })).toBeTruthy();
    const list = screen.getByRole('list', { name: 'Your documents' });
    expect(
      within(list)
        .getAllByRole('button')
        .map((b) => b.textContent),
    ).toEqual([expect.stringContaining('Roadmap'), expect.stringContaining('Flows')]);
    expect(screen.queryByRole('button', { name: 'Combine' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Back' }));
    expect(screen.getByRole('dialog', { name: 'Combine files' })).toBeTruthy();
    expect(document.activeElement?.textContent).toBe('Add a LiveDoc document…');
  });

  it("joins a document's one tab at once, back on the files", async () => {
    const tab = tabOf('pdf', 'Roadmap');
    const combines = await open({ documentTabs: vi.fn(async () => [tab]) });
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: /Roadmap/ }));
    });
    expect(combines.documentTabs).toHaveBeenCalledWith('roadmap');
    expect(combines.addDocument).toHaveBeenCalledWith(
      expect.objectContaining({ id: 'roadmap' }),
      tab,
      false,
    );
    expect(screen.getByRole('dialog', { name: 'Combine files' })).toBeTruthy();
  });

  it('lists several tabs to choose one, with Back to the documents', async () => {
    const tabs = [tabOf('a', 'Overview'), tabOf('b', 'Detail')];
    const combines = await open({ documentTabs: vi.fn(async () => tabs) });
    fireEvent.click(screen.getByRole('button', { name: /Flows/ }));
    const list = await screen.findByRole('list', { name: 'Tabs in Flows' });
    fireEvent.click(within(list).getByRole('button', { name: 'Detail' }));
    expect(combines.addDocument).toHaveBeenCalledWith(
      expect.objectContaining({ id: 'flows' }),
      tabs[1],
      true,
    );
  });

  it('says a document with nothing to combine, and one that cannot be read, with Try again', async () => {
    const documentTabs = vi.fn<PdfCombineFiles['documentTabs']>(async () => []);
    await open({ documentTabs });
    fireEvent.click(screen.getByRole('button', { name: /Roadmap/ }));
    expect(await screen.findByText('Nothing in this document can be combined.')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Back' }));
    documentTabs.mockResolvedValueOnce(null).mockResolvedValueOnce([]);
    fireEvent.click(await screen.findByRole('button', { name: /Flows/ }));
    expect((await screen.findByRole('alert')).textContent).toContain(
      "This document couldn't be read.",
    );
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByText('Nothing in this document can be combined.')).toBeTruthy();
  });

  // Webber, 2026-12-22: a text document joins as the PDF copy kept of it first.
  it('points a text document to the PDF copy kept of it', async () => {
    const report: DocumentSummary = { ...documentOf('report', 'Report', 0), textDocument: true };
    await open({ documentTabs: vi.fn(async () => []) }, [report]);
    fireEvent.click(screen.getByRole('button', { name: /Report/ }));
    expect(
      await screen.findByText(
        'A text document joins as a PDF copy. Open it, choose File > Keep a PDF copy in LiveDoc, then add the copy here.',
      ),
    ).toBeTruthy();
  });

  it('reads Reading… and waits while a document is written', () => {
    render(<PdfCombineFilesDialogs combines={combinesOf([row('A')], { reading: true })} />);
    const button = document.querySelector('[data-pdf-combine-add-document]')!;
    expect(button.textContent).toBe('Reading…');
    expect(button.getAttribute('aria-disabled')).toBe('true');
    fireEvent.click(button);
    expect(screen.queryByRole('dialog', { name: 'Add a LiveDoc document' })).toBeNull();
  });
});
