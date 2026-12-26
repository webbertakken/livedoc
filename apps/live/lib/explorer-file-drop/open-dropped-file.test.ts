// docs/specs/013-workspace/explorer-file-drop.md "What a drop takes", "Where it lands", "Telemetry" and "Logs".
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { track } from '@/lib/telemetry';
import {
  NOT_A_PDF,
  NOT_OPENABLE,
  OPEN_FAILED,
  openDroppedFile,
  SIGN_IN_FOR_KIND,
} from './open-dropped-file';
import type { UploadFile } from './upload-queue';

const m = vi.hoisted(() => ({
  openPdfFile: vi.fn(),
  openTextDocumentFile: vi.fn(),
  openSpreadsheetFile: vi.fn(),
  sendDroppedPdfPreview: vi.fn(),
}));
vi.mock('@/lib/telemetry', () => ({ track: vi.fn() }));
vi.mock('@/lib/pdf-document/open-pdf-file', () => ({
  openPdfFile: m.openPdfFile,
  PDF_ARRIVAL_COPY: { not_a_pdf: 'x', not_stored: 'Not stored.' },
}));
vi.mock('@/lib/text-document/open-text-document-file', () => ({
  openTextDocumentFile: m.openTextDocumentFile,
}));
vi.mock('@/lib/spreadsheet/open-spreadsheet-file', () => ({
  openSpreadsheetFile: m.openSpreadsheetFile,
}));
vi.mock('./pdf-preview', () => ({ sendDroppedPdfPreview: m.sendDroppedPdfPreview }));

const listed = (kind: UploadFile['kind'], folderId?: string): UploadFile => ({
  id: 'u1',
  name: 'n',
  size: 4,
  kind,
  place: folderId ? { folderId } : {},
  source: new File([], 'n'),
});
const bytes = new File(['%PDF'], 'n.pdf');
const cloud = { ownerId: 'ada', where: 'livedoc' as const };
const here = { ownerId: 'guest', where: 'browser' as const };
const noop = () => {};

beforeEach(() => {
  vi.spyOn(console, 'info').mockImplementation(() => {});
  vi.spyOn(console, 'warn').mockImplementation(() => {});
});
afterEach(() => {
  vi.clearAllMocks();
  vi.restoreAllMocks();
});

describe('openDroppedFile', () => {
  it('makes a PDF in its folder with its progress, counts it, and draws its preview after', async () => {
    const pdfBytes = new Uint8Array([1]);
    m.openPdfFile.mockResolvedValue({
      ok: true,
      documentId: 'd1',
      held: false,
      tabId: 't1',
      bytes: pdfBytes,
    });
    const progress = vi.fn();
    const out = await openDroppedFile(listed('pdf', 'f1'), bytes, cloud, progress);
    expect(m.openPdfFile).toHaveBeenCalledWith('ada', bytes, 'f1', 'livedoc', progress);
    expect(out).toMatchObject({ ok: true, documentId: 'd1' });
    expect(track).toHaveBeenCalledWith('Pdf', 'Imported', 'Explorer');
    expect(track).toHaveBeenCalledWith('Document', 'Created', 'Cloud');
    expect(console.info).toHaveBeenCalledWith(
      expect.stringMatching(/^\[explorer-file-drop\] added kind=pdf ms=\d+$/),
    );
    await (out.ok && out.preview?.());
    expect(m.sendDroppedPdfPreview).toHaveBeenCalledWith(
      { ownerId: 'ada', documentId: 'd1', tabId: 't1', shareCode: null },
      pdfBytes,
    );
  });

  it('keeps a PDF in this browser with no preview to send', async () => {
    m.openPdfFile.mockResolvedValue({
      ok: true,
      documentId: 'd2',
      held: false,
      tabId: 't',
      bytes: new Uint8Array(),
    });
    const out = await openDroppedFile(listed('pdf'), bytes, here, noop);
    expect(out).toEqual({ ok: true, documentId: 'd2' });
    expect(track).toHaveBeenCalledWith('Document', 'Created', 'Offline');
  });

  it('words a PDF refusal for the list, a file that is no PDF in its own words', async () => {
    m.openPdfFile.mockResolvedValue({ ok: false, refusal: 'not_stored' });
    expect(await openDroppedFile(listed('pdf'), bytes, cloud, noop)).toEqual({
      ok: false,
      reason: 'Not stored.',
    });
    m.openPdfFile.mockResolvedValue({ ok: false, refusal: 'not_a_pdf' });
    expect(await openDroppedFile(listed('pdf'), bytes, cloud, noop)).toEqual({
      ok: false,
      reason: NOT_A_PDF,
    });
    expect(console.info).toHaveBeenCalledWith(
      '[explorer-file-drop] refused kind=pdf reason=not_a_pdf',
    );
    expect(track).not.toHaveBeenCalledWith('Document', 'Created', expect.anything());
  });

  it('makes a text document in its folder, and words its refusal', async () => {
    m.openTextDocumentFile.mockResolvedValue({ ok: true, documentId: 'd3' });
    const progress = vi.fn();
    expect(await openDroppedFile(listed('text-document', 'f1'), bytes, cloud, progress)).toEqual({
      ok: true,
      documentId: 'd3',
    });
    expect(m.openTextDocumentFile).toHaveBeenCalledWith('ada', bytes, 'livedoc', undefined, {
      folderId: 'f1',
    });
    expect(progress).toHaveBeenCalledWith(0.1);
    m.openTextDocumentFile.mockResolvedValue({ ok: false, message: 'Damaged.' });
    expect(await openDroppedFile(listed('text-document'), bytes, cloud, noop)).toEqual({
      ok: false,
      reason: 'Damaged.',
    });
  });

  it('refuses a kind it cannot open, and in this browser anything but a PDF', async () => {
    expect(await openDroppedFile(listed(null), bytes, cloud, noop)).toEqual({
      ok: false,
      reason: NOT_OPENABLE,
    });
    expect(await openDroppedFile(listed('text-document'), bytes, here, noop)).toEqual({
      ok: false,
      reason: SIGN_IN_FOR_KIND,
    });
    expect(console.info).toHaveBeenCalledWith('[explorer-file-drop] refused kind=none reason=kind');
    expect(m.openTextDocumentFile).not.toHaveBeenCalled();
  });

  it('answers a failure for an opener that throws, logged, never throwing', async () => {
    m.openTextDocumentFile.mockRejectedValue(new Error('chunk failed'));
    expect(await openDroppedFile(listed('text-document'), bytes, cloud, noop)).toEqual({
      ok: false,
      reason: OPEN_FAILED,
    });
    expect(console.warn).toHaveBeenCalledWith(
      '[explorer-file-drop] refused kind=text-document reason=thrown',
      'Error: chunk failed',
    );
  });

  it('makes a spreadsheet in its folder with its progress, counts it, and words its refusal', async () => {
    m.openSpreadsheetFile.mockResolvedValue({
      ok: true,
      documentId: 'd4',
      format: 'ods',
      imported: 'csv',
    });
    const progress = vi.fn();
    expect(await openDroppedFile(listed('spreadsheet', 'f1'), bytes, cloud, progress)).toEqual({
      ok: true,
      documentId: 'd4',
    });
    expect(m.openSpreadsheetFile).toHaveBeenCalledWith('ada', bytes, 'livedoc', progress, {
      folderId: 'f1',
    });
    expect(track).toHaveBeenCalledWith('Spreadsheet', 'Created', 'Import');
    expect(track).toHaveBeenCalledWith('Spreadsheet', 'Imported', 'Csv');
    m.openSpreadsheetFile.mockResolvedValue({ ok: false, message: 'Too large.' });
    expect(await openDroppedFile(listed('spreadsheet'), bytes, cloud, noop)).toEqual({
      ok: false,
      reason: 'Too large.',
    });
  });
});
