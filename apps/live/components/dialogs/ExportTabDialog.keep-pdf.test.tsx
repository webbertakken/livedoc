// @vitest-environment jsdom

// A whole tab's PDF kept in LiveDoc (docs/specs/007-editor/live-app.md; files-print-and-sync.md "Other kinds meeting
// a PDF"): the PDF panel offers Keep a PDF copy beside Download, for a whole tab of a document only; Keep writes the
// PDF Download would, its Subject naming the document, stores it named as the download, closes the dialog and says
// so with Open; a copy not kept is said in the panel.

import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Tab } from '@livedoc/document';
import { ToastProvider } from '@/hooks/ui/useToast';
import { ExportTabDialog } from './ExportTabDialog';

vi.mock('@/lib/telemetry', () => ({ track: vi.fn() }));
vi.mock('@/hooks/persistence/useCapabilities', () => ({
  useCapabilities: () => ({ aiEnabled: false, emailEnabled: false }),
}));
vi.mock('@/lib/icon-registry', async (orig) => ({
  ...(await orig<typeof import('@/lib/icon-registry')>()),
  ensureIconCatalogs: async () => {},
}));
const pdf = vi.hoisted(() => ({ exportTabAsPdf: vi.fn() }));
vi.mock('@/lib/export-tab-pdf', () => pdf);
const keeping = vi.hoisted(() => ({ keepPdfCopy: vi.fn() }));
vi.mock('@/lib/pdf-document/keep-pdf-copy', async (orig) => ({
  ...(await orig<typeof import('@/lib/pdf-document/keep-pdf-copy')>()),
  keepPdfCopy: keeping.keepPdfCopy,
}));

import { track } from '@/lib/telemetry';
import { KEEP_PDF_FAILED_COPY } from '@/lib/pdf-document/keep-pdf-copy';

const tab = { id: 't', name: 'Flow', elements: [] } as unknown as Tab;
const place = { ownerId: 'me', documentId: 'd1', local: false };

function open(props: { scope?: 'tab' | 'selection'; keep?: boolean } = {}) {
  const onClose = vi.fn();
  const openTab = vi.fn();
  render(
    <ToastProvider>
      <ExportTabDialog
        mayTakeHiddenLayers
        tab={tab}
        documentName="Plans"
        onClose={onClose}
        openTab={openTab}
        {...(props.scope ? { scope: props.scope } : {})}
        {...(props.keep === false ? {} : { keepPlace: place })}
      />
    </ToastProvider>,
  );
  fireEvent.click(screen.getByRole('button', { name: /^PDF/ }));
  return { onClose, openTab };
}

const keepButton = () => screen.queryByRole('button', { name: 'Keep a PDF copy in LiveDoc' });

beforeEach(() => {
  pdf.exportTabAsPdf.mockReset().mockResolvedValue(new Blob([new Uint8Array([37, 80, 68, 70])]));
  keeping.keepPdfCopy
    .mockReset()
    .mockResolvedValue({ ok: true, documentId: 'copy1', held: false, tabId: 'p1', bytes: null });
  vi.mocked(track).mockClear();
});
afterEach(cleanup);

describe('ExportTabDialog, Keep a PDF copy', () => {
  it('keeps the PDF named as its download, its Subject naming the document, and says so with Open', async () => {
    const { onClose, openTab } = open();
    await act(async () => fireEvent.click(keepButton()!));
    expect(pdf.exportTabAsPdf.mock.calls[0]![2]).toBe(
      `Made from Plans - Flow (${window.location.origin}/document/d1)`,
    );
    expect(keeping.keepPdfCopy).toHaveBeenCalledWith(expect.any(Uint8Array), {
      ownerId: 'me',
      name: 'Plans - Flow',
      local: false,
    });
    expect(onClose).toHaveBeenCalled();
    expect(track).toHaveBeenCalledWith('Document', 'Exported', 'TabPdfCopy');
    expect(screen.getByText('Kept a PDF copy of “Plans - Flow”.')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Open the PDF copy of “Plans - Flow”' }));
    expect(openTab).toHaveBeenCalledWith('copy1');
  });

  it('says a copy that could not be kept in the panel, which stays open', async () => {
    keeping.keepPdfCopy.mockResolvedValue({ ok: false, refusal: 'files_unavailable' });
    const { onClose } = open();
    await act(async () => fireEvent.click(keepButton()!));
    expect(screen.getByText(KEEP_PDF_FAILED_COPY)).toBeTruthy();
    expect(onClose).not.toHaveBeenCalled();
    expect(track).not.toHaveBeenCalledWith('Document', 'Exported', 'TabPdfCopy');
  });

  it('says a PDF that could not be written the same way', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    pdf.exportTabAsPdf.mockRejectedValue(new Error('no canvas'));
    open();
    await act(async () => fireEvent.click(keepButton()!));
    expect(screen.getByText(KEEP_PDF_FAILED_COPY)).toBeTruthy();
    expect(keeping.keepPdfCopy).not.toHaveBeenCalled();
    warn.mockRestore();
  });

  it('is not offered for a selection, nor without a document', () => {
    open({ scope: 'selection' });
    expect(keepButton()).toBeNull();
    cleanup();
    open({ keep: false });
    expect(keepButton()).toBeNull();
  });
});
