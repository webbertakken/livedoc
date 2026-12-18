'use client';

// The text boxes typed in (docs/specs/035-pdf-documents/editing-text.md "Typing", "Together"): every box's edit the
// live changes hold, whoever made it, and this person's words still being typed, which win for their box until they
// are written. A box's words are written as one live change per pause in typing (PDF_UNDO_GROUP_MS without a
// keystroke) and as the caret leaves it: the box's whole value, one step of this person's undo; words typed back to
// what the box held, with no format but a fallback, take its edit away. A box's format (editing-text.md "Formatting") is kept as it is
// typed in, and set with its words by a restyle. Every change tells the engine every edit, which lays each out against its
// page's fonts and draws it into its page; then each page whose edits changed has its drawing count moved on, so it,
// its tiles and its thumbnail are drawn again, and the other pages are left as they are. An answer overtaken by a
// later change is dropped. What was typed belongs to its engine: another file, another engine, nothing typed.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type * as Y from 'yjs';
import {
  AddedName,
  type AddedTextBoxEntry,
  type BoxFormat,
  type BoxText,
  PDF_UNDO_GROUP_MS,
  PdfChange,
  PdfChangeset,
  type PdfChangeRefusal,
  type PageInfo,
  type PdfEngine,
  type TextBox,
  type PageClaims,
  type TextBoxEdit,
  type TextBoxLaidOut,
} from '@livedoc/pdf-documents';
import { debugLog } from '@/lib/debug-log';
import { withBoxFallback } from './pdf-default-font';
import {
  addedByPage,
  changeOf,
  heldEdits,
  textEditKey,
  type Typing,
} from './pdf-text-edit-changes';
import { PDF_LOCAL_ORIGIN, type PdfUndo } from './pdf-undo';
import { PdfTextBoxTool } from './pdf-text-box-tool';
import { PdfTextCaretStore } from './pdf-text-caret-store';
import { pageClaimsOf } from './pdf-text-claims';
import { PdfTextJoinChoice } from './pdf-text-join-choice';
import { PdfTextBoxSelection } from './pdf-text-box-selection';

type Engine = Pick<PdfEngine, 'showTextEdits'>;

/** What the edits are read from and written to: the open file's engine, its live changes, pages and undo. */
export type PdfTextLive = {
  readonly engine: Engine;
  readonly binding: { readonly doc: Y.Doc };
  readonly pages: readonly Pick<PageInfo, 'name'>[];
  readonly undo: Pick<PdfUndo, 'step'> | null;
};

export type PdfTextEdits = {
  /** How many times each page, by index, was drawn again for its edits: none for a page never typed in. */
  readonly drawings: ReadonlyMap<number, number>;
  /** Each box typed in, laid out, by `textEditKey`. */
  readonly laid: ReadonlyMap<string, TextBoxLaidOut>;
  /** Each box's words as typed, by `textEditKey`. */
  readonly texts: ReadonlyMap<string, BoxText>;
  /** Each box's own format, by `textEditKey`: none for a box laid out as measured. */
  readonly formats: ReadonlyMap<string, BoxFormat>;
  /** The boxes added to each page, by page index, as written or being typed (editing-text.md "Boxes as objects"). */
  readonly added: ReadonlyMap<number, readonly TextBox[]>;
  /** Where the caret is among the boxes: what the toolbar and the Format menu change. */
  readonly caret: PdfTextCaretStore;
  /** Whether the Text box tool is in hand: a drag on a page adds a box. */
  readonly tool: PdfTextBoxTool;
  /** The boxes chosen to join (editing-text.md "Split and Join"). */
  readonly join: PdfTextJoinChoice;
  /** The box selected, its outline focused with no caret (editing-text.md "Boxes as objects": Selected). */
  readonly selection: PdfTextBoxSelection;
  /** Each page's claims, by page index: its edits' boxes and those grouped by hand, as its boxes are read. */
  readonly claims: ReadonlyMap<number, PageClaims>;
  /** A box's words changed, its format kept. */
  edit: (page: number, box: TextBox, text: BoxText) => void;
  /** A box's words and its format set together: a format applied. */
  restyle: (page: number, box: TextBox, text: BoxText, format: BoxFormat | undefined) => void;
  /** The caret left its box: what was typed is written now. */
  settle: () => void;
  /**
   * Boxes' words set at once, each box's format kept, after what was typed is written: one live change and one step of
   * undo (editing-text.md "Find and replace"); the refusal where none of them is written.
   */
  rewrite: (words: readonly BoxWords[]) => PdfChangeRefusal | 'pdf_unwritable' | null;
  /**
   * Boxes added to a page whole, each under a fresh name, after what was typed is written: one live change and one
   * step of undo (editing-text.md "Boxes as objects": Paste); their names, or null where none is written.
   */
  addBoxes: (page: number, entries: readonly AddedTextBoxEntry[]) => readonly AddedName[] | null;
};

/** A box's words as they are to stand. */
export type BoxWords = { readonly page: number; readonly box: TextBox; readonly text: BoxText };

type Shown = Omit<
  PdfTextEdits,
  'caret' | 'tool' | 'join' | 'selection' | 'edit' | 'restyle' | 'settle' | 'rewrite' | 'addBoxes'
> & {
  readonly engine: Engine | null;
};

const shownFor = (engine: Engine | null): Shown => ({
  engine,
  drawings: new Map(),
  laid: new Map(),
  texts: new Map(),
  formats: new Map(),
  added: new Map(),
  claims: new Map(),
});

/**
 * The edits of the file `live` holds open. `writable`: whether this session may change page text (`pdfEdits`, as the
 * file's own permissions limit it); without it, words typed are never written.
 */
export function usePdfTextEdits(live: PdfTextLive | null, writable: boolean): PdfTextEdits {
  const engine = live?.engine ?? null;
  const typing = useRef(new Map<string, Typing>());
  const timers = useRef(new Map<string, ReturnType<typeof setTimeout>>());
  // What each page's edits were when the engine was last told, to draw again only the pages that changed.
  const toldPages = useRef(new Map<number, string>());
  // The pages changed since the engine last answered: each is drawn again with the answer that covers it.
  const waiting = useRef(new Set<number>());
  const told = useRef(0);
  // Each box's format as last told: what typing keeps.
  const heldFormats = useRef(new Map<string, BoxFormat>());
  const [shown, setShown] = useState<Shown>(() => shownFor(engine));
  const [caret] = useState(PdfTextCaretStore.create);
  const [tool] = useState(PdfTextBoxTool.create);
  const [join] = useState(PdfTextJoinChoice.create);
  const [selection] = useState(PdfTextBoxSelection.create);
  // The claims as last told, to tell the pages only when they change.
  const toldClaims = useRef('');

  const tell = useCallback(() => {
    if (!live) return;
    const own = (before: Shown) => (before.engine === live.engine ? before : shownFor(live.engine));
    const held = heldEdits(live.binding.doc, live.pages);
    const { edits } = held;
    const added = new Map(held.added);
    for (const [key, { page, box, text, format }] of typing.current) {
      edits.set(key, {
        page,
        lines: box.lines,
        text,
        ...(format ? { format } : {}),
        ...(box.added ? { added: box.added.look } : {}),
      });
      if (box.added) added.set(key, box);
    }
    const byPage = new Map<number, TextBoxEdit[]>();
    for (const edit of edits.values()) {
      const list = byPage.get(edit.page);
      if (list) list.push(edit);
      else byPage.set(edit.page, [edit]);
    }
    const claims = pageClaimsOf(live.binding.doc, live.pages, edits);
    const claimsKey = JSON.stringify([...claims]);
    if (claimsKey !== toldClaims.current) {
      toldClaims.current = claimsKey;
      setShown((before) => ({ ...own(before), claims }));
    }
    const pages = new Map([...byPage].map(([page, each]) => [page, JSON.stringify(each)]));
    const changed = [...new Set([...toldPages.current.keys(), ...pages.keys()])].filter(
      (page) => toldPages.current.get(page) !== pages.get(page),
    );
    // Nothing edited and nothing told: the pages are as the file has them.
    if (changed.length === 0 && edits.size === 0) return;
    toldPages.current = pages;
    for (const page of changed) waiting.current.add(page);
    const all = [...edits];
    const texts = new Map(all.map(([key, edit]) => [key, edit.text]));
    const formats = new Map(
      all.flatMap(([key, edit]): [string, BoxFormat][] =>
        edit.format ? [[key, edit.format]] : [],
      ),
    );
    heldFormats.current = formats;
    setShown((before) => ({ ...own(before), texts, formats, added: addedByPage(added) }));
    const now = (told.current += 1);
    live.engine
      .showTextEdits(all.map(([, each]) => each))
      .then((answers) => {
        if (now !== told.current) return;
        const laid = new Map<string, TextBoxLaidOut>();
        answers.forEach((answer, at) => {
          const [key, { page }] = all[at]!;
          if (answer) laid.set(key, answer);
          else debugLog(`[pdf] text-edit-failed page=${page + 1} reason=gone`);
        });
        const drawn = [...waiting.current];
        waiting.current = new Set();
        setShown((before) => {
          const drawings = new Map(own(before).drawings);
          for (const page of drawn) drawings.set(page, (drawings.get(page) ?? 0) + 1);
          return { ...own(before), laid, drawings };
        });
      })
      .catch((error: unknown) => {
        debugLog(`[pdf] text-edit-failed page=${(changed[0] ?? 0) + 1} reason=engine`, error);
      });
  }, [live]);

  /** Writes a box's words typed: its whole edit, or its edit taken away where the words are the box's own again. */
  const write = useCallback(
    (key: string) => {
      clearTimeout(timers.current.get(key));
      timers.current.delete(key);
      const typed = typing.current.get(key);
      typing.current.delete(key);
      if (!typed || !live || !writable) return;
      const name = live.pages[typed.page]?.name;
      if (!name) return;
      const { doc } = live.binding;
      const change = changeOf(doc, name, typed);
      if (!change) return;
      const apply = () => PdfChange.apply(doc, change, PDF_LOCAL_ORIGIN);
      const refusal = live.undo ? live.undo.step({ page: name }, apply) : apply();
      if (refusal) debugLog(`[pdf] text-edit-failed page=${typed.page + 1} reason=${refusal}`);
    },
    [live, writable],
  );

  const settle = useCallback(() => {
    for (const key of [...typing.current.keys()]) write(key);
    tell();
  }, [write, tell]);

  const rewrite = useCallback(
    (words: readonly BoxWords[]) => {
      if (!live || !writable) return 'pdf_unwritable';
      settle();
      const { doc } = live.binding;
      const changes = words.flatMap(({ page, box, text }) => {
        const name = live.pages[page]?.name;
        const format = withBoxFallback(heldFormats.current.get(textEditKey(page, box)));
        const change = name && changeOf(doc, name, { page, box, text, format });
        return change ? [change] : [];
      });
      const place = live.pages[words[0]?.page ?? -1]?.name;
      if (changes.length === 0 || !place) return null;
      const apply = () => PdfChangeset.apply(doc, changes, PDF_LOCAL_ORIGIN);
      const written = live.undo ? live.undo.step({ page: place }, apply) : apply();
      return written.ok ? null : written.refusal;
    },
    [live, writable, settle],
  );

  const addBoxes = useCallback(
    (page: number, entries: readonly AddedTextBoxEntry[]) => {
      const place = live?.pages[page]?.name;
      if (!live || !writable || !place || entries.length === 0) return null;
      settle();
      const named = entries.map((entry) => ({ name: AddedName.fresh(), entry }));
      const changes = named.map(({ name, entry }) => PdfChange.addTextBox(place, name, entry));
      const apply = () => PdfChangeset.apply(live.binding.doc, changes, PDF_LOCAL_ORIGIN);
      const written = live.undo ? live.undo.step({ page: place }, apply) : apply();
      if (written.ok) return named.map(({ name }) => name);
      debugLog(`[pdf] text-edit-failed page=${page + 1} reason=${written.refusal}`);
      return null;
    },
    [live, writable, settle],
  );

  const restyle = useCallback(
    (page: number, box: TextBox, text: BoxText, format: BoxFormat | undefined) => {
      if (!live) return;
      const key = textEditKey(page, box);
      typing.current.set(key, { page, box, text, format });
      clearTimeout(timers.current.get(key));
      timers.current.set(
        key,
        setTimeout(() => {
          write(key);
          tell();
        }, PDF_UNDO_GROUP_MS),
      );
      tell();
    },
    [live, write, tell],
  );

  const edit = useCallback(
    (page: number, box: TextBox, text: BoxText) => {
      const key = textEditKey(page, box);
      const format = typing.current.get(key)?.format ?? heldFormats.current.get(key);
      // The Default font is kept with the box (editing-text.md "Formatting"), from its first change.
      restyle(page, box, text, withBoxFallback(format));
    },
    [restyle],
  );

  // Every edit the live changes hold, drawn as it lands, whoever made it; another file starts with none typed.
  useEffect(() => {
    if (!live) return undefined;
    const roots = [live.binding.doc.getMap('objects'), live.binding.doc.getMap('boxes')];
    const pending = timers.current;
    const typed = typing.current;
    tell();
    for (const root of roots) root.observeDeep(tell);
    return () => {
      for (const root of roots) root.unobserveDeep(tell);
      toldClaims.current = '';
      // Words typed and not yet written are written as the surface closes.
      for (const key of [...pending.keys()]) write(key);
      typed.clear();
      heldFormats.current = new Map();
      toldPages.current = new Map();
      waiting.current = new Set();
    };
  }, [live, tell, write]);

  // Nothing typed into this engine yet: one empty answer for as long as it is open.
  const nothing = useMemo(() => shownFor(engine), [engine]);
  const current = shown.engine === engine ? shown : nothing;
  return useMemo(
    () => ({
      drawings: current.drawings,
      laid: current.laid,
      texts: current.texts,
      formats: current.formats,
      added: current.added,
      claims: current.claims,
      caret,
      tool,
      join,
      selection,
      edit,
      restyle,
      settle,
      rewrite,
      addBoxes,
    }),
    [
      current.drawings,
      current.laid,
      current.texts,
      current.formats,
      current.added,
      current.claims,
      caret,
      tool,
      join,
      selection,
      edit,
      restyle,
      settle,
      rewrite,
      addBoxes,
    ],
  );
}
