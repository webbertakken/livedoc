import { beforeEach, describe, expect, it, vi } from 'vitest';

const { debugLog } = vi.hoisted(() => ({ debugLog: vi.fn() }));
vi.mock('@/lib/debug-log', () => ({ debugLog }));
const loaders = vi.hoisted(() => ({
  text: vi.fn(async () => ({ TextDocumentSurface: 'text' })),
  sheet: vi.fn(async () => ({ SpreadsheetSurface: 'sheet' })),
  pdf: vi.fn(async () => ({ PdfFirstPages: 'pdf' })),
  workspace: vi.fn(async () => ({ PdfDocumentSurface: 'workspace' })),
}));
vi.mock('@/components/text-document/TextDocumentSurface', () => loaders.text());
vi.mock('@/components/spreadsheet/SpreadsheetSurface', () => loaders.sheet());
vi.mock('@/components/pdf-document/PdfFirstPages', () => loaders.pdf());
vi.mock('@/components/pdf-document/PdfDocumentSurface', () => loaders.workspace());

import {
  loadedPdfWorkspace,
  loadPdfWorkspace,
  loadSurfaceCode,
  SURFACE_CODE,
} from './surface-code';

describe('the surfaces’ code', () => {
  beforeEach(() => debugLog.mockClear());

  it('loads each surface’s own component', async () => {
    expect(await SURFACE_CODE['text-document']()).toBe('text');
    expect(await SURFACE_CODE.spreadsheet()).toBe('sheet');
    expect(await SURFACE_CODE.pdf()).toBe('pdf');
  });

  // docs/specs/035-pdf-documents/performance.md "The first pages".
  it('loads a PDF’s workspace apart from its first pages, and has it at hand from then on', async () => {
    expect(loadedPdfWorkspace()).toBeNull();
    expect(await loadPdfWorkspace()).toBe('workspace');
    expect(loadedPdfWorkspace()).toBe('workspace');
  });

  it('asks for a surface’s code and says why', () => {
    loadSurfaceCode('text-document', 'open');
    expect(debugLog).toHaveBeenCalledWith('[surface-code] load surface=text-document reason=open');
  });
});
