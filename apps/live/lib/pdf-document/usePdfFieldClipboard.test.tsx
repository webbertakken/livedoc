// @vitest-environment jsdom
// building-fields.md "Arranging fields": Copy and paste. Fields built selected are copied and cut by Edit and ⌘C or ⌘X;
// pasted, each lands on the page in view as objects land, its own field, building on and the fields selected.
import { act, renderHook, waitFor } from '@testing-library/react';
import { useState, type KeyboardEvent } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  ObjectClipboard,
  PageName,
  PDF_PASTE_OFFSET_PT,
  PdfLiveChanges,
  type PageInfo,
} from '@livedoc/pdf-documents';
import { debugLog } from '@/lib/debug-log';
import { track } from '@/lib/telemetry';
import { PdfClipboard, type SystemClipboard } from './pdf-clipboard';
import { COPY, CUT, INSERT_FIELD, PASTE, PREPARE_FIELDS } from './pdf-menus';
import { usePdfFieldBuilding } from './usePdfFieldBuilding';
import { FIELDS_NOT_PASTED, usePdfFieldClipboard } from './usePdfFieldClipboard';
import { usePdfPaste } from './usePdfPaste';

vi.mock('@/lib/telemetry', () => ({ track: vi.fn() }));
vi.mock('@/lib/debug-log', () => ({ debugLog: vi.fn() }));
afterEach(() => {
  PdfClipboard.forget();
  vi.clearAllMocks();
});

const PAGES = [
  { name: PageName.ofObject(4), width: 612, height: 792, rotation: 0, label: null },
  { name: PageName.ofObject(9), width: 612, height: 792, rotation: 0, label: null },
] satisfies PageInfo[];
const RECT = [72, 600, 216, 622] as const;

function clipboardOf(): SystemClipboard & { text: () => string | null } {
  let text: string | null = null;
  return {
    write: async (made) => {
      text = await made;
    },
    read: async () => text,
    text: () => text,
  };
}

function setUp({ editing = true } = {}) {
  const doc = PdfLiveChanges.load();
  const steps: string[] = [];
  const clipboard = clipboardOf();
  const onProblem = vi.fn();
  const engine = { pageMatrix: async () => [1, 0, 0, -1, 0, 792] as const };
  const view = renderHook(
    (props: { page: number }) => {
      const [on, setOn] = useState(false);
      const building = usePdfFieldBuilding({
        live: {
          doc,
          pages: PAGES,
          undo: {
            step: (place, act) => {
              steps.push(place.page);
              return act();
            },
          },
        },
        offered: editing,
        on,
        setOn,
        fileFields: [],
      });
      const fields = usePdfFieldClipboard({
        live: { engine, pages: PAGES },
        target: building.clip,
        tab: 'tab-1',
        page: props.page,
        editing,
        onProblem,
        clipboard,
      });
      const paste = usePdfPaste({
        landing: { objects: null, marks: null, boxes: null, fields: fields.land },
        pagesElement: document.body,
        onProblem,
        clipboard,
      });
      return { building, fields, paste };
    },
    { initialProps: { page: 0 } },
  );
  const built = () => [...PdfLiveChanges.builtFields(doc).values()];
  const make = () => {
    act(() => view.result.current.building.actions[INSERT_FIELD.text]!.run());
    act(() => view.result.current.building.building!.onMake(0, RECT));
    act(() => view.result.current.building.building!.onSelect(null));
    const [id] = PdfLiveChanges.builtFields(doc).keys();
    act(() => view.result.current.building.building!.onSelect(id!));
  };
  const paste = async () => {
    await act(async () => view.result.current.paste[PASTE]!.run());
    await act(async () => new Promise((resolve) => setTimeout(resolve, 0)));
  };
  return { doc, view, built, make, paste, steps, clipboard, onProblem };
}

const key = (letter: string): KeyboardEvent<HTMLElement> =>
  ({
    key: letter,
    metaKey: true,
    ctrlKey: false,
    altKey: false,
    shiftKey: false,
    target: document.body,
    preventDefault: () => {},
  }) as unknown as KeyboardEvent<HTMLElement>;

describe('usePdfFieldClipboard', () => {
  it('offers Copy and Cut only with fields built selected', () => {
    const { view, make } = setUp();
    expect(view.result.current.fields.actions).toEqual({});
    make();
    expect(Object.keys(view.result.current.fields.actions).toSorted()).toEqual([COPY, CUT]);
  });

  it('copies what is selected as it stands, and pastes a step on as its own field, selected', async () => {
    const { view, built, make, paste, steps, clipboard } = setUp();
    make();
    act(() => view.result.current.fields.actions[COPY]!.run());
    await waitFor(() => expect(clipboard.text()).not.toBeNull());
    const read = ObjectClipboard.read(clipboard.text());
    expect(read?.kind === 'clip' && read.clip.fields.map(({ name }) => name)).toEqual(['Text 1']);
    expect(track).toHaveBeenCalledWith('Pdf', 'Copied', 'Fields');
    expect(debugLog).toHaveBeenCalledWith('[pdf] built-fields-clipped count=1 cut=no');

    const before = steps.length;
    await paste();
    expect(steps).toHaveLength(before + 1);
    const pasted = built().find(({ name }) => name === 'Text 2');
    const step = PDF_PASTE_OFFSET_PT;
    expect(pasted?.rect).toEqual([72 + step, 600 - step, 216 + step, 622 - step]);
    expect(view.result.current.building.building?.picked).toHaveLength(1);
    expect(track).toHaveBeenCalledWith('Pdf', 'Added', 'FieldsPasted');
    expect(debugLog).toHaveBeenCalledWith('[pdf] built-fields-pasted page=1 count=1');
  });

  it('cuts by ⌘X, and pastes in the same place on another page', async () => {
    const { view, built, make, paste } = setUp();
    make();
    act(() => {
      expect(view.result.current.fields.onKey(key('x'))).toBe(true);
    });
    expect(built()).toEqual([]);
    view.rerender({ page: 1 });
    await paste();
    expect(built()).toEqual([
      expect.objectContaining({ name: 'Text 1', page: PAGES[1]!.name, rect: RECT }),
    ]);
  });

  it('leaves ⌘C alone with nothing selected', () => {
    const { view } = setUp();
    expect(view.result.current.fields.onKey(key('c'))).toBe(false);
  });

  it('turns building on for a paste outside it', async () => {
    const { view, make, paste } = setUp();
    make();
    act(() => view.result.current.fields.actions[COPY]!.run());
    act(() => view.result.current.building.actions[PREPARE_FIELDS]!.run());
    expect(view.result.current.building.building).toBeNull();
    await paste();
    expect(view.result.current.building.building?.picked).toHaveLength(1);
  });

  it('says a paste that is not written', async () => {
    const { view, make, paste, onProblem } = setUp();
    make();
    act(() => view.result.current.fields.actions[COPY]!.run());
    view.rerender({ page: 7 });
    await paste();
    expect(onProblem).toHaveBeenCalledWith(FIELDS_NOT_PASTED);
    expect(debugLog).toHaveBeenCalledWith('[pdf] built-fields-paste-refused reason=failed');
  });
});
