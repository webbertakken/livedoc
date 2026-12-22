// docs/specs/017-telemetry/telemetry.md "TabCode.<Kind>.<Class>.<Build>": a surface's code its host waited on and could
// not load is recorded, then thrown to the host; the open path's early ask only logs.
import { describe, expect, it, vi } from 'vitest';

const reportTabCodeFailure = vi.hoisted(() => vi.fn());
vi.mock('@/lib/tab-code-failure', () => ({ reportTabCodeFailure }));
vi.mock('@/lib/debug-log', () => ({ debugLog: vi.fn() }));
vi.mock('@/components/text-document/TextDocumentSurface', () => {
  throw new Error('Loading chunk 9 failed.');
});
vi.mock('@/components/spreadsheet/SpreadsheetSurface', () => ({ SpreadsheetSurface: 'sheet' }));
vi.mock('@/components/pdf-document/PdfFirstPages', () => ({ PdfFirstPages: 'pdf' }));
vi.mock('@/components/pdf-document/PdfDocumentSurface', () => {
  throw new Error('Loading chunk 12 failed.');
});

import { loadPdfWorkspace, loadSurfaceCode, SURFACE_CODE } from './surface-code';

describe('a surface’s code that cannot load', () => {
  it('is recorded for the host that waited on it, and thrown to it', async () => {
    await expect(SURFACE_CODE['text-document']()).rejects.toThrow();
    expect(reportTabCodeFailure).toHaveBeenCalledWith('Text', expect.any(Error));
  });

  it('is recorded for a PDF’s workspace as for the surface it is part of', async () => {
    reportTabCodeFailure.mockClear();
    await expect(loadPdfWorkspace()).rejects.toThrow();
    expect(reportTabCodeFailure).toHaveBeenCalledWith('Pdf', expect.any(Error));
  });

  it('is only logged when the open path asked it ahead of the host', async () => {
    reportTabCodeFailure.mockClear();
    loadSurfaceCode('text-document', 'open');
    await new Promise((r) => setTimeout(r, 10));
    expect(reportTabCodeFailure).not.toHaveBeenCalled();
  });
});
