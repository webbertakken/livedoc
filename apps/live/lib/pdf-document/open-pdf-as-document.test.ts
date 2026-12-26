// docs/specs/035-pdf-documents/files-print-and-sync.md "From an open PDF document": a PDF taken by File > Open or
// dropped on the pages becomes a new PDF document beside the one open, kept where it is, and opens in its place; a
// refusal is said in its words, and nothing opens.
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { assignAppLocation } from '@/lib/app-location';
import { publishSignInAvailability, resetAuthConfigForTests } from '@/lib/auth-config';
import { debugLog } from '@/lib/debug-log';
import { track } from '@/lib/telemetry';
import { openPdfFile, PDF_ARRIVAL_COPY } from './open-pdf-file';
import { isPdfFile, OPEN_PDF_FAILED, openPdfAsDocument } from './open-pdf-as-document';

vi.mock('@/lib/app-location', () => ({ assignAppLocation: vi.fn() }));
vi.mock('@/lib/debug-log', () => ({ debugLog: vi.fn() }));
vi.mock('@/lib/telemetry', () => ({ track: vi.fn() }));
vi.mock('./open-pdf-file', async (actual) => ({
  ...(await actual<typeof import('./open-pdf-file')>()),
  openPdfFile: vi.fn(),
}));

const FILE = new File([Uint8Array.of(37, 80, 68, 70)], 'Lease.pdf', { type: 'application/pdf' });
const FROM = { ownerId: 'acct_abcdefghijklmnopqrstuvwx', documentId: 'doc-1', thisBrowser: false };

beforeEach(() => vi.clearAllMocks());

describe('isPdfFile', () => {
  it('knows a PDF by its type or its name', () => {
    expect(isPdfFile({ name: 'a.bin', type: 'application/pdf' })).toBe(true);
    expect(isPdfFile({ name: 'Scan.PDF', type: '' })).toBe(true);
    expect(isPdfFile({ name: 'sheet.xlsx', type: '' })).toBe(false);
  });
});

describe('openPdfAsDocument', () => {
  it('makes a PDF document beside the one open and opens it, counted by its way', async () => {
    vi.mocked(openPdfFile).mockResolvedValue({
      ok: true,
      documentId: 'doc-2',
      held: false,
      tabId: 't',
      bytes: Uint8Array.of(1),
    });
    expect(await openPdfAsDocument(FILE, FROM, 'open')).toBeNull();
    expect(openPdfFile).toHaveBeenCalledWith(FROM.ownerId, FILE, { beside: 'doc-1' }, 'livedoc');
    expect(assignAppLocation).toHaveBeenCalledWith('/document/doc-2');
    expect(track).toHaveBeenCalledWith('Pdf', 'Imported', 'Open');
    expect(debugLog).toHaveBeenCalledWith('[pdf] opened-from way=open ok=true');
    await openPdfAsDocument(FILE, { ...FROM, thisBrowser: true }, 'drop');
    expect(openPdfFile).toHaveBeenLastCalledWith(
      FROM.ownerId,
      FILE,
      { beside: 'doc-1' },
      'browser',
    );
    expect(track).toHaveBeenLastCalledWith('Pdf', 'Imported', 'PagesDrop');
  });

  // docs/specs/006-document/offline-mode.md "What is made from a document".
  it('keeps a guest’s in this browser from a document on LiveDoc too', async () => {
    publishSignInAvailability(true);
    vi.mocked(openPdfFile).mockResolvedValue({ ok: false, refusal: 'not_a_pdf' });
    await openPdfAsDocument(FILE, { ...FROM, ownerId: 'a-guest' }, 'open');
    expect(vi.mocked(openPdfFile).mock.calls[0]![3]).toBe('browser');
    await openPdfAsDocument(FILE, FROM, 'open');
    expect(vi.mocked(openPdfFile).mock.calls[1]![3]).toBe('livedoc');
    resetAuthConfigForTests();
  });

  it('says a refusal in its words, and opens nothing', async () => {
    vi.mocked(openPdfFile).mockResolvedValue({ ok: false, refusal: 'file_too_large' });
    expect(await openPdfAsDocument(FILE, FROM, 'open')).toBe(PDF_ARRIVAL_COPY.file_too_large);
    vi.mocked(openPdfFile).mockRejectedValue(new Error('offline'));
    expect(await openPdfAsDocument(FILE, FROM, 'drop')).toBe(OPEN_PDF_FAILED);
    expect(assignAppLocation).not.toHaveBeenCalled();
    expect(track).not.toHaveBeenCalled();
  });
});
