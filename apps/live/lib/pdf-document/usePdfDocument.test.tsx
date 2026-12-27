// @vitest-environment jsdom
// docs/specs/035-pdf-documents/opening.md "While it opens", "Refusals"; live-editing-and-storage.md "The layout": the
// state names its stored file, that file is fetched and opened, and only then are the live changes loaded and bound;
// "A change carried across a replacement": what the room had not confirmed is made again on the new stored file.
import { act, renderHook, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { BlobKey } from '@livedoc/document';
import {
  Mark,
  PageName,
  PdfChange,
  PdfChangeset,
  PdfLiveChanges,
  PdfPermissions,
  type FileMark,
  type PageInfo,
  type PdfOpened,
  type UnconfirmedChange,
} from '@livedoc/pdf-documents';
import { plainDocument } from '@livedoc/pdf-documents/testing';
import { ApiError } from '@/lib/api/core';
import { debugLog } from '@/lib/debug-log';
import { track } from '@/lib/telemetry';
import type { PdfEngineClient, PdfEngineStop } from './pdf-engine-client';
import type { LiveTabStop } from '@/lib/live-tab/live-tab-room-types';
import { unboundPdfLiveChanges, type BindPdfLiveChanges } from './pdf-live-binding';
import { PdfPasswordHandoff } from './pdf-password-handoff';
import { pdfDocumentDeps, type PdfDocumentDeps } from './pdf-document-deps';
import { usePdfDocument } from './usePdfDocument';

vi.mock('@/lib/telemetry', () => ({ track: vi.fn() }));
vi.mock('@/lib/debug-log', () => ({ debugLog: vi.fn() }));
const logged = () => vi.mocked(debugLog).mock.calls.map(([line]) => line);
const opensOf = (fields: boolean) =>
  vi
    .mocked(track)
    .mock.calls.filter(
      ([, action, type]) => action === 'Opened' && String(type).startsWith('Fields.') === fields,
    );
// How each open came out; and, fields.md "Telemetry and observability", the form of each opened.
const opens = () => opensOf(false);
const forms = () => opensOf(true);

const KEY = 'ab'.repeat(32) as BlobKey;
const scope = { ownerId: 'ada', documentId: 'D', tabId: 't1', shareCode: null };
const PAGES: readonly PageInfo[] = [
  { name: PageName.ofObject(3), width: 612, height: 792, rotation: 0, label: null },
];
const read = () => ({
  update: PdfLiveChanges.merge([]),
  stateVector: new Uint8Array(),
  storedFile: KEY,
});

function engineThat(opens: PdfOpened, unlocks: PdfOpened[] = []) {
  let stop: (reason: PdfEngineStop) => void = () => {};
  const engine = {
    open: vi.fn(async () => opens),
    unlock: vi.fn(async () => unlocks.shift()!),
    repaired: vi.fn(async () => false),
    conformanceClaims: vi.fn(async (): Promise<readonly string[]> => []),
    pageLabels: vi.fn(async () => []),
    drawPage: vi.fn(async () => null),
    selectText: vi.fn(async () => null),
    fileMarks: vi.fn(async () => []),
    fileThreads: vi.fn(async () => []),
    arrangePages: vi.fn(async () => (opens.ok ? opens.pages : null)),
    bake: vi.fn(),
    close: vi.fn(),
    terminate: vi.fn(),
    stopped: false,
  } as unknown as PdfEngineClient;
  const startEngine: PdfDocumentDeps['startEngine'] = (onStopped) => {
    stop = onStopped;
    return engine;
  };
  return { engine, startEngine, stop: (reason: PdfEngineStop) => stop(reason) };
}

function opening(
  over: Partial<PdfDocumentDeps> & {
    opens?: PdfOpened;
    unlocks?: PdfOpened[];
    bind?: BindPdfLiveChanges;
  } = {},
) {
  const made = engineThat(
    over.opens ?? { ok: true, pages: PAGES, document: plainDocument },
    over.unlocks,
  );
  const deps: PdfDocumentDeps = pdfDocumentDeps(
    {
      loadState: over.loadState ?? vi.fn(async () => read()),
      readBlob: over.readBlob ?? vi.fn(async () => new Uint8Array([37, 80, 68, 70])),
    },
    over.startEngine ?? made.startEngine,
  );
  const bind = vi.fn(over.bind ?? unboundPdfLiveChanges);
  const hook = renderHook(({ attempt }) => usePdfDocument(scope, bind, attempt, deps), {
    initialProps: { attempt: 0 },
  });
  return { ...made, deps, bind, hook };
}

const phase = (o: ReturnType<typeof opening>) => o.hook.result.current.phase;

const readyOf = (o: ReturnType<typeof opening>) => {
  const open = o.hook.result.current;
  if (open.phase !== 'ready') throw new Error(`not ready: ${open.phase}`);
  return open;
};

const OTHER = 'cd'.repeat(32) as BlobKey;
const highlight = (id: string, page: PageName = PAGES[0]!.name) =>
  Mark.highlight({
    id,
    page,
    quads: [[72, 720, 172, 720, 72, 700, 172, 700]],
    text: 'The quick',
    colour: '#fdf1a9',
    opacity: 1,
    author: 'Ada',
    createdAt: 1_795_000_000_000,
  })!;
const madeHere = (id: string, page?: PageName): UnconfirmedChange => ({
  root: 'marks',
  id,
  held: null,
  made: highlight(id, page),
});
const marksOf = (o: ReturnType<typeof opening>) =>
  PdfLiveChanges.marks(readyOf(o).binding.doc).map((mark) => mark.id);

/**
 * A binding whose refusals and moves the test fires, counting what was discarded and closed. `carried`: what each
 * binding holds unconfirmed, and what a local copy left behind on another stored file held, by the order they bind.
 */
function refusable(
  carried: { unconfirmed?: UnconfirmedChange[]; left?: UnconfirmedChange[] }[] = [],
) {
  const made: { refuse: (why: LiveTabStop) => void; move: () => void }[] = [];
  const discard = vi.fn(async () => {});
  const close = vi.fn();
  const unconfirmed = vi.fn((at: number) => carried[at]?.unconfirmed ?? []);
  const bind: BindPdfLiveChanges = async (state) => {
    const at = made.length;
    const listeners = new Set<(why: LiveTabStop) => void>();
    const movers = new Set<() => void>();
    made.push({
      refuse: (refusal) => [...listeners].forEach((listener) => listener(refusal)),
      move: () => [...movers].forEach((listener) => listener()),
    });
    return {
      ...(await unboundPdfLiveChanges(state)),
      discard,
      close,
      unconfirmed: () => unconfirmed(at),
      left: carried[at]?.left ?? [],
      onRefused: (listener) => {
        listeners.add(listener);
        return () => listeners.delete(listener);
      },
      onMoved: (listener) => {
        movers.add(listener);
        return () => movers.delete(listener);
      },
    };
  };
  return { bind, made, discard, close, unconfirmed };
}

describe('usePdfDocument', () => {
  it('reads the state, fetches the file it names, opens it, then binds the live changes', async () => {
    const o = opening();
    expect(phase(o)).toBe('opening');
    await waitFor(() => expect(phase(o)).toBe('ready'));
    const open = o.hook.result.current;
    if (open.phase !== 'ready') throw new Error('not ready');
    expect(open.pages).toEqual(PAGES);
    expect([open.storedFile, open.bytes]).toEqual([KEY, 4]);
    expect(o.deps.readBlob).toHaveBeenCalledWith(scope, KEY);
    // No live change is loaded until the engine has opened the file.
    expect(o.bind.mock.invocationCallOrder[0]).toBeGreaterThan(
      vi.mocked(o.engine.open).mock.invocationCallOrder[0]!,
    );
    o.hook.unmount();
    expect(o.engine.terminate).toHaveBeenCalled();
  });

  // building-fields.md "The field tools": the fields built are written into the file shown, which has a form then.
  it('shows the fields built in the file the pages show, and the form they make', async () => {
    const o = opening();
    await waitFor(() => expect(phase(o)).toBe('ready'));
    expect(readyOf(o).form).toBe('none');
    const { doc } = readyOf(o).binding;
    const field = {
      type: 'text',
      name: 'Text 1',
      page: PAGES[0]!.name,
      rect: [72, 700, 216, 722],
      added: 1,
    } as const;
    act(() => {
      PdfChangeset.apply(doc, [PdfChange.builtField('n:one', field)]);
    });
    await waitFor(() => expect(readyOf(o).form).toBe('fields'));
    expect(vi.mocked(o.engine.arrangePages).mock.calls.at(-1)![2]).toEqual({
      inserted: [],
      replaced: new Map(),
      builtFields: new Map([['n:one', field]]),
      fileFields: new Map(),
      fileFieldsRemoved: new Set(),
      tabs: new Map(),
      calculationOrder: null,
    });
    const drawer = readyOf(o).drawer;
    act(() => {
      PdfChangeset.apply(doc, [PdfChange.removeBuiltField('n:one')]);
    });
    await waitFor(() => expect(readyOf(o).form).toBe('none'));
    expect(readyOf(o).drawer).not.toBe(drawer);
    expect(o.engine.arrangePages).toHaveBeenCalledTimes(2);
  });

  // building-fields.md "A field of the file": a change to a file's field is handed to the engine, written onto it in
  // the file shown, and the pages drawn again so it is read back.
  it('hands a file’s field changed to the pages shown', async () => {
    const o = opening();
    await waitFor(() => expect(phase(o)).toBe('ready'));
    const { doc } = readyOf(o).binding;
    const drawer = readyOf(o).drawer;
    act(() => {
      PdfChangeset.apply(doc, [PdfChange.changeFileField('o:4', { readOnly: true }, false)!]);
    });
    await waitFor(() => expect(readyOf(o).drawer).not.toBe(drawer));
    expect(vi.mocked(o.engine.arrangePages).mock.calls.at(-1)![2]).toMatchObject({
      fileFields: new Map([['o:4', { readOnly: true }]]),
    });
  });

  // building-fields.md "Tab order and calculation order": a page's tab order set is handed to the engine, the pages
  // drawn again so their fields are read in it.
  it('hands a page’s tab order set to the pages shown', async () => {
    const o = opening();
    await waitFor(() => expect(phase(o)).toBe('ready'));
    const { doc } = readyOf(o).binding;
    const drawer = readyOf(o).drawer;
    act(() => {
      PdfChangeset.apply(doc, [PdfChange.setPageTabs(PAGES[0]!.name, null, 'rows')!]);
    });
    await waitFor(() => expect(readyOf(o).drawer).not.toBe(drawer));
    expect(vi.mocked(o.engine.arrangePages).mock.calls.at(-1)![2]).toMatchObject({
      tabs: new Map([[PAGES[0]!.name, 'rows']]),
    });
  });

  // building-fields.md "Tab order and calculation order": the calculation order set is handed to the engine, which
  // reckons the values shown in it.
  it('hands the calculation order set to the pages shown', async () => {
    const o = opening();
    await waitFor(() => expect(phase(o)).toBe('ready'));
    const { doc } = readyOf(o).binding;
    const drawer = readyOf(o).drawer;
    act(() => {
      PdfChangeset.apply(doc, [PdfChange.setCalculationOrder(null, ['Sub', 'Total'])!]);
    });
    await waitFor(() => expect(readyOf(o).drawer).not.toBe(drawer));
    expect(vi.mocked(o.engine.arrangePages).mock.calls.at(-1)![2]).toMatchObject({
      calculationOrder: ['Sub', 'Total'],
    });
  });

  it.each([
    [{ ok: false, refusal: 'pdf_damaged' }, 'pdf_damaged'],
    [{ ok: false, refusal: 'pdf_certificate_protected' }, 'pdf_certificate_protected'],
  ] as const)('shows the engine’s refusal %j by name, the file still held', async (opens, name) => {
    const o = opening({ opens });
    await waitFor(() => expect(phase(o)).toBe('refused'));
    expect(o.hook.result.current).toEqual({ phase: 'refused', refusal: name, storedFile: KEY });
    expect(o.bind).not.toHaveBeenCalled();
  });

  it.each(['blob_missing', 'files_unavailable'] as const)(
    'names bytes that cannot be read as %s, with nothing to download',
    async (code) => {
      const o = opening({
        readBlob: async () => {
          throw new ApiError('file read', 404, code);
        },
      });
      await waitFor(() => expect(phase(o)).toBe('refused'));
      expect(o.hook.result.current).toEqual({ phase: 'refused', refusal: code, storedFile: null });
    },
  );

  // opening.md "Passwords": an open password is asked on the pages' place, never a refusal; the engine holds the file
  // while it waits, a wrong password leaves it waiting, and no live change is loaded until the file is open.
  describe('a file with an open password', () => {
    const ASKS = { ok: false, needsPassword: true } as const;
    const WRONG = { ok: false, needsPassword: true, wrong: true } as const;
    const OPENS = {
      ok: true,
      pages: PAGES,
      document: { ...plainDocument, encrypted: true },
    } as const;

    const lockedOf = (o: ReturnType<typeof opening>) => {
      const open = o.hook.result.current;
      if (open.phase !== 'locked') throw new Error(`not locked: ${open.phase}`);
      return open;
    };

    it('asks for the password, the file held and nothing bound', async () => {
      const o = opening({ opens: ASKS });
      await waitFor(() => expect(phase(o)).toBe('locked'));
      expect(lockedOf(o)).toMatchObject({ storedFile: KEY, tries: 0 });
      expect(o.bind).not.toHaveBeenCalled();
      expect(logged()).toContain('[pdf] password-asked tab=t1');
      expect(opens()).toEqual([]);
    });

    it('says a wrong password, then opens with the right one, never logging either', async () => {
      const o = opening({ opens: ASKS, unlocks: [WRONG, OPENS] });
      await waitFor(() => expect(phase(o)).toBe('locked'));
      await act(() => lockedOf(o).unlock('swordfish'));
      expect(lockedOf(o).tries).toBe(1);
      expect(logged()).toContain('[pdf] password-wrong tab=t1');
      expect(o.bind).not.toHaveBeenCalled();
      await act(() => lockedOf(o).unlock('open sesame'));
      await waitFor(() => expect(phase(o)).toBe('ready'));
      expect(vi.mocked(o.engine.unlock).mock.calls).toEqual([['swordfish'], ['open sesame']]);
      expect(readyOf(o).protected).toBe(true);
      expect(opens()).toEqual([['Pdf', 'Opened', 'PasswordGiven']]);
      expect(logged().join('\n')).not.toMatch(/swordfish|sesame/);
    });

    it('shows a refusal the engine names on the password', async () => {
      const o = opening({ opens: ASKS, unlocks: [{ ok: false, refusal: 'pdf_damaged' }] });
      await waitFor(() => expect(phase(o)).toBe('locked'));
      await act(() => lockedOf(o).unlock('open sesame'));
      expect(o.hook.result.current).toEqual({
        phase: 'refused',
        refusal: 'pdf_damaged',
        storedFile: KEY,
      });
      expect(opens()).toEqual([['Pdf', 'Opened', 'Refused.Damaged']]);
    });

    // redaction-and-protection.md "Writing it": the person who set the open password is not asked it again.
    it('opens with a password handed for the file, never asking, and takes it once', async () => {
      PdfPasswordHandoff.give(KEY, 'set just now');
      const o = opening({ opens: ASKS, unlocks: [OPENS] });
      await waitFor(() => expect(phase(o)).toBe('ready'));
      expect(vi.mocked(o.engine.unlock).mock.calls).toEqual([['set just now']]);
      expect(logged()).toContain('[pdf] password-handed tab=t1');
      expect(logged()).not.toContain('[pdf] password-asked tab=t1');
      expect(PdfPasswordHandoff.take(KEY)).toBeNull();
    });

    it('asks as ever where the password handed does not open the file', async () => {
      PdfPasswordHandoff.give(KEY, 'not it');
      const o = opening({ opens: ASKS, unlocks: [WRONG] });
      await waitFor(() => expect(phase(o)).toBe('locked'));
      expect(lockedOf(o).tries).toBe(0);
    });

    it('shows nothing more once the surface has gone while a password was checked', async () => {
      const o = opening({ opens: ASKS, unlocks: [OPENS] });
      await waitFor(() => expect(phase(o)).toBe('locked'));
      const { unlock } = lockedOf(o);
      o.hook.unmount();
      await act(() => unlock('open sesame'));
      expect(o.bind).not.toHaveBeenCalled();
      expect(opens()).toEqual([]);
    });
  });

  // opening.md "Passwords": the permissions password lifts a file's limits for this person, given to the engine that
  // holds the file; a password that lifts less than every limit leaves them as they were.
  describe('a file whose permissions ask something', () => {
    const LIMITED = {
      ...plainDocument,
      encrypted: true,
      permissions: { ...PdfPermissions.all(), copy: false, changeContent: false },
    };
    const OPENS = { ok: true, pages: PAGES, document: LIMITED } as const;

    it('lifts the limits with the permissions password, the pages and binding kept', async () => {
      const lifted = {
        ok: true,
        pages: PAGES,
        document: { ...LIMITED, permissions: PdfPermissions.all() },
      } as const;
      const o = opening({ opens: OPENS, unlocks: [lifted] });
      await waitFor(() => expect(phase(o)).toBe('ready'));
      const before = readyOf(o);
      expect(before.permissions.copy).toBe(false);
      let answer = false;
      await act(async () => {
        answer = await before.liftLimits('owner');
      });
      expect(answer).toBe(true);
      const after = readyOf(o);
      expect(after.permissions).toEqual(PdfPermissions.all());
      expect([after.binding, after.engine, after.pages]).toEqual([
        before.binding,
        before.engine,
        before.pages,
      ]);
      expect(vi.mocked(o.engine.unlock)).toHaveBeenCalledWith('owner');
      expect(logged()).toContain('[pdf] limits-lifted tab=t1');
      expect(logged().join('\n')).not.toContain('owner');
    });

    it.each([
      ['a wrong password', { ok: false, needsPassword: true, wrong: true }],
      ['the open password, which lifts nothing', OPENS],
      ['an engine that stopped', { ok: false, refusal: 'pdf_stopped' }],
    ] as const)('keeps the limits for %s', async (_, answer) => {
      const o = opening({ opens: OPENS, unlocks: [answer] });
      await waitFor(() => expect(phase(o)).toBe('ready'));
      const before = readyOf(o);
      let lifted = true;
      await act(async () => {
        lifted = await before.liftLimits('swordfish');
      });
      expect(lifted).toBe(false);
      expect(readyOf(o).permissions).toEqual(LIMITED.permissions);
      expect(logged()).toContain('[pdf] limits-wrong tab=t1');
    });
  });

  // opening.md "Damaged files": whether the file was repaired is the writer's answer, asked once the first page shows.
  describe('a file the engine repaired', () => {
    const drawn = {
      width: 1,
      height: 1,
      rgba: new Uint8ClampedArray(4),
      toView: [1, 0, 0, 1, 0, 0],
    } as const;

    const drawFirst = async (o: ReturnType<typeof opening>) => {
      vi.mocked(o.engine.drawPage).mockResolvedValue(drawn);
      await act(async () => {
        await readyOf(o).drawer.draw(0, 1);
      });
    };

    it('is said repaired once its first page shows, and counted so after its read', async () => {
      const o = opening();
      vi.mocked(o.engine.repaired).mockResolvedValue(true);
      await waitFor(() => expect(phase(o)).toBe('ready'));
      expect(readyOf(o).repaired).toBe(false);
      expect(o.engine.repaired).not.toHaveBeenCalled();
      const binding = readyOf(o).binding;
      await drawFirst(o);
      await waitFor(() => expect(readyOf(o).repaired).toBe(true));
      expect(readyOf(o).binding).toBe(binding);
      expect(o.engine.repaired).toHaveBeenCalledTimes(1);
      expect(logged()).toContain('[pdf] repaired tab=t1');
      expect(opens()).toEqual([
        ['Pdf', 'Opened', 'Read'],
        ['Pdf', 'Opened', 'Repaired'],
      ]);
    });

    // saving.md "Conformance claims": read with whether the file was repaired, once the first page shows.
    it('is known to claim a conformance once its first page shows', async () => {
      const o = opening();
      vi.mocked(o.engine.conformanceClaims).mockResolvedValue(['PDF/A-2b']);
      await waitFor(() => expect(phase(o)).toBe('ready'));
      expect(readyOf(o).conformanceClaims).toEqual([]);
      expect(o.engine.conformanceClaims).not.toHaveBeenCalled();
      await drawFirst(o);
      await waitFor(() => expect(readyOf(o).conformanceClaims).toEqual(['PDF/A-2b']));
      expect(logged()).toContain('[pdf] conformance-claimed tab=t1 claims=1');
    });

    it('says nothing of a file read whole', async () => {
      const o = opening();
      await waitFor(() => expect(phase(o)).toBe('ready'));
      await drawFirst(o);
      await waitFor(() => expect(o.engine.repaired).toHaveBeenCalled());
      expect(readyOf(o).repaired).toBe(false);
      expect(logged()).not.toContain('[pdf] repaired tab=t1');
    });

    it('says nothing once the surface has gone', async () => {
      const o = opening();
      let answer: (repaired: boolean) => void = () => {};
      vi.mocked(o.engine.repaired).mockReturnValue(new Promise((resolve) => (answer = resolve)));
      await waitFor(() => expect(phase(o)).toBe('ready'));
      await drawFirst(o);
      await waitFor(() => expect(o.engine.repaired).toHaveBeenCalled());
      o.hook.unmount();
      await act(async () => answer(true));
      expect(logged()).not.toContain('[pdf] repaired tab=t1');
    });
  });

  // opening.md "Telemetry and observability": `Pdf · Opened` once per open, never again for a replaced stored file.
  it('counts each open once, read or refused', async () => {
    const o = opening();
    await waitFor(() => expect(phase(o)).toBe('ready'));
    expect(opens()).toEqual([['Pdf', 'Opened', 'Read']]);
    const refused = opening({ opens: { ok: false, refusal: 'pdf_newer' } });
    await waitFor(() => expect(phase(refused)).toBe('refused'));
    expect(opens()).toEqual([
      ['Pdf', 'Opened', 'Read'],
      ['Pdf', 'Opened', 'Refused.Newer'],
    ]);
    // The form, of the file read only: a refused file has none read.
    expect(forms()).toEqual([['Pdf', 'Opened', 'Fields.None']]);
  });

  it('says the tab is gone when it is no PDF tab of the document any more', async () => {
    const o = opening({
      loadState: async () => {
        throw new ApiError('PDF state', 404, 'pdf_not_found');
      },
    });
    await waitFor(() => expect(phase(o)).toBe('gone'));
  });

  it('fails, to be tried again, when the state, the bytes or the binding cannot be reached', async () => {
    const offline = async () => {
      throw new TypeError('network');
    };
    for (const over of [{ loadState: offline }, { readBlob: offline }, { bind: offline }]) {
      const o = opening(over);
      await waitFor(() => expect(phase(o)).toBe('failed'));
      o.hook.unmount();
    }
  });

  it('reads once more on a new attempt', async () => {
    const loadState = vi
      .fn<PdfDocumentDeps['loadState']>()
      .mockRejectedValueOnce(new TypeError('network'))
      .mockResolvedValue(read());
    const o = opening({ loadState });
    await waitFor(() => expect(phase(o)).toBe('failed'));
    o.hook.rerender({ attempt: 1 });
    expect(phase(o)).toBe('opening');
    await waitFor(() => expect(phase(o)).toBe('ready'));
  });

  // "After pdf_stopped the worker is ended": a worker that stops while a PDF is open says so in the pages' place.
  it('shows pdf_stopped when the engine’s worker stops', async () => {
    const o = opening();
    await waitFor(() => expect(phase(o)).toBe('ready'));
    o.stop('trap');
    await waitFor(() => expect(phase(o)).toBe('refused'));
    expect(o.hook.result.current).toMatchObject({ refusal: 'pdf_stopped', storedFile: KEY });
  });

  it('closes a binding that arrives after the surface has gone', async () => {
    const close = vi.fn();
    let release: () => void = () => {};
    const o = opening({
      bind: (state) =>
        new Promise((resolve) => {
          release = () =>
            void unboundPdfLiveChanges(state).then((bound) => resolve({ ...bound, close }));
        }),
    });
    await waitFor(() => expect(o.bind).toHaveBeenCalled());
    o.hook.unmount();
    release();
    await waitFor(() => expect(close).toHaveBeenCalled());
  });

  // live-editing-and-storage.md "Limits": a refused change is dropped; the live changes are read again, in place.
  it('drops a refused change: discards the binding and binds the state again, the pages staying', async () => {
    const live = refusable();
    const o = opening({ bind: live.bind });
    await waitFor(() => expect(phase(o)).toBe('ready'));
    const first = readyOf(o);
    const dropped = vi.fn();
    const stop = first.onDropped(dropped);
    act(() => live.made[0]!.refuse('level_too_low'));
    await waitFor(() => expect(dropped).toHaveBeenCalledWith('level_too_low'));
    const second = readyOf(o);
    expect(live.discard).toHaveBeenCalledTimes(1);
    expect(o.deps.loadState).toHaveBeenCalledTimes(2);
    expect(o.deps.readBlob).toHaveBeenCalledTimes(1);
    expect(second.binding).not.toBe(first.binding);
    expect(second.engine).toBe(first.engine);
    expect(second.onDropped).toBe(first.onDropped);
    // The discarded binding's refusals are no longer heard; the new one's are.
    act(() => live.made[0]!.refuse('state'));
    expect(o.deps.loadState).toHaveBeenCalledTimes(2);
    stop();
    act(() => live.made[1]!.refuse('state'));
    await waitFor(() => expect(o.deps.loadState).toHaveBeenCalledTimes(3));
    await waitFor(() => expect(live.made).toHaveLength(3));
    expect(dropped).toHaveBeenCalledTimes(1);
  });

  // kinds-outside-the-canvas.md "Whose id a change is under": nothing of theirs is lost, so nobody is told.
  it('binds again and says nothing when only the client id was refused', async () => {
    const live = refusable([{ unconfirmed: [] }]);
    const o = opening({ bind: live.bind });
    await waitFor(() => expect(phase(o)).toBe('ready'));
    const dropped = vi.fn();
    const first = readyOf(o);
    first.onDropped(dropped);
    act(() => live.made[0]!.refuse('change_id_taken'));
    await waitFor(() => expect(readyOf(o).binding).not.toBe(first.binding));
    expect(o.deps.loadState).toHaveBeenCalledTimes(2);
    expect(o.deps.readBlob).toHaveBeenCalledTimes(1);
    expect(dropped).not.toHaveBeenCalled();
  });

  it('fails, to be tried again, when the state cannot be read after a refusal', async () => {
    const live = refusable();
    const o = opening({ bind: live.bind });
    await waitFor(() => expect(phase(o)).toBe('ready'));
    vi.mocked(o.deps.loadState).mockRejectedValueOnce(new Error('offline'));
    act(() => live.made[0]!.refuse('state'));
    await waitFor(() => expect(phase(o)).toBe('failed'));
  });

  it('fails, to be tried again, when the state cannot be bound again after a refusal', async () => {
    const live = refusable();
    let binds = 0;
    const bind: BindPdfLiveChanges = async (state) => {
      binds += 1;
      if (binds > 1) throw new TypeError('network');
      return live.bind(state);
    };
    const o = opening({ bind });
    await waitFor(() => expect(phase(o)).toBe('ready'));
    act(() => live.made[0]!.refuse('state'));
    await waitFor(() => expect(phase(o)).toBe('failed'));
  });

  it('opens the stored file anew when the state names another after a refusal', async () => {
    const live = refusable();
    const o = opening({ bind: live.bind });
    await waitFor(() => expect(phase(o)).toBe('ready'));
    const other = OTHER;
    vi.mocked(o.deps.loadState).mockResolvedValue({ ...read(), storedFile: other });
    act(() => live.made[0]!.refuse('state'));
    await waitFor(() => expect(o.deps.readBlob).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(phase(o)).toBe('ready'));
    expect(readyOf(o).storedFile).toBe(other);
    // A replaced stored file is no new open.
    expect(opens()).toEqual([['Pdf', 'Opened', 'Read']]);
    expect(o.engine.terminate).toHaveBeenCalled();
  });

  it('binds nothing anew once the surface has gone, mid-drop', async () => {
    const live = refusable();
    let release: () => void = () => {};
    live.discard.mockImplementationOnce(
      () =>
        new Promise<void>((resolve) => {
          release = resolve;
        }),
    );
    const o = opening({ bind: live.bind });
    await waitFor(() => expect(phase(o)).toBe('ready'));
    act(() => live.made[0]!.refuse('state'));
    o.hook.unmount();
    release();
    await new Promise((resolve) => setTimeout(resolve, 5));
    expect(o.deps.loadState).toHaveBeenCalledTimes(1);
    expect(live.close).not.toHaveBeenCalled();
  });

  it('closes a binding made after the surface has gone, mid-drop', async () => {
    const live = refusable();
    const o = opening({ bind: live.bind });
    await waitFor(() => expect(phase(o)).toBe('ready'));
    let release: (state: ReturnType<typeof read>) => void = () => {};
    vi.mocked(o.deps.loadState).mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          release = resolve;
        }),
    );
    act(() => live.made[0]!.refuse('state'));
    await waitFor(() => expect(o.deps.loadState).toHaveBeenCalledTimes(2));
    o.hook.unmount();
    release(read());
    await new Promise((resolve) => setTimeout(resolve, 5));
    expect(live.made).toHaveLength(1);
  });

  // live-editing-and-storage.md "Replacing the stored file": each client keeps showing the pages it has, opens the
  // new file in a fresh engine, reads the live changes again and swaps both in at once.
  it('opens a replaced stored file in place: the pages shown stay until the new file’s are ready', async () => {
    const live = refusable();
    const o = opening({ bind: live.bind });
    await waitFor(() => expect(phase(o)).toBe('ready'));
    const first = readyOf(o);
    const dropped = vi.fn();
    first.onDropped(dropped);
    const other = OTHER;
    let arrive: (bytes: Uint8Array<ArrayBuffer>) => void = () => {};
    vi.mocked(o.deps.loadState).mockResolvedValue({ ...read(), storedFile: other });
    vi.mocked(o.deps.readBlob).mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          arrive = resolve;
        }),
    );
    act(() => live.made[0]!.move());
    await waitFor(() => expect(o.deps.readBlob).toHaveBeenCalledTimes(2));
    // Still the pages it had, while the new file is on its way.
    expect(readyOf(o)).toBe(first);
    expect(o.engine.terminate).not.toHaveBeenCalled();
    arrive(new Uint8Array([37, 80, 68, 70]));
    await waitFor(() => expect(readyOf(o).storedFile).toBe(other));
    expect(live.discard).toHaveBeenCalledTimes(1);
    expect(readyOf(o).binding).not.toBe(first.binding);
    // live-editing-and-storage.md "Undo": the replacement ends the steps before it, and the new undo says so.
    expect(first.undo.get().replaced).toBe(false);
    expect(readyOf(o).undo.get().replaced).toBe(true);
    expect(o.engine.terminate).toHaveBeenCalledTimes(1);
    // A replacement drops nothing the person is told of: no change of theirs was refused.
    expect(dropped).not.toHaveBeenCalled();
    // The binding of the file that went is no longer heard.
    act(() => live.made[0]!.move());
    expect(live.discard).toHaveBeenCalledTimes(1);
  });

  it('carries what the room had not confirmed onto a replaced stored file, read before the binding goes', async () => {
    const live = refusable([{ unconfirmed: [madeHere('mine')] }]);
    const o = opening({ bind: live.bind });
    await waitFor(() => expect(phase(o)).toBe('ready'));
    const lost = vi.fn();
    readyOf(o).onLost(lost);
    vi.mocked(o.deps.loadState).mockResolvedValue({ ...read(), storedFile: OTHER });
    act(() => live.made[0]!.move());
    await waitFor(() => expect(readyOf(o).storedFile).toBe(OTHER));
    expect(marksOf(o)).toEqual(['mine']);
    expect(lost).not.toHaveBeenCalled();
    expect(live.unconfirmed.mock.invocationCallOrder[0]).toBeLessThan(
      live.discard.mock.invocationCallOrder[0]!,
    );
  });

  it('passes over a carried mark the new stored file holds as its own', async () => {
    const live = refusable([{ unconfirmed: [madeHere('baked'), madeHere('mine')] }]);
    const o = opening({ bind: live.bind });
    await waitFor(() => expect(phase(o)).toBe('ready'));
    vi.mocked(o.deps.loadState).mockResolvedValue({ ...read(), storedFile: OTHER });
    vi.mocked(o.engine.fileMarks).mockResolvedValue([{ id: 'baked' } as FileMark]);
    act(() => live.made[0]!.move());
    await waitFor(() => expect(readyOf(o).storedFile).toBe(OTHER));
    expect(o.engine.fileMarks).toHaveBeenCalledWith(0);
    expect(marksOf(o)).toEqual(['mine']);
  });

  it('counts the changes that could not be placed on the new stored file', async () => {
    const live = refusable([
      { unconfirmed: [madeHere('mine'), madeHere('nowhere', PageName.ofObject(41))] },
    ]);
    const o = opening({ bind: live.bind });
    await waitFor(() => expect(phase(o)).toBe('ready'));
    const lost = vi.fn();
    const off = readyOf(o).onLost(lost);
    vi.mocked(o.deps.loadState).mockResolvedValue({ ...read(), storedFile: OTHER });
    act(() => live.made[0]!.move());
    await waitFor(() => expect(readyOf(o).storedFile).toBe(OTHER));
    expect(marksOf(o)).toEqual(['mine']);
    expect(lost.mock.calls).toEqual([[1]]);
    off();
  });

  it('carries a local copy left behind on another stored file as the PDF opens', async () => {
    const live = refusable([
      { left: [madeHere('left'), madeHere('nowhere', PageName.ofObject(41))] },
    ]);
    const o = opening({ bind: live.bind });
    await waitFor(() => expect(phase(o)).toBe('ready'));
    expect(marksOf(o)).toEqual(['left']);
    // Nobody was listening as the PDF opened: the first to listen hears it, once.
    const lost = vi.fn();
    readyOf(o).onLost(lost);
    readyOf(o).onLost(lost);
    expect(lost.mock.calls).toEqual([[1]]);
  });

  it('carries nothing of a change the room refused', async () => {
    const live = refusable([{ unconfirmed: [madeHere('refused')] }]);
    const o = opening({ bind: live.bind });
    await waitFor(() => expect(phase(o)).toBe('ready'));
    const first = readyOf(o);
    act(() => live.made[0]!.refuse('level_too_low'));
    await waitFor(() => expect(readyOf(o).binding).not.toBe(first.binding));
    expect(live.unconfirmed).not.toHaveBeenCalled();
    expect(marksOf(o)).toEqual([]);
  });

  it('carries onto the same pages when the state still names the file after a move was told', async () => {
    const live = refusable([{ unconfirmed: [madeHere('mine')] }]);
    const o = opening({ bind: live.bind });
    await waitFor(() => expect(phase(o)).toBe('ready'));
    const first = readyOf(o);
    act(() => live.made[0]!.move());
    await waitFor(() => expect(readyOf(o).binding).not.toBe(first.binding));
    expect(marksOf(o)).toEqual(['mine']);
  });

  it('closes a binding whose carried changes were still being placed when the surface went', async () => {
    const live = refusable([{ unconfirmed: [madeHere('mine')] }]);
    const o = opening({ bind: live.bind });
    await waitFor(() => expect(phase(o)).toBe('ready'));
    let read: (marks: FileMark[]) => void = () => {};
    vi.mocked(o.engine.fileMarks).mockImplementation(
      () =>
        new Promise((resolve) => {
          read = resolve;
        }),
    );
    act(() => live.made[0]!.move());
    await waitFor(() => expect(o.engine.fileMarks).toHaveBeenCalledTimes(1));
    o.hook.unmount();
    read([]);
    await new Promise((resolve) => setTimeout(resolve, 5));
    expect(live.close).toHaveBeenCalledTimes(1);
  });

  it('closes a binding whose left copy was still being placed when the surface went', async () => {
    const live = refusable([{ left: [madeHere('left')] }]);
    let read: (marks: FileMark[]) => void = () => {};
    const o = opening({ bind: live.bind });
    vi.mocked(o.engine.fileMarks).mockImplementation(
      () =>
        new Promise((resolve) => {
          read = resolve;
        }),
    );
    await waitFor(() => expect(o.engine.fileMarks).toHaveBeenCalledTimes(1));
    o.hook.unmount();
    read([]);
    await new Promise((resolve) => setTimeout(resolve, 5));
    expect(live.close).toHaveBeenCalledTimes(1);
    expect(o.engine.terminate).toHaveBeenCalled();
  });

  it('binds the same pages again when the state still names the file after a move was told', async () => {
    const live = refusable();
    const o = opening({ bind: live.bind });
    await waitFor(() => expect(phase(o)).toBe('ready'));
    const first = readyOf(o);
    act(() => live.made[0]!.move());
    await waitFor(() => expect(live.made).toHaveLength(2));
    await waitFor(() => expect(readyOf(o).binding).not.toBe(first.binding));
    expect(readyOf(o).engine).toBe(first.engine);
    expect(o.deps.readBlob).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['its bytes cannot be read', { readBlob: new Error('offline') }, 'failed'],
    [
      'the store no longer holds it',
      { readBlob: new ApiError('file read', 409, 'blob_missing') },
      'refused',
    ],
    ['the engine refuses it', { opens: { ok: false, refusal: 'pdf_damaged' } }, 'refused'],
    ['its changes cannot be bound', { bind: new Error('room') }, 'failed'],
  ] as const)(
    'ends the pages shown when a replaced file cannot be opened: %s',
    async (_why, how, ends) => {
      const live = refusable();
      const bind: BindPdfLiveChanges = vi.fn(live.bind);
      const o = opening({ bind });
      await waitFor(() => expect(phase(o)).toBe('ready'));
      vi.mocked(o.deps.loadState).mockResolvedValue({
        ...read(),
        storedFile: OTHER,
      });
      if ('readBlob' in how) vi.mocked(o.deps.readBlob).mockRejectedValueOnce(how.readBlob);
      if ('opens' in how) vi.mocked(o.engine.open).mockResolvedValueOnce(how.opens);
      if ('bind' in how) vi.mocked(o.bind).mockRejectedValueOnce(how.bind);
      act(() => live.made[0]!.move());
      await waitFor(() => expect(phase(o)).toBe(ends));
      expect(o.engine.terminate).toHaveBeenCalled();
    },
  );

  it('says the tab is gone when it is no PDF tab any more after a move', async () => {
    const live = refusable();
    const o = opening({ bind: live.bind });
    await waitFor(() => expect(phase(o)).toBe('ready'));
    vi.mocked(o.deps.loadState).mockRejectedValueOnce(
      new ApiError('PDF state', 404, 'pdf_not_found'),
    );
    act(() => live.made[0]!.move());
    await waitFor(() => expect(phase(o)).toBe('gone'));
  });

  it('opens nothing more once the surface has gone while a replaced file was on its way', async () => {
    const live = refusable();
    const o = opening({ bind: live.bind });
    await waitFor(() => expect(phase(o)).toBe('ready'));
    let arrive: (bytes: Uint8Array<ArrayBuffer>) => void = () => {};
    vi.mocked(o.deps.loadState).mockResolvedValue({
      ...read(),
      storedFile: OTHER,
    });
    vi.mocked(o.deps.readBlob).mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          arrive = resolve;
        }),
    );
    act(() => live.made[0]!.move());
    await waitFor(() => expect(o.deps.readBlob).toHaveBeenCalledTimes(2));
    o.hook.unmount();
    arrive(new Uint8Array([37, 80, 68, 70]));
    await new Promise((resolve) => setTimeout(resolve, 5));
    expect(o.engine.open).toHaveBeenCalledTimes(1);
  });

  // organising-pages.md "Page labels": the file's own ranges, read once the first page shows; the labels follow them.
  describe('a file that labels its pages', () => {
    const drawn = {
      width: 1,
      height: 1,
      rgba: new Uint8ClampedArray(4),
      toView: [1, 0, 0, 1, 0, 0],
    } as const;
    const labelled: readonly PageInfo[] = [{ ...PAGES[0]!, label: 'i' }];

    const drawFirst = async (o: ReturnType<typeof opening>) => {
      vi.mocked(o.engine.drawPage).mockResolvedValue(drawn);
      await act(async () => {
        await readyOf(o).drawer.draw(0, 1);
      });
    };

    it('reads its ranges once the first page shows, then shows the labels as they stand', async () => {
      const o = opening({ opens: { ok: true, pages: labelled, document: plainDocument } });
      vi.mocked(o.engine.pageLabels).mockResolvedValue([
        { at: 0, range: { style: 'i', prefix: '', start: 1 } },
      ]);
      await waitFor(() => expect(phase(o)).toBe('ready'));
      expect(readyOf(o).pages[0]!.label).toBe('i');
      expect(o.engine.pageLabels).not.toHaveBeenCalled();
      await drawFirst(o);
      await waitFor(() => expect(o.engine.pageLabels).toHaveBeenCalledTimes(1));
      const { doc } = readyOf(o).binding;
      const range = { style: 'A', prefix: '', start: 3 } as const;
      act(() => {
        PdfChangeset.apply(doc, [PdfChange.labelPage(PAGES[0]!.name, null, range)!]);
      });
      await waitFor(() => expect(readyOf(o).pages[0]!.label).toBe('C'));
    });

    it('asks nothing of a file that labels no page', async () => {
      const o = opening();
      await waitFor(() => expect(phase(o)).toBe('ready'));
      await drawFirst(o);
      await waitFor(() => expect(o.engine.repaired).toHaveBeenCalled());
      expect(o.engine.pageLabels).not.toHaveBeenCalled();
    });
  });
});
