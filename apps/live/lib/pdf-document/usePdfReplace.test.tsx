// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  PDF_REPLACE_ALL_MAX,
  PDF_TEXT_BOX_MAX_CHARS,
  type BoxText,
  type TextBox,
  type TextBoxEdit,
  type TextBoxLaidOut,
} from '@livedoc/pdf-documents';
import { debugLog } from '@/lib/debug-log';
import { track } from '@/lib/telemetry';
import type { PdfFindProgress, PdfFindResult } from './pdf-find';
import type { PdfReplaceSource } from './pdf-replace';
import { PDF_REPLACE_FULL, PDF_REPLACE_TOO_MANY } from './pdf-replace-messages';
import { PDF_REPLACE_CHANGED, PDF_REPLACE_FAILED, usePdfReplace } from './usePdfReplace';
import type { PdfFind } from './usePdfFind';
import type { PdfTextEdits } from './usePdfTextEdits';

// editing-text.md "Find and replace": Replace changes the current match where its box still holds it, one step, and
// goes on past what it put; Replace all reads every page and writes one live change and one step, then says how many
// it replaced and what it skipped, and once which faces its replacements need. Words changed meanwhile are never
// written over.

const toast = vi.hoisted(() => ({
  info: vi.fn(),
  error: vi.fn(),
  success: vi.fn(),
  warning: vi.fn(),
}));
vi.mock('@/hooks/ui/useToast', () => ({ useToast: () => toast }));
vi.mock('@/lib/telemetry', () => ({ track: vi.fn() }));
vi.mock('@/lib/debug-log', () => ({ debugLog: vi.fn() }));

beforeEach(() => vi.clearAllMocks());

const boxOf = (first: number, words: string): TextBox => ({
  fragments: [first],
  lines: [[first]],
  corners: [
    { x: 0, y: 0 },
    { x: 1, y: 0 },
    { x: 1, y: 1 },
    { x: 0, y: 1 },
  ],
  angle: 0,
  text: words,
  runs: [{ text: words, look: first }],
  readable: true,
});

const laid = (edit: TextBoxEdit): TextBoxLaidOut =>
  ({
    layout: { angle: 0, lines: [] },
    missing: 0,
    ...(edit.text[0]?.text.includes('dög')
      ? { substitutes: [{ font: 'Helvetica', family: 'Arimo' }] }
      : {}),
  }) as unknown as TextBoxLaidOut;

const BOX = boxOf(1, 'A cat and a cat');

function sourceOf(
  texts = new Map<string, BoxText>(),
  lay: (edit: TextBoxEdit) => Promise<TextBoxLaidOut | null> = async (edit) => laid(edit),
): PdfReplaceSource {
  return {
    pages: 2,
    pageTextBoxes: vi.fn(async (index: number) => ({
      source: 'geometry' as const,
      boxes: index === 0 ? [BOX] : [],
      cut: false,
    })),
    pageText: vi.fn(async () => null),
    layTextBox: vi.fn(lay),
    words: { texts, formats: new Map(), added: new Map() },
  };
}

const found = (span: [number, number], box = BOX): PdfFindResult => ({
  kind: 'box',
  page: 0,
  box,
  span,
  quads: [],
  snippet: { before: '', match: 'cat', after: '' },
});

type Find = Pick<PdfFind, 'progress' | 'current' | 'query' | 'options' | 'resume'>;

const findOf = (results: readonly PdfFindResult[], current: number | null = 1): Find => ({
  progress: { results, total: results.length, searched: 2 } satisfies PdfFindProgress,
  current,
  query: 'cat',
  options: { matchCase: false, wholeWords: false, marks: false, bookmarks: false },
  resume: vi.fn(),
});

type Props = { find: Find; source: PdfReplaceSource | null; rewrite: PdfTextEdits['rewrite'] };

function hookOf(props: Props) {
  return renderHook<ReturnType<typeof usePdfReplace>, Props>(
    ({ find, source, rewrite }) => usePdfReplace({ find, source, edits: { rewrite } }),
    { initialProps: props },
  );
}

describe('Replace', () => {
  it('replaces the current match, goes on past what it put, and says the faces it needs', async () => {
    const find = findOf([found([2, 5]), found([12, 15])]);
    const rewrite = vi.fn(() => null);
    const view = hookOf({ find, source: sourceOf(), rewrite });
    act(() => view.result.current.setReplacement('dög'));
    await act(() => view.result.current.replace());
    expect(rewrite).toHaveBeenCalledWith([
      {
        page: 0,
        box: BOX,
        text: [{ text: 'A cat and a dög', look: 1 }],
        was: BOX.runs,
      },
    ]);
    expect(track).toHaveBeenCalledWith('Pdf', 'Changed', 'Text.ReplacedOne');
    expect(find.resume).toHaveBeenCalledWith({ at: 1, key: '0:1', from: 15 });
    expect(toast.info).toHaveBeenCalledWith('1 replacement uses Arimo.');
    expect(view.result.current.busy).toBe(false);
  });

  it('replaces the first match where none is current, in the words as they stand', async () => {
    const typed = new Map([['0:1', [{ text: 'cat', look: 1 }]]]);
    const rewrite = vi.fn(() => null);
    const view = hookOf({ find: findOf([found([0, 3])], null), source: sourceOf(typed), rewrite });
    await act(() => view.result.current.replace());
    expect(rewrite).toHaveBeenCalledWith([expect.objectContaining({ text: [] })]);
  });

  it('replaces nothing where the match moved, the current is no box’s, or nothing may be replaced', async () => {
    const rewrite = vi.fn(() => null);
    const moved = hookOf({
      find: findOf([found([0, 3]), found([3, 6])]),
      source: sourceOf(),
      rewrite,
    });
    await act(() => moved.result.current.replace());
    expect(debugLog).toHaveBeenCalledWith('[pdf] replace-failed reason=moved');
    const page: PdfFindResult = { ...found([0, 3]), kind: 'text' } as PdfFindResult;
    const other = hookOf({ find: findOf([page], 0), source: sourceOf(), rewrite });
    await act(() => other.result.current.replace());
    const none = hookOf({ find: findOf([found([2, 5])], 0), source: null, rewrite });
    await act(() => none.result.current.replace());
    const empty = hookOf({ find: { ...findOf([]), progress: null }, source: sourceOf(), rewrite });
    await act(() => empty.result.current.replace());
    expect(rewrite).not.toHaveBeenCalled();
  });

  it('leaves a box it would take past its limit', async () => {
    const big = new Map([['0:1', [{ text: 'cat'.padEnd(PDF_TEXT_BOX_MAX_CHARS, '.'), look: 1 }]]]);
    const rewrite = vi.fn(() => null);
    const view = hookOf({ find: findOf([found([0, 3])], 0), source: sourceOf(big), rewrite });
    act(() => view.result.current.setReplacement('cats'));
    await act(() => view.result.current.replace());
    expect(toast.info).toHaveBeenCalledWith(PDF_REPLACE_FULL);
    expect(rewrite).not.toHaveBeenCalled();
  });

  it('logs a refusal and goes on nowhere', async () => {
    const find = findOf([found([2, 5])], 0);
    const view = hookOf({ find, source: sourceOf(), rewrite: () => 'pdf_certified' });
    await act(() => view.result.current.replace());
    expect(debugLog).toHaveBeenCalledWith('[pdf] replace-failed reason=pdf_certified');
    expect(find.resume).not.toHaveBeenCalled();
    expect(track).not.toHaveBeenCalled();
  });

  it('writes nothing over words that changed while the engine laid the box out', async () => {
    let answer: (laid: TextBoxLaidOut) => void = () => {};
    const slow = sourceOf(
      new Map(),
      (edit) => new Promise((resolve) => (answer = () => resolve(laid(edit)))),
    );
    const rewrite = vi.fn(() => null);
    const props = { find: findOf([found([2, 5])], 0), source: slow, rewrite };
    const view = hookOf(props);
    let replacing: Promise<void> = Promise.resolve();
    act(() => {
      replacing = view.result.current.replace();
    });
    expect(view.result.current.busy).toBe(true);
    // A second press while one runs does nothing.
    await act(() => view.result.current.replace());
    const changed = {
      ...slow,
      words: { ...slow.words, texts: new Map([['0:1', [{ text: 'Other', look: 1 }]]]) },
    };
    view.rerender({ ...props, source: changed });
    await act(async () => {
      answer(laid({ page: 0, lines: [], text: [] }));
      await Promise.resolve();
      answer(laid({ page: 0, lines: [], text: [] }));
      await replacing;
    });
    expect(toast.warning).toHaveBeenCalledWith(PDF_REPLACE_CHANGED);
    expect(debugLog).toHaveBeenCalledWith('[pdf] replace-failed reason=changed');
    expect(rewrite).not.toHaveBeenCalled();
  });
});

describe('Replace all', () => {
  it('writes every replacement at once, then says how many and the faces they need', async () => {
    const rewrite = vi.fn(() => null);
    const view = hookOf({ find: findOf([]), source: sourceOf(), rewrite });
    act(() => view.result.current.setReplacement('dög'));
    await act(() => view.result.current.replaceAll());
    expect(rewrite).toHaveBeenCalledTimes(1);
    expect(rewrite).toHaveBeenCalledWith([
      expect.objectContaining({ text: [{ text: 'A dög and a dög', look: 1 }] }),
    ]);
    expect(track).toHaveBeenCalledWith('Pdf', 'Changed', 'ReplaceAll');
    expect(toast.success).toHaveBeenCalledWith('Replaced 2 matches.');
    expect(toast.info).toHaveBeenCalledWith('2 replacements use Arimo.');
    expect(debugLog).toHaveBeenCalledWith(
      expect.stringMatching(/^\[pdf\] replace-all count=2 boxes=1 scans=0 skipped=0 ms=\d+$/),
    );
  });

  // editing-text.md "Limits": more matches than one Replace all makes replace nothing and ask to narrow the search.
  it('writes nothing past the most matches one Replace all makes, and asks to narrow the search', async () => {
    const rewrite = vi.fn(() => null);
    const source = sourceOf();
    const many = boxOf(1, 'cat '.repeat(PDF_REPLACE_ALL_MAX + 1));
    source.pageTextBoxes = vi.fn(async (index: number) => ({
      source: 'geometry' as const,
      boxes: index === 0 ? [many] : [],
      cut: false,
    }));
    const view = hookOf({ find: findOf([]), source, rewrite });
    await act(() => view.result.current.replaceAll());
    expect(rewrite).not.toHaveBeenCalled();
    expect(track).not.toHaveBeenCalled();
    expect(toast.info).toHaveBeenCalledWith(PDF_REPLACE_TOO_MANY);
    expect(PDF_REPLACE_TOO_MANY).toBe(
      'More than 10,000 matches. Narrow the search to replace them.',
    );
    expect(debugLog).toHaveBeenCalledWith(
      `[pdf] replace-all-refused reason=too-many count=${PDF_REPLACE_ALL_MAX + 1}`,
    );
  });

  it('says there was nothing to replace, writing nothing', async () => {
    const rewrite = vi.fn(() => null);
    const view = hookOf({ find: { ...findOf([]), query: 'dog' }, source: sourceOf(), rewrite });
    await act(() => view.result.current.replaceAll());
    expect(rewrite).not.toHaveBeenCalled();
    expect(track).not.toHaveBeenCalled();
    expect(toast.success).toHaveBeenCalledWith('No matches to replace.');
  });

  it('does nothing for an empty query, and logs a refusal', async () => {
    const rewrite = vi.fn(() => 'pdf_certified' as const);
    const blank = hookOf({ find: { ...findOf([]), query: ' ' }, source: sourceOf(), rewrite });
    await act(() => blank.result.current.replaceAll());
    expect(rewrite).not.toHaveBeenCalled();
    const refused = hookOf({ find: findOf([]), source: sourceOf(), rewrite });
    await act(() => refused.result.current.replaceAll());
    expect(debugLog).toHaveBeenCalledWith('[pdf] replace-failed reason=pdf_certified');
    expect(toast.success).not.toHaveBeenCalled();
  });

  it('writes nothing over words that changed while it read the pages', async () => {
    let answer: () => void = () => {};
    const slow = sourceOf(
      new Map(),
      (edit) => new Promise((resolve) => (answer = () => resolve(laid(edit)))),
    );
    const rewrite = vi.fn(() => null);
    const props = { find: findOf([]), source: slow, rewrite };
    const view = hookOf(props);
    let replacing: Promise<void> = Promise.resolve();
    act(() => {
      replacing = view.result.current.replaceAll();
    });
    view.rerender({ ...props, source: null });
    await act(async () => {
      for (let step = 0; step < 6; step += 1) {
        answer();
        await new Promise((resolve) => setTimeout(resolve, 0));
      }
      await replacing;
    });
    expect(toast.warning).toHaveBeenCalledWith(PDF_REPLACE_CHANGED);
    expect(rewrite).not.toHaveBeenCalled();
  });

  it('says it could not replace where the engine failed', async () => {
    const failing = sourceOf(new Map(), () => Promise.reject(new Error('stopped')));
    const view = hookOf({ find: findOf([]), source: failing, rewrite: vi.fn(() => null) });
    await act(() => view.result.current.replaceAll());
    expect(debugLog).toHaveBeenCalledWith('[pdf] replace-failed reason=engine', expect.any(Error));
    expect(toast.error).toHaveBeenCalledWith(PDF_REPLACE_FAILED);
    expect(view.result.current.busy).toBe(false);
  });
});
