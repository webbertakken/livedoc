// @vitest-environment jsdom
// docs/specs/034-text-documents/page-layout.md "Watermark": the document's watermark read live (anyone's change, an
// undo), set by an Editor as one undo step, counted only when it changed; a picture brought becomes the watermark at 100%,
// faded, fitted to the text area, brought by the picker where images are stored, else the file chooser.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, renderHook } from '@testing-library/react';
import { EditorState } from 'prosemirror-state';
import { EditorView } from 'prosemirror-view';
import { ySyncPlugin } from 'y-prosemirror';
import type * as Y from 'yjs';
import { TextDocumentState, Watermarks } from '@livedoc/text-documents';
import type { ImageStorage } from '@/lib/image-storage';
import type { Bringing } from './useTextDocumentPictures';
import { track } from '@/lib/telemetry';
import { textDocumentSchema as schema } from '@/lib/text-document/text-document-schema';
import { textDocumentUndoPlugins } from '@/lib/text-document/text-document-undo';
import { useTextDocumentWatermark } from './useTextDocumentWatermark';

vi.mock('@/lib/debug-log', () => ({ debugLog: vi.fn() }));
vi.mock('@/lib/telemetry', () => ({ track: vi.fn() }));

let doc: Y.Doc;
let view: EditorView;

beforeEach(async () => {
  doc = TextDocumentState.load();
  view = new EditorView(document.body.appendChild(document.createElement('div')), {
    state: EditorState.create({
      schema,
      plugins: [ySyncPlugin(TextDocumentState.body(doc)), ...textDocumentUndoPlugins()],
    }),
  });
  await new Promise((resolve) => setTimeout(resolve, 0));
});

afterEach(() => {
  view.destroy();
  vi.mocked(track).mockClear();
});

const gallery = { gallery: vi.fn(async () => null), release: vi.fn() };
const bringer = (storage: ImageStorage = 'ready') => ({
  chooseFile: vi.fn<(bringing: Bringing) => void>(),
  openPicker: vi.fn<(tab: string, bringing: Bringing) => void>(),
  storage,
});

const hook = (writes = true, bring = bringer()) =>
  renderHook(() =>
    useTextDocumentWatermark({
      view,
      liveDoc: { current: doc },
      ready: true,
      writes,
      format: 'odf',
      gallery,
      bring,
    }),
  );

describe('useTextDocumentWatermark', () => {
  it("reads another person's change, and sets one counted once", () => {
    const { result } = hook();
    expect(result.current.watermark).toBeUndefined();
    act(() => TextDocumentState.setWatermark(doc, Watermarks.text('PEER')));
    expect(result.current.watermark).toEqual(Watermarks.text('PEER'));
    act(() => result.current.apply(Watermarks.text('DRAFT')));
    expect(result.current.watermark).toEqual(Watermarks.text('DRAFT'));
    expect(track).toHaveBeenCalledWith('Tab', 'Changed', 'TextDocumentWatermark');
    act(() => result.current.apply(Watermarks.text('DRAFT')));
    expect(track).toHaveBeenCalledTimes(1);
  });

  it('changes nothing for a session that does not write', () => {
    const { result } = hook(false);
    act(() => result.current.apply(Watermarks.text('DRAFT')));
    expect(TextDocumentState.watermark(doc)).toBeUndefined();
  });

  it('makes a picture brought the watermark at 100%, faded, fitted to the text area', () => {
    const bring = bringer();
    const { result } = hook(true, bring);
    act(() => result.current.selectImage());
    expect(bring.openPicker).toHaveBeenCalledWith('upload', expect.anything());
    const bringing = bring.openPicker.mock.calls[0]![1];
    const placed = bringing.put({
      key: 'k',
      pixels: { width: 1248, height: 96 },
      size: { width: 0, height: 0 },
    })(view.state, view.dispatch);
    expect(placed).toBe(true);
    const { setup } = TextDocumentState.section(doc, 'odf');
    const textWidth = setup.width - setup.margins.left - setup.margins.right;
    expect(TextDocumentState.watermark(doc)).toEqual({
      kind: 'image',
      media: 'k',
      width: textWidth,
      height: Math.round(72 * (textWidth / 936) * 100) / 100,
      scale: 1,
      faded: true,
    });
  });

  it('brings the picture by the file chooser without image storage, and not at all for a session that does not write', () => {
    const bring = bringer('unavailable');
    hook(true, bring).result.current.selectImage();
    expect(bring.chooseFile).toHaveBeenCalledOnce();
    const none = bringer();
    hook(false, none).result.current.selectImage();
    expect(none.openPicker).not.toHaveBeenCalled();
  });
});
