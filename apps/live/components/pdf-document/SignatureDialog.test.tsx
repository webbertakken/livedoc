// @vitest-environment jsdom
// docs/specs/035-pdf-documents/signing.md "Drawn signatures": three ways as tabs; Type begins with the person's name;
// Keep this signature ticked; the line that it proves nothing by itself; Place hands on what was made, kept or not.
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { CustomStampInput } from '@livedoc/pdf-documents';
import type { PictureDrawing } from '@/lib/pdf-document/custom-stamp-picture';
import type { SignatureRendering } from '@/lib/pdf-document/signature-picture';
import type { SaveLocationId } from '@/lib/save-locations';

const api = vi.hoisted(() => ({
  apiCreateCustomStamp: vi.fn(),
  apiListCustomStamps: vi.fn(),
  apiReadCustomStampPicture: vi.fn(),
}));
vi.mock('@/lib/api/custom-stamps', () => api);
vi.mock('@/lib/blob-store/send-blob', () => ({ sendBlob: vi.fn(async () => ({ held: false })) }));
vi.mock('@/lib/offline/offline-blobs', () => ({
  thisBrowserBlobs: () => ({ readKept: vi.fn(), keepRead: vi.fn(async () => {}) }),
}));
vi.mock('@/lib/pdf-document/pdf-engine-client', () => ({ startPdfEngineWorker: vi.fn() }));

const { SignatureDialog } = await import('./SignatureDialog');
const { KEPT_WHERE_COPY } = await import('@/lib/pdf-document/keep-stamp');
const { PDF_SIGNATURES_COPY } = await import('@/lib/pdf-document/pdf-signatures');

const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0]);
const drawing: PictureDrawing<string> = {
  read: vi.fn(async () => ({ width: 600, height: 200, held: 'picture' })),
  encode: vi.fn(async () => PNG.slice()),
  page: vi.fn(async () => null),
};
const rendering: SignatureRendering = {
  strokes: vi.fn(async () => PNG.slice()),
  typed: vi.fn(async () => PNG.slice()),
  cleared: vi.fn(async () => PNG.slice()),
};

const drawn = (kind: 'signature' | 'initials' = 'signature', keeps: SaveLocationId = 'livedoc') => {
  const props = { onClose: vi.fn(), onMade: vi.fn() };
  render(
    <SignatureDialog
      open
      kind={kind}
      ownerId="ada"
      keeps={keeps}
      author="Ada Lovelace"
      drawing={drawing as PictureDrawing<unknown>}
      rendering={rendering}
      {...props}
    />,
  );
  return props;
};

// signing.md "Drawn signatures": where a kept one goes is said before it is kept, and only while it is to be kept.
describe('where a kept signature goes', () => {
  it.each(['browser', 'livedoc'] as const)('is said beside the tick for %s', (keeps) => {
    drawn('signature', keeps);
    const tick = screen.getByRole('checkbox', { name: 'Keep this signature' });
    const said = document.getElementById(tick.getAttribute('aria-describedby')!);
    expect(said!.textContent).toBe(KEPT_WHERE_COPY[keeps]);
    fireEvent.click(tick);
    expect(screen.queryByText(KEPT_WHERE_COPY[keeps])).toBeNull();
  });
});

const place = () => screen.getByRole('button', { name: 'Place' });

beforeEach(() => {
  vi.clearAllMocks();
  api.apiCreateCustomStamp.mockImplementation(async (_owner: string, input: CustomStampInput) => ({
    ...input,
    createdAt: 1,
    updatedAt: 1,
  }));
});

describe('Add signature', () => {
  it('offers Draw, Type and Upload as tabs, Draw first, with nothing to place yet', () => {
    drawn();
    const tabs = screen.getAllByRole('tab');
    expect(tabs.map((tab) => tab.textContent)).toEqual(['Draw', 'Type', 'Upload']);
    expect(tabs[0]!.getAttribute('aria-selected')).toBe('true');
    expect(screen.getByRole('img', { name: 'Draw your signature' })).toBeTruthy();
    expect(place().hasAttribute('disabled')).toBe(true);
    expect(screen.getByText(PDF_SIGNATURES_COPY.provesNothing)).toBeTruthy();
  });

  it('moves between the ways by the arrow keys', () => {
    drawn();
    const [draw] = screen.getAllByRole('tab');
    fireEvent.keyDown(draw!, { key: 'ArrowLeft' });
    expect(screen.getAllByRole('tab')[2]!.getAttribute('aria-selected')).toBe('true');
    expect(screen.getByLabelText('Picture')).toBeTruthy();
  });

  it('types the person’s name, kept where ticked, and hands it on to be placed', async () => {
    const { onMade } = drawn();
    fireEvent.click(screen.getByRole('tab', { name: 'Type' }));
    const name = screen.getByLabelText<HTMLInputElement>('Name');
    expect(name.value).toBe('Ada Lovelace');
    fireEvent.click(screen.getByRole('radio', { name: 'Pacifico' }));
    fireEvent.click(screen.getByRole('radio', { name: /Blue/ }));
    const keep = screen.getByRole<HTMLInputElement>('checkbox', { name: 'Keep this signature' });
    expect(keep.checked).toBe(true);
    await act(async () => fireEvent.click(place()));
    await waitFor(() => expect(onMade).toHaveBeenCalledOnce());
    expect(rendering.typed).toHaveBeenCalledWith('Ada Lovelace', 'Pacifico', '#1d4ed8');
    expect(api.apiCreateCustomStamp).toHaveBeenCalledOnce();
    expect(onMade.mock.calls[0]![0]).toMatchObject({
      way: 'typed',
      stamp: { signing: 'signature', name: 'Signature' },
    });
  });

  it('never keeps initials left unticked', async () => {
    const { onMade } = drawn('initials');
    expect(screen.getByText('Add initials')).toBeTruthy();
    fireEvent.click(screen.getByRole('tab', { name: 'Type' }));
    fireEvent.click(screen.getByRole('checkbox', { name: 'Keep these initials' }));
    await act(async () => fireEvent.click(place()));
    await waitFor(() => expect(onMade).toHaveBeenCalledOnce());
    expect(api.apiCreateCustomStamp).not.toHaveBeenCalled();
    expect(onMade.mock.calls[0]![0]).toMatchObject({ stamp: { signing: 'initials' } });
  });

  it('says why an upload that is no picture was not placed', async () => {
    const { onMade } = drawn();
    fireEvent.click(screen.getByRole('tab', { name: 'Upload' }));
    const file = new File(['%PDF-1.7'], 'scan.pdf', { type: 'application/pdf' });
    await act(async () =>
      fireEvent.change(screen.getByLabelText('Picture'), { target: { files: [file] } }),
    );
    await act(async () => fireEvent.click(place()));
    await waitFor(() => expect(screen.getByRole('alert').textContent).toMatch(/couldn’t be read/));
    expect(onMade).not.toHaveBeenCalled();
  });
});
