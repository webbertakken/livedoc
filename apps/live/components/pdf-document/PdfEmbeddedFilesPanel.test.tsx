// @vitest-environment jsdom
// docs/specs/035-pdf-documents/reading-surface.md "Embedded files"; security.md "Embedded files": listed as the PDF
// says, read out only on Save or Open, a warning line before Save for a name that runs, an embedded PDF opened as a
// new PDF document, and what is said of none, too many, too large and unreadable.
import { useState } from 'react';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import * as Y from 'yjs';
import type { BlobKey } from '@livedoc/document';
import {
  PdfChange,
  PdfChangeset,
  PageName,
  type EmbeddedFileRead,
  type EmbeddedFiles,
  type ListedEmbeddedFile,
} from '@livedoc/pdf-documents';
import { debugLog } from '@/lib/debug-log';
import { downloadBlob } from '@/lib/download-blob';
import { track } from '@/lib/telemetry';
import { EMBEDDED_CHANGE_COPY, usePdfEmbeddedFiles } from '@/lib/pdf-document/usePdfEmbeddedFiles';
import { EMBEDDED_COPY, PdfEmbeddedFilesPanel } from './PdfEmbeddedFilesPanel';

vi.mock('@/lib/debug-log', () => ({ debugLog: vi.fn() }));
vi.mock('@/lib/download-blob', () => ({ downloadBlob: vi.fn() }));
vi.mock('@/lib/telemetry', () => ({ track: vi.fn() }));

const file = (over: Partial<ListedEmbeddedFile>): ListedEmbeddedFile => ({
  id: 'f:0',
  name: 'notes.txt',
  size: 5,
  type: 'text/plain',
  description: '',
  runs: false,
  ...over,
});
const FILES: ListedEmbeddedFile[] = [
  file({ description: 'Meeting notes' }),
  file({ id: 'f:1', name: 'run.exe', size: null, type: '', runs: true }),
  file({ id: 'f:2', name: 'inner.pdf', size: 2_400_000, type: 'application/pdf' }),
  file({ id: 'f:4', name: '', size: null, type: '' }),
];
const bytes = new TextEncoder().encode('hello');

type Harness = {
  read?: (at: number) => Promise<EmbeddedFileRead>;
  onOpenPdf?: (file: { name: string; bytes: Uint8Array<ArrayBuffer> }) => Promise<string | null>;
  offered?: boolean;
  doc?: Y.Doc;
  send?: ((key: BlobKey, bytes: Uint8Array<ArrayBuffer>) => Promise<void>) | null;
  readBlob?: (key: BlobKey) => Promise<Uint8Array<ArrayBuffer>>;
};

const undo = { step: <T,>(_place: unknown, act: () => T): T => act() };

/** The panel as the surface shows it: through the hook, on a fake engine and the live changes. */
function Shown({
  listed,
  read = async () => ({ ok: true, bytes }),
  onOpenPdf = async () => null,
  offered = false,
  doc,
  send = null,
  readBlob = async () => bytes,
}: Harness & { listed: () => Promise<EmbeddedFiles>; doc: Y.Doc }) {
  const [live] = useState(() => ({
    engine: { embeddedFiles: listed, embeddedFile: read },
    binding: { doc },
    undo,
    pages: [{ name: PageName.ofObject(1) }],
  }));
  const files = usePdfEmbeddedFiles({ live, offered, readBlob, send, reveal: () => {} });
  return <PdfEmbeddedFilesPanel files={files} onOpenPdf={onOpenPdf} />;
}

async function show(listed: Promise<EmbeddedFiles>, harness: Harness = {}) {
  const onOpenPdf = harness.onOpenPdf ?? vi.fn(async () => null as string | null);
  const doc = harness.doc ?? new Y.Doc();
  render(<Shown listed={() => listed} {...harness} onOpenPdf={onOpenPdf} doc={doc} />);
  await act(async () => {
    await listed.catch(() => {});
  });
  return onOpenPdf;
}

const IDS = ['f:0', 'f:1', 'f:2', 'f:4'];
const row = (at: number) =>
  document.querySelector<HTMLElement>(`[data-pdf-embedded-file="${IDS[at]}"]`)!;

afterEach(() => vi.clearAllMocks());

describe('the embedded files panel', () => {
  it('says it is reading until the list arrives', () => {
    render(<Shown listed={() => new Promise(() => {})} doc={new Y.Doc()} />);
    expect(screen.getByRole('status').textContent).toBe(EMBEDDED_COPY.reading);
  });

  it('lists each by its name, size, type and description, a nameless one as "Embedded file"', async () => {
    await show(Promise.resolve({ files: FILES, cut: false }));
    expect(screen.getByRole('list', { name: 'Embedded files' })).toBeTruthy();
    expect(row(0).textContent).toContain('notes.txt');
    expect(row(0).textContent).toContain('1 kB · text/plain');
    expect(row(0).textContent).toContain('Meeting notes');
    expect(row(2).textContent).toContain('2.4 MB · application/pdf');
    expect(row(3).textContent).toContain('Embedded file');
  });

  it('carries a warning line before Save on a file whose name runs, and on no other', async () => {
    await show(Promise.resolve({ files: FILES, cut: false }));
    expect(row(1).textContent).toContain(EMBEDDED_COPY.runs);
    expect(row(0).textContent).not.toContain(EMBEDDED_COPY.runs);
  });

  it('reads a file out only on Save, and downloads it under its name', async () => {
    const read = vi.fn(async () => ({ ok: true as const, bytes }));
    await show(Promise.resolve({ files: FILES, cut: false }), { read });
    expect(read).not.toHaveBeenCalled();
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Save notes.txt' }));
    });
    expect(read).toHaveBeenCalledWith(0);
    const [blob, name] = vi.mocked(downloadBlob).mock.calls[0]!;
    expect([name, blob.type, blob.size]).toEqual(['notes.txt', 'text/plain', 5]);
    expect(track).toHaveBeenCalledWith('Pdf', 'Exported', 'EmbeddedFile');
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Save Embedded file' }));
    });
    expect(vi.mocked(downloadBlob).mock.calls[1]!.slice(1)).toEqual(['Embedded file']);
    expect(vi.mocked(downloadBlob).mock.calls[1]![0].type).toBe('application/octet-stream');
  });

  it('offers Open on an embedded PDF alone, and opens it as a new PDF document', async () => {
    const onOpenPdf = await show(Promise.resolve({ files: FILES, cut: false }));
    if (!onOpenPdf) throw new Error('no onOpenPdf');
    expect(screen.queryByRole('button', { name: 'Open notes.txt' })).toBeNull();
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Open inner.pdf' }));
    });
    expect(onOpenPdf).toHaveBeenCalledWith({ name: 'inner.pdf', bytes });
  });

  it('says on the row why a file could not be opened', async () => {
    await show(Promise.resolve({ files: FILES, cut: false }), {
      onOpenPdf: vi.fn(async () => 'This file isn’t a PDF.'),
    });
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Open inner.pdf' }));
    });
    expect(row(2).textContent).toContain('This file isn’t a PDF.');
  });

  it('says a file too large or unreadable on its row, and downloads nothing', async () => {
    const read = vi.fn(async (at: number): Promise<EmbeddedFileRead> => ({
      ok: false,
      refusal: at === 0 ? 'too_large' : 'unreadable',
    }));
    await show(Promise.resolve({ files: FILES, cut: false }), { read });
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Save notes.txt' }));
    });
    expect(row(0).textContent).toContain(EMBEDDED_COPY.tooLarge);
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Save run.exe' }));
    });
    expect(row(1).textContent).toContain(EMBEDDED_COPY.unreadable);
    expect(downloadBlob).not.toHaveBeenCalled();
  });

  it('says a PDF has none, and when it holds more than are listed', async () => {
    await show(Promise.resolve({ files: [], cut: false }));
    expect(screen.getByText(EMBEDDED_COPY.none)).toBeTruthy();
  });

  it('says when the PDF holds more than are listed', async () => {
    await show(Promise.resolve({ files: FILES, cut: true }));
    expect(screen.getByText(EMBEDDED_COPY.cut)).toBeTruthy();
  });

  it('says and logs a list that cannot be read', async () => {
    await show(Promise.reject(new Error('stopped')));
    expect(screen.getByRole('alert').textContent).toBe(EMBEDDED_COPY.failed);
    expect(debugLog).toHaveBeenCalledWith('[pdf] embedded-list-failed', 'Error: stopped');
  });
});

/** Files dropped on the panel. */
const dropOn = (files: File[]) =>
  act(async () => {
    fireEvent.drop(document.querySelector('[data-pdf-embedded-files]')!, {
      dataTransfer: { files, types: ['Files'] },
    });
  });

// document-tools.md "Changing embedded files": an Editor in Editing adds, edits and deletes; the live changes shown.
describe('the embedded files panel in Editing', () => {
  it('offers no changes outside Editing', async () => {
    await show(Promise.resolve({ files: FILES, cut: false }));
    expect(screen.queryByRole('button', { name: EMBEDDED_COPY.add })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Edit notes.txt' })).toBeNull();
  });

  it('shows the live changes over the file: renamed, deleted, and added after', async () => {
    const doc = new Y.Doc();
    const key = 'b'.repeat(64) as BlobKey;
    PdfChangeset.apply(doc, [
      PdfChange.editedEmbeddedFile('f:0', { name: 'minutes.txt' }),
      PdfChange.removeEmbeddedFile('f:1'),
      PdfChange.addedEmbeddedFile('n:a', {
        file: key,
        name: 'added.csv',
        size: 3,
        type: 'text/csv',
        description: 'Mine',
        added: 1,
      }),
    ]);
    const readBlob = vi.fn(async () => bytes);
    await show(Promise.resolve({ files: FILES, cut: false }), { doc, readBlob });
    const names = [...document.querySelectorAll('[data-pdf-embedded-file]')].map(
      (li) => li.querySelector('span')!.textContent,
    );
    expect(names).toEqual(['minutes.txt', 'inner.pdf', 'Embedded file', 'added.csv']);
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Save added.csv' }));
    });
    expect(readBlob).toHaveBeenCalledWith(key);
    expect(vi.mocked(downloadBlob).mock.calls[0]!.slice(1)).toEqual(['added.csv']);
  });

  it('adds files dropped on it, sent as blobs, as one change', async () => {
    const doc = new Y.Doc();
    const send = vi.fn(async () => {});
    await show(Promise.resolve({ files: [], cut: false }), { doc, offered: true, send });
    await dropOn([new File(['hello'], 'a.txt', { type: 'text/plain' }), new File(['b'], 'b.bin')]);
    // A dropped file's bytes are read as the browser reads them, after the drop.
    expect(await screen.findByText(EMBEDDED_CHANGE_COPY.added(2))).toBeTruthy();
    expect(send).toHaveBeenCalledTimes(2);
    expect([...document.querySelectorAll('[data-pdf-embedded-file]')].length).toBe(2);
    expect(track).toHaveBeenCalledWith('Pdf', 'Added', 'EmbeddedFile');
  });

  it('renames and describes a file in the Edit dialog, and refuses an empty name', async () => {
    const doc = new Y.Doc();
    await show(Promise.resolve({ files: FILES, cut: false }), { doc, offered: true });
    fireEvent.click(screen.getByRole('button', { name: 'Edit notes.txt' }));
    const name = screen.getByLabelText('Name');
    fireEvent.change(name, { target: { value: '  ' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(screen.getByRole('alert').textContent).toBe(EMBEDDED_CHANGE_COPY.noName);
    fireEvent.change(name, { target: { value: 'minutes.txt' } });
    fireEvent.change(screen.getByLabelText('Description'), { target: { value: 'Agreed' } });
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    });
    expect(row(0).textContent).toContain('minutes.txt');
    expect(row(0).textContent).toContain('Agreed');
    expect(track).toHaveBeenCalledWith('Pdf', 'Changed', 'EmbeddedFile');
  });

  it('deletes a file, one change taken back as any', async () => {
    const doc = new Y.Doc();
    await show(Promise.resolve({ files: FILES, cut: false }), { doc, offered: true });
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Delete run.exe' }));
    });
    expect(screen.queryByRole('button', { name: 'Save run.exe' })).toBeNull();
    expect(screen.getByText(EMBEDDED_CHANGE_COPY.deleted)).toBeTruthy();
    expect(track).toHaveBeenCalledWith('Pdf', 'Removed', 'EmbeddedFile');
  });

  it('refuses files past the limit, and says why a send failed', async () => {
    const doc = new Y.Doc();
    const many = Array.from({ length: 500 }, (_, at) => file({ id: `f:${at}`, name: `${at}.txt` }));
    const send = vi.fn(async () => {});
    await show(Promise.resolve({ files: many, cut: false }), { doc, offered: true, send });
    await dropOn([new File(['x'], 'x.txt')]);
    expect(screen.getByText(EMBEDDED_CHANGE_COPY.tooMany)).toBeTruthy();
    expect(send).not.toHaveBeenCalled();
  });

  it('says a send that failed, and adds nothing', async () => {
    const doc = new Y.Doc();
    const send = vi.fn(async () => {
      throw new Error('offline');
    });
    await show(Promise.resolve({ files: [], cut: false }), { doc, offered: true, send });
    await dropOn([new File(['x'], 'x.txt')]);
    expect(await screen.findByText(EMBEDDED_CHANGE_COPY.failed)).toBeTruthy();
    expect(screen.getByText(EMBEDDED_COPY.none)).toBeTruthy();
  });
});
