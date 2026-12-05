'use client';

// The text boxes typed in (docs/specs/035-pdf-documents/editing-text.md "Typing"): each box's words as this person
// typed them, by its page and first fragment. Every change tells the engine every edit, which lays each out against
// its page's fonts and draws it into its page; then each page changed has its drawing count moved on, so it and its
// tiles are drawn again at once, and the other pages are left as they are. An answer overtaken by a later change is
// dropped. What was typed belongs to its engine: another file, another engine, nothing typed.
import { useCallback, useMemo, useRef, useState } from 'react';
import type {
  BoxText,
  PdfEngine,
  TextBox,
  TextBoxEdit,
  TextBoxLaidOut,
} from '@livedoc/pdf-documents';
import { debugLog } from '@/lib/debug-log';

type Engine = Pick<PdfEngine, 'showTextEdits'>;

export type PdfTextEdits = {
  /** How many times each page, by index, was drawn again for its edits: none for a page never typed in. */
  readonly drawings: ReadonlyMap<number, number>;
  /** Each box typed in, laid out, by `textEditKey`. */
  readonly laid: ReadonlyMap<string, TextBoxLaidOut>;
  /** Each box's words as typed, by `textEditKey`. */
  readonly texts: ReadonlyMap<string, BoxText>;
  /** A box's words changed. */
  edit: (page: number, box: TextBox, text: BoxText) => void;
};

/** A box's name among the edits: its page and its first fragment. */
export const textEditKey = (page: number, box: TextBox): string => `${page}:${box.fragments[0]}`;

type Shown = Omit<PdfTextEdits, 'edit'> & { readonly engine: Engine | null };

type Held = {
  readonly engine: Engine | null;
  // Each edit by its key, in the order first made.
  readonly edits: Map<string, TextBoxEdit>;
  // The pages changed since the engine last answered: each is drawn again with the answer that covers it.
  waiting: Set<number>;
};

const shownFor = (engine: Engine | null): Shown => ({
  engine,
  drawings: new Map(),
  laid: new Map(),
  texts: new Map(),
});

export function usePdfTextEdits(engine: Engine | null): PdfTextEdits {
  const held = useRef<Held>({ engine, edits: new Map(), waiting: new Set() });
  const told = useRef(0);
  const [shown, setShown] = useState<Shown>(() => shownFor(engine));

  const edit = useCallback(
    (page: number, box: TextBox, text: BoxText) => {
      if (!engine) return;
      if (held.current.engine !== engine)
        held.current = { engine, edits: new Map(), waiting: new Set() };
      const mine = held.current;
      const key = textEditKey(page, box);
      mine.edits.set(key, { page, lines: box.lines, text });
      mine.waiting.add(page);
      const own = (before: Shown) => (before.engine === engine ? before : shownFor(engine));
      setShown((before) => ({ ...own(before), texts: new Map(own(before).texts).set(key, text) }));
      const now = (told.current += 1);
      const all = [...mine.edits];
      engine
        .showTextEdits(all.map(([, each]) => each))
        .then((answers) => {
          if (now !== told.current) return;
          const laid = new Map<string, TextBoxLaidOut>();
          answers.forEach((answer, at) => {
            const [each, { page: on }] = all[at]!;
            if (answer) laid.set(each, answer);
            else debugLog(`[pdf] text-edit-failed page=${on + 1} reason=gone`);
          });
          const pages = [...mine.waiting];
          mine.waiting = new Set();
          setShown((before) => {
            const drawings = new Map(own(before).drawings);
            for (const each of pages) drawings.set(each, (drawings.get(each) ?? 0) + 1);
            return { ...own(before), laid, drawings };
          });
        })
        .catch((error: unknown) => {
          debugLog(`[pdf] text-edit-failed page=${page + 1} reason=engine`, error);
        });
    },
    [engine],
  );

  // Nothing typed into this engine yet: one empty answer for as long as it is open.
  const nothing = useMemo(() => shownFor(engine), [engine]);
  const current = shown.engine === engine ? shown : nothing;
  return useMemo(
    () => ({ drawings: current.drawings, laid: current.laid, texts: current.texts, edit }),
    [current.drawings, current.laid, current.texts, edit],
  );
}
