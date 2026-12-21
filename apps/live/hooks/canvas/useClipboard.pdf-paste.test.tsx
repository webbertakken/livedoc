// @vitest-environment jsdom
import { cleanup, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { useClipboard } from './useClipboard';

vi.mock('@/lib/telemetry', () => ({ track: vi.fn(), titleCaseType: (s: string) => s }));
const upload = vi.hoisted(() => vi.fn());
vi.mock('@/lib/upload-image', () => ({ addImageFileForDocument: upload }));

// A PDF pasted on the canvas (docs/specs/035-pdf-documents/files-print-and-sync.md "On an open canvas document"):
// with no picture beside it, it goes to the PDF tab's arrival; a picture beside it pastes as a picture.

function harness(options: { onPastePdf?: boolean; isReadOnly?: boolean } = {}) {
  const onPastePdf = vi.fn<(file: File) => void>();
  const addImageFromGallery = vi.fn();
  renderHook(() =>
    useClipboard({
      listening: true,
      isReadOnly: options.isReadOnly ?? false,
      embedMode: false,
      readSelection: () => ({ selectedId: null, multiSelectedIds: new Set<string>() }),
      editingId: null,
      setEditingId: () => {},
      activeTab: { id: 't', name: 'Board', elements: [] },
      commit: () => {},
      setSelectedId: () => {},
      setMultiSelectedIds: () => {},
      addImageFromGallery,
      ownerId: 'me',
      documentId: 'd',
      toast: { error: vi.fn(), info: vi.fn() } as never,
      ...(options.onPastePdf === false ? {} : { onPastePdf }),
    }),
  );
  return { onPastePdf, addImageFromGallery };
}

function paste(files: File[]): Event {
  const event = new Event('paste', { bubbles: true, cancelable: true });
  Object.defineProperty(event, 'clipboardData', {
    value: { getData: () => '', files, items: [] },
  });
  document.body.dispatchEvent(event);
  return event;
}

const PDF = new File(['%PDF-1.7'], 'Lease.pdf', { type: 'application/pdf' });
const UNTYPED_PDF = new File(['%PDF-1.7'], 'Scan.PDF');
const PICTURE = new File(['png'], 'shot.png', { type: 'image/png' });

afterEach(() => {
  cleanup();
  upload.mockReset();
});

describe('useClipboard, a pasted PDF', () => {
  it('hands a PDF to the PDF tab and claims the paste', () => {
    const h = harness();
    const event = paste([PDF]);
    expect(h.onPastePdf).toHaveBeenCalledWith(PDF);
    expect(event.defaultPrevented).toBe(true);
  });

  it('takes a PDF by its name when the clipboard gave it no type', () => {
    const h = harness();
    paste([new File(['x'], 'notes.txt'), UNTYPED_PDF]);
    expect(h.onPastePdf).toHaveBeenCalledWith(UNTYPED_PDF);
  });

  it('pastes a picture beside a PDF as the picture', () => {
    const h = harness();
    paste([PDF, PICTURE]);
    expect(h.onPastePdf).not.toHaveBeenCalled();
  });

  it('leaves a PDF to the file paste where no PDF tab can join', () => {
    const h = harness({ onPastePdf: false });
    paste([PDF]);
    expect(h.onPastePdf).not.toHaveBeenCalled();
  });

  it('takes nothing in a read-only session', () => {
    const h = harness({ isReadOnly: true });
    paste([PDF]);
    expect(h.onPastePdf).not.toHaveBeenCalled();
  });
});
