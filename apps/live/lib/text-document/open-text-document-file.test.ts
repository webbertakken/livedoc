// docs/specs/034-text-documents/files-and-print.md "Opening": a file opens as a text document in its format, a template
// or a macro-enabled Word file too; Plain Text and Markdown are imported into a new OpenDocument one; a refusal is
// worded for the person.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ApiError, apiCreateDocument } from '@/lib/api-client';
import { keepImportReport } from '@/lib/office/import-report-handoff';
import { track } from '@/lib/telemetry';
import { PDF_PASSWORD_REFUSAL } from './import-pdf-file';
import { importedTypeOf, nameFromFile, openTextDocumentFile } from './open-text-document-file';

vi.mock('@/lib/api-client', async (real) => ({
  ...(await real<typeof import('@/lib/api-client')>()),
  apiCreateDocument: vi.fn(),
}));
vi.mock('@/lib/telemetry', () => ({ track: vi.fn() }));
vi.mock('@/lib/office/import-report-handoff', () => ({ keepImportReport: vi.fn() }));

afterEach(() => vi.clearAllMocks());

const created = () =>
  vi.mocked(apiCreateDocument).mock.calls[0]![1] as {
    name: string;
    tabs: { format: string }[];
    textDocuments: { file: string; type?: string }[];
  };

describe('openTextDocumentFile', () => {
  it('opens a Word template as a Word text document, named after the file', async () => {
    vi.mocked(apiCreateDocument).mockResolvedValue({} as never);
    const opened = await openTextDocumentFile('me', new File(['x'], 'Letter.dotx'), 'livedoc');
    expect(opened.ok).toBe(true);
    expect(created().name).toBe('Letter');
    expect(created().tabs[0]!.format).toBe('ooxml');
    expect(created().textDocuments[0]!.type).toBeUndefined();
    expect(track).toHaveBeenCalledWith('Tab', 'Imported', 'Dotx');
  });

  it('imports Markdown into a new OpenDocument text document', async () => {
    vi.mocked(apiCreateDocument).mockResolvedValue({} as never);
    await openTextDocumentFile('me', new File(['# Plan'], 'notes.md'), 'livedoc');
    expect(created().tabs[0]!.format).toBe('odf');
    expect(created().textDocuments[0]).toMatchObject({ type: 'md', file: btoa('# Plan') });
    expect(track).toHaveBeenCalledWith('Tab', 'Imported', 'Md');
  });

  // files-and-print.md "Import report": the opener sees the report the room keeps, once, as the document loads.
  it('leaves word for the new document that this person opened the file', async () => {
    vi.mocked(apiCreateDocument).mockResolvedValue({} as never);
    const opened = await openTextDocumentFile('me', new File(['<p>x</p>'], 'Page.html'), 'livedoc');
    expect(opened.ok && keepImportReport).toHaveBeenCalledWith(opened.ok ? opened.documentId : '', {
      name: 'Page',
      lines: [],
    });
  });

  it('imports a PDF with the engine it is given, named after the file', async () => {
    const terminate = vi.fn();
    const opened = await openTextDocumentFile('me', new File(['x'], 'Scan.PDF'), 'livedoc', () =>
      Promise.resolve({
        open: () => Promise.resolve({ ok: false, needsPassword: true }),
        terminate,
      } as never),
    );
    expect(opened).toEqual({ ok: false, message: PDF_PASSWORD_REFUSAL });
    expect(terminate).toHaveBeenCalled();
  });

  // docs/specs/013-workspace/explorer-file-drop.md "Where it lands": a drop on a folder makes it there.
  it('files the document in the folder it is given, and at the default place without one', async () => {
    vi.mocked(apiCreateDocument).mockResolvedValue({} as never);
    await openTextDocumentFile('me', new File(['x'], 'A.odt'), 'livedoc', undefined, {
      folderId: 'f1',
    });
    await openTextDocumentFile('me', new File(['x'], 'B.odt'), 'livedoc');
    const [inFolder, atDefault] = vi.mocked(apiCreateDocument).mock.calls.map(([, body]) => body);
    expect(inFolder).toMatchObject({ name: 'A', folderId: 'f1' });
    expect(atDefault).not.toHaveProperty('folderId');
  });

  it('words a refusal for the person', async () => {
    vi.mocked(apiCreateDocument).mockRejectedValue(
      new ApiError('create document', 415, 'package_wrong_type'),
    );
    expect(await openTextDocumentFile('me', new File(['x'], 'a.txt'), 'livedoc')).toEqual({
      ok: false,
      message: 'This file is not a text document LiveDoc can open yet.',
    });
    vi.mocked(apiCreateDocument).mockRejectedValue(new Error('offline'));
    expect(keepImportReport).not.toHaveBeenCalled();
    expect(await openTextDocumentFile('me', new File(['x'], 'a.txt'), 'livedoc')).toEqual({
      ok: false,
      message: 'The file could not be opened. Try again.',
    });
  });
});

describe('importedTypeOf', () => {
  it('names each file by its extension, an OpenDocument one by default', () => {
    expect(
      [
        'a.odt',
        'b.fodt',
        'c.ott',
        'd.DOCX',
        'e.dotx',
        'f.docm',
        'g.txt',
        'h.markdown',
        'i.htm',
        'j.rtf',
      ].map(importedTypeOf),
    ).toEqual(['Odt', 'Odt', 'Ott', 'Docx', 'Dotx', 'Docm', 'Txt', 'Md', 'Html', 'Rtf']);
  });
});

describe('nameFromFile', () => {
  it('drops the extension, and names a nameless file Untitled document', () => {
    expect(nameFromFile('Q3 report.docx')).toBe('Q3 report');
    expect(nameFromFile('.md')).toBe('Untitled document');
  });
});
