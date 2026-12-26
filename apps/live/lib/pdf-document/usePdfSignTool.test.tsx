// @vitest-environment jsdom
// docs/specs/035-pdf-documents/signing.md "Drawn signatures" (The Sign control, Placing, Kept for reuse, Not kept),
// "Telemetry and observability" (`Signature.<Drawn|Typed|Uploaded|Kept>`, `[pdf] signature-placed`).
import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { BlobKey } from '@livedoc/document';
import {
  PageName,
  PdfLiveChanges,
  type Box,
  type CustomStampRecord,
  type PageField,
  type PageInfo,
  PageReading,
} from '@livedoc/pdf-documents';
import { debugLog } from '@/lib/debug-log';
import { track } from '@/lib/telemetry';
import { resetCustomStamps } from './custom-stamps';
import { SIGNATURE_COPY } from './make-signature';
import { SIGN_DRAWN_SIGNATURE, SIGN_INITIALS } from './pdf-menus';
import { SIGN_TOOLS } from './pdf-toolbar';
import { resetStampPictureUrls } from './stamp-picture-urls';
import type { PdfCustomStampsHome } from './usePdfCustomStamps';
import type { PdfPageTool } from './usePdfMarkTools';
import {
  resetSignPick,
  SIGN_ADD_INITIALS,
  SIGN_ADD_SIGNATURE,
  SIGN_MANAGE,
  signCell,
  usePdfSignTool,
} from './usePdfSignTool';

vi.mock('@/lib/telemetry', () => ({ track: vi.fn() }));
vi.mock('@/lib/debug-log', () => ({ debugLog: vi.fn() }));
const api = vi.hoisted(() => ({
  apiListCustomStamps: vi.fn(async () => [] as CustomStampRecord[]),
  apiReadCustomStampPicture: vi.fn(),
  apiCreateCustomStamp: vi.fn(),
}));
vi.mock('@/lib/api/custom-stamps', () => api);
const kept = vi.hoisted(() => ({ readKept: vi.fn(), keepRead: vi.fn() }));
vi.mock('@/lib/offline/offline-blobs', () => ({ thisBrowserBlobs: () => kept }));

const PAGES = [PageName.ofObject(3)].map((name) => ({ name }) as PageInfo);
const LETTER: Box = [0, 0, 612, 792];
const BYTES = new Uint8Array([0x89, 0x50, 0x4e, 0x47]);

const record = (over: Partial<CustomStampRecord>): CustomStampRecord => ({
  id: 'custom-0b7c3c2e-5a8f-4f21-9a43-1f2d3e4c5b6a',
  name: 'Signature',
  category: 'Signatures',
  picture: { key: 'cd'.repeat(32) as BlobKey, type: 'png', width: 600, height: 200 },
  natural: { width: 180, height: 60 },
  signing: 'signature',
  createdAt: 2,
  updatedAt: 2,
  ...over,
});
const SIGNATURE = record({});
const INITIALS = record({
  id: 'custom-1b7c3c2e-5a8f-4f21-9a43-1f2d3e4c5b6a',
  name: 'Initials',
  category: 'Initials',
  picture: { key: 'ef'.repeat(32) as BlobKey, type: 'png', width: 100, height: 100 },
  natural: { width: 72, height: 72 },
  signing: 'initials',
  createdAt: 3,
});
const STAMP = record({ id: 'custom-2b7c3c2e-5a8f-4f21-9a43-1f2d3e4c5b6a', signing: undefined });

let send: ReturnType<typeof vi.fn<PdfCustomStampsHome['send']>>;

function signTool({
  inHand = 'select',
  home = { ownerId: 'ada', keeps: 'livedoc', send },
  offered = true,
  fields = [],
}: {
  inHand?: PdfPageTool;
  home?: PdfCustomStampsHome | null;
  offered?: boolean;
  fields?: readonly PageField[] | Error;
} = {}) {
  const doc = PdfLiveChanges.load();
  const ready = {
    pages: PAGES,
    storedPages: PAGES.map(({ name }) => name),
    storedFile: 'ab'.repeat(32) as BlobKey,
    binding: { doc } as never,
    undo: { step: <Made,>(_: unknown, made: () => Made) => made() } as never,
  };
  const pickTool = vi.fn();
  const onProblem = vi.fn();
  const hook = renderHook(
    (props: { inHand: PdfPageTool }) =>
      usePdfSignTool({
        ready,
        author: 'Ada Lovelace',
        authorKey: 'k-ada',
        offered,
        inHand: props.inHand,
        pickTool,
        onProblem,
        home,
        engine: {
          fields: vi.fn(async () => {
            if (fields instanceof Error) throw fields;
            return fields;
          }),
        },
      }),
    { initialProps: { inHand } },
  );
  const run = (id: string) => act(() => hook.result.current.actions[id]!.run());
  return { hook, run, doc, pickTool, onProblem };
}

beforeEach(() => {
  vi.mocked(track).mockClear();
  vi.mocked(debugLog).mockClear();
  send = vi.fn<PdfCustomStampsHome['send']>(async () => {});
  api.apiListCustomStamps.mockResolvedValue([SIGNATURE, INITIALS, STAMP]);
  kept.readKept.mockResolvedValue(BYTES);
  URL.createObjectURL = vi.fn(() => 'blob:signature');
  URL.revokeObjectURL = vi.fn();
});

afterEach(() => {
  localStorage.clear();
  resetSignPick();
  resetCustomStamps();
  resetStampPictureUrls();
});

describe('the Sign control', () => {
  it('offers nothing while signing is not offered, or without file storage', () => {
    expect(signTool({ offered: false }).hook.result.current.actions).toEqual({});
    expect(signTool({ home: null }).hook.result.current.choices).toEqual({});
  });

  it('holds their kept signatures, then initials, then Add signature… and Add initials…', async () => {
    const { hook } = signTool();
    await vi.waitFor(() =>
      expect(hook.result.current.choices[SIGN_TOOLS]!.grid!.sections).toEqual([
        { label: 'Signatures', count: 1 },
        { label: 'Initials', count: 1 },
        { label: '', count: 3 },
      ]),
    );
    const grid = hook.result.current.choices[SIGN_TOOLS]!.grid!;
    expect(grid.cells.map((cell) => cell.id)).toEqual([
      signCell(SIGNATURE.id),
      signCell(INITIALS.id),
      SIGN_ADD_SIGNATURE,
      SIGN_ADD_INITIALS,
      SIGN_MANAGE,
    ]);
    expect(hook.result.current.actions[SIGN_TOOLS]!.label).toBe('Sign: Signature');
  });

  it('takes a kept one from its cell, the Sign tool in hand, and puts it down when pressed again', async () => {
    const { hook, run, pickTool } = signTool();
    await vi.waitFor(() =>
      expect(hook.result.current.actions[signCell(INITIALS.id)]).toBeDefined(),
    );
    run(signCell(INITIALS.id));
    expect(pickTool).toHaveBeenLastCalledWith('sign');
    hook.rerender({ inHand: 'sign' });
    expect(hook.result.current.actions[SIGN_TOOLS]!.label).toBe('Sign: Initials');
    run(SIGN_TOOLS);
    expect(pickTool).toHaveBeenLastCalledWith('select');
  });

  // signing.md "Drawn signatures": Manage signatures, from the grid; its Add signature… opens Add signature.
  it('opens Manage signatures with their kept ones, and Add signature from it', async () => {
    const { hook, run } = signTool();
    await vi.waitFor(() => expect(hook.result.current.actions[SIGN_MANAGE]).toBeDefined());
    run(SIGN_MANAGE);
    expect(hook.result.current.manageDialog).toMatchObject({ open: true, ownerId: 'ada' });
    expect(hook.result.current.manageDialog.kept).toEqual([SIGNATURE, INITIALS]);
    expect(track).toHaveBeenCalledWith('UI', 'Opened', 'PdfDocumentManageSignaturesDialog');
    act(() => hook.result.current.manageDialog.onAdd());
    expect(hook.result.current.manageDialog.open).toBe(false);
    expect(hook.result.current.dialog).toMatchObject({ open: true, kind: 'signature' });
  });

  it('opens Add signature when pressed with none kept', async () => {
    api.apiListCustomStamps.mockResolvedValue([]);
    const { hook, run } = signTool();
    await vi.waitFor(() => expect(hook.result.current.actions[SIGN_TOOLS]).toBeDefined());
    run(SIGN_TOOLS);
    expect(hook.result.current.dialog).toMatchObject({ open: true, kind: 'signature' });
    expect(track).toHaveBeenCalledWith('UI', 'Opened', 'PdfDocumentSignatureDialog');
  });

  // keyboard-shortcuts.md "Tools": G takes the Sign tool, or with none kept opens Add signature.
  it('is taken by G holding the signature it shows, never put down by it', async () => {
    const { hook, pickTool } = signTool({ inHand: 'sign' });
    await vi.waitFor(() =>
      expect(hook.result.current.actions[SIGN_TOOLS]!.label).toBe('Sign: Signature'),
    );
    let taken = false;
    act(() => void (taken = hook.result.current.takeByKey()));
    expect(taken).toBe(true);
    expect(pickTool).toHaveBeenLastCalledWith('sign');
  });

  it('opens Add signature by G with none kept, and takes nothing by G where signing is not offered', async () => {
    api.apiListCustomStamps.mockResolvedValue([]);
    const { hook } = signTool();
    await vi.waitFor(() => expect(hook.result.current.actions[SIGN_TOOLS]).toBeDefined());
    act(() => void hook.result.current.takeByKey());
    expect(hook.result.current.dialog).toMatchObject({ open: true, kind: 'signature' });
    expect(signTool({ home: null }).hook.result.current.takeByKey()).toBe(false);
  });

  it('opens its dialog from Insert > Signature and the grid, by kind', async () => {
    const { hook, run } = signTool();
    await vi.waitFor(() => expect(hook.result.current.actions[SIGN_INITIALS]).toBeDefined());
    run(SIGN_INITIALS);
    expect(hook.result.current.dialog).toMatchObject({ open: true, kind: 'initials' });
    act(() => hook.result.current.dialog.onClose());
    run(SIGN_DRAWN_SIGNATURE);
    expect(hook.result.current.dialog).toMatchObject({ open: true, kind: 'signature' });
    act(() => hook.result.current.dialog.onClose());
    run(SIGN_ADD_INITIALS);
    expect(hook.result.current.dialog.kind).toBe('initials');
  });
});

describe('placing a drawn signature', () => {
  it('gives the pages a press only with the Sign tool in hand', async () => {
    const { hook } = signTool();
    await vi.waitFor(() => expect(hook.result.current.actions[SIGN_TOOLS]).toBeDefined());
    expect(hook.result.current.stamping).toBeNull();
    hook.rerender({ inHand: 'sign' });
    expect(hook.result.current.stamping).not.toBeNull();
  });

  it('places a kept one at its natural size, its picture sent first, counted as Kept, the tool kept', async () => {
    const { hook, doc, pickTool, onProblem } = signTool({ inHand: 'sign' });
    await vi.waitFor(() => expect(hook.result.current.stamping).not.toBeNull());
    let placed: Promise<string | null> = Promise.resolve(null);
    act(
      () =>
        void (placed = hook.result.current.stamping!.onStamp(
          0,
          { x: 306, y: 396 },
          PageReading.of(LETTER, 0),
        )),
    );
    await vi.waitFor(() => expect(PdfLiveChanges.marks(doc)).toHaveLength(1));
    // accessibility.md "Keyboard alone": the press answers the mark it made.
    await expect(placed).resolves.toBe(PdfLiveChanges.marks(doc)[0]!.id);
    expect(send).toHaveBeenCalledWith(SIGNATURE.picture.key, BYTES);
    expect(PdfLiveChanges.marks(doc)[0]).toMatchObject({
      stamp: SIGNATURE.id,
      signing: 'signature',
      lines: ['Signature'],
      rect: [216, 366, 396, 426],
    });
    expect(track).toHaveBeenCalledWith('Pdf', 'Added', 'Signature.Kept');
    expect(debugLog).toHaveBeenCalledWith('[pdf] signature-placed way=kept field=false');
    expect(pickTool).not.toHaveBeenCalledWith('select');
    expect(onProblem).toHaveBeenLastCalledWith(null);
  });

  it('fits one pressed inside a signature field to its box, and logs so', async () => {
    const field = { name: 'sign', type: 'signature', rect: [100, 100, 400, 200], hidden: false };
    const { hook, doc } = signTool({ inHand: 'sign', fields: [field as unknown as PageField] });
    await vi.waitFor(() => expect(hook.result.current.stamping).not.toBeNull());
    act(
      () =>
        void hook.result.current.stamping!.onStamp(
          0,
          { x: 150, y: 150 },
          PageReading.of(LETTER, 0),
        ),
    );
    await vi.waitFor(() => expect(PdfLiveChanges.marks(doc)).toHaveLength(1));
    expect(PdfLiveChanges.marks(doc)[0]).toMatchObject({ rect: [100, 100, 400, 200] });
    expect(debugLog).toHaveBeenCalledWith('[pdf] signature-placed way=kept field=true');
  });

  it('places as on the page where the page’s fields cannot be read', async () => {
    const { hook, doc } = signTool({ inHand: 'sign', fields: new Error('worker gone') });
    await vi.waitFor(() => expect(hook.result.current.stamping).not.toBeNull());
    act(
      () =>
        void hook.result.current.stamping!.onStamp(
          0,
          { x: 306, y: 396 },
          PageReading.of(LETTER, 0),
        ),
    );
    await vi.waitFor(() => expect(PdfLiveChanges.marks(doc)).toHaveLength(1));
    expect(PdfLiveChanges.marks(doc)[0]).toMatchObject({ rect: [216, 366, 396, 426] });
    expect(debugLog).toHaveBeenCalledWith(
      expect.stringMatching(/^\[pdf\] form-fields-failed reason=/),
    );
  });

  it('places one not kept once, from its bytes, counted by its way, then Select in hand', async () => {
    api.apiListCustomStamps.mockResolvedValue([]);
    const { hook, doc, pickTool } = signTool();
    await vi.waitFor(() => expect(hook.result.current.actions[SIGN_TOOLS]).toBeDefined());
    const once = record({ id: 'custom-3b7c3c2e-5a8f-4f21-9a43-1f2d3e4c5b6a' });
    act(() => hook.result.current.dialog.onMade({ stamp: once, bytes: BYTES, way: 'typed' }));
    expect(pickTool).toHaveBeenLastCalledWith('sign');
    hook.rerender({ inHand: 'sign' });
    act(
      () =>
        void hook.result.current.stamping!.onStamp(
          0,
          { x: 306, y: 396 },
          PageReading.of(LETTER, 0),
        ),
    );
    await vi.waitFor(() => expect(PdfLiveChanges.marks(doc)).toHaveLength(1));
    expect(kept.readKept).not.toHaveBeenCalled();
    expect(track).toHaveBeenCalledWith('Pdf', 'Added', 'Signature.Typed');
    expect(pickTool).toHaveBeenLastCalledWith('select');
  });

  it('lets one not kept go when another tool is taken, nothing placed', async () => {
    api.apiListCustomStamps.mockResolvedValue([]);
    const { hook } = signTool();
    await vi.waitFor(() => expect(hook.result.current.actions[SIGN_TOOLS]).toBeDefined());
    const once = record({ id: 'custom-3b7c3c2e-5a8f-4f21-9a43-1f2d3e4c5b6a' });
    act(() => hook.result.current.dialog.onMade({ stamp: once, bytes: BYTES, way: 'drawn' }));
    hook.rerender({ inHand: 'sign' });
    expect(hook.result.current.actions[SIGN_TOOLS]!.label).toBe('Sign: Signature');
    hook.rerender({ inHand: 'drawing' });
    expect(hook.result.current.actions[SIGN_TOOLS]!.label).toBe('Sign');
    expect(debugLog).toHaveBeenCalledWith('[pdf] signature-let-go');
  });

  it('places nothing where its picture cannot be sent, and says so', async () => {
    send.mockRejectedValue(new TypeError('offline'));
    const { hook, doc, onProblem } = signTool({ inHand: 'sign' });
    await vi.waitFor(() => expect(hook.result.current.stamping).not.toBeNull());
    act(
      () =>
        void hook.result.current.stamping!.onStamp(
          0,
          { x: 306, y: 396 },
          PageReading.of(LETTER, 0),
        ),
    );
    await vi.waitFor(() => expect(onProblem).toHaveBeenLastCalledWith(SIGNATURE_COPY.not_placed));
    expect(PdfLiveChanges.marks(doc)).toEqual([]);
  });
});
