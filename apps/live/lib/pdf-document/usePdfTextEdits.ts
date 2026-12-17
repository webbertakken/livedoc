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
  type BoxFormat,
  BoxText,
  PDF_UNDO_GROUP_MS,
  PdfChange,
  PdfLiveChanges,
  TextBoxEntry,
  ObjectKey,
  ObjectName,
  ADDED_LOOK,
  AddedTextBox,
  PageTextEntry,
  type AddedName,
  type PageName,
  type PageInfo,
  type PdfEngine,
  type TextBox,
  type TextBoxEdit,
  type TextBoxLaidOut,
} from '@livedoc/pdf-documents';
import { debugLog } from '@/lib/debug-log';
import { track } from '@/lib/telemetry';
import { fallbackAlone, withBoxFallback } from './pdf-default-font';
import { PDF_LOCAL_ORIGIN, type PdfUndo } from './pdf-undo';
import { PdfTextBoxTool } from './pdf-text-box-tool';
import { PdfTextCaretStore } from './pdf-text-caret-store';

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
  /** A box's words changed, its format kept. */
  edit: (page: number, box: TextBox, text: BoxText) => void;
  /** A box's words and its format set together: a format applied. */
  restyle: (page: number, box: TextBox, text: BoxText, format: BoxFormat | undefined) => void;
  /** The caret left its box: what was typed is written now. */
  settle: () => void;
};

/** A box's name on its page: its first fragment, or an added box's own name. */
export const textBoxId = (box: Pick<TextBox, 'fragments' | 'added'>): string =>
  box.added ? box.added.name : String(box.fragments[0]);

/** The look typed text takes where nothing in the box comes before it: its first run's, or the box's own. */
export const firstLookOf = (box: Pick<TextBox, 'fragments' | 'added' | 'runs'>): number =>
  box.runs[0]?.look ?? (box.added ? ADDED_LOOK : box.fragments[0]!);

/** A box's name among the edits: its page and its name on it. */
export const textEditKey = (page: number, box: Pick<TextBox, 'fragments' | 'added'>): string =>
  `${page}:${textBoxId(box)}`;

type Shown = Omit<PdfTextEdits, 'caret' | 'tool' | 'edit' | 'restyle' | 'settle'> & {
  readonly engine: Engine | null;
};

/** Words typed and not yet written, with the box they replace and its format. */
type Typing = {
  readonly page: number;
  readonly box: TextBox;
  readonly text: BoxText;
  readonly format: BoxFormat | undefined;
};

const shownFor = (engine: Engine | null): Shown => ({
  engine,
  drawings: new Map(),
  laid: new Map(),
  texts: new Map(),
  formats: new Map(),
  added: new Map(),
});

const sameWords = (one: BoxText, other: BoxText) => JSON.stringify(one) === JSON.stringify(other);

/** Every edit the live changes hold on a page of the file, by its key, as the engine takes it; and the boxes added. */
function heldEdits(doc: Y.Doc, pages: readonly Pick<PageInfo, 'name'>[]) {
  const index = new Map(pages.map(({ name }, at) => [name, at]));
  const edits = new Map<string, TextBoxEdit>();
  const added = new Map<string, TextBox>();
  for (const { page, object, edit } of PdfLiveChanges.textBoxEdits(doc)) {
    const at = index.get(page);
    if (at === undefined) continue;
    const held = PageTextEntry.edit(at, edit);
    if (edit.kind === 'added') {
      const name = object as AddedName;
      const box = AddedTextBox.box(name, AddedTextBox.look(edit), held.text);
      added.set(textEditKey(at, box), box);
      edits.set(textEditKey(at, box), held);
    } else edits.set(textEditKey(at, { fragments: held.lines[0]! }), held);
  }
  return { edits, added };
}

/** Each page's added boxes, by page index, in the order of their keys. */
function addedByPage(added: ReadonlyMap<string, TextBox>): Map<number, TextBox[]> {
  const pages = new Map<number, TextBox[]>();
  for (const [key, box] of added) {
    const page = Number(key.slice(0, key.indexOf(':')));
    const list = pages.get(page);
    if (list) list.push(box);
    else pages.set(page, [box]);
  }
  return pages;
}

/**
 * The change that writes a box's words typed: its whole edit, or its edit taken away where the words are the box's
 * own again; an added box put whole, or taken away once it holds no words (editing-text.md "Boxes as objects": Add).
 */
function changeOf(doc: Y.Doc, page: PageName, typed: Typing): PdfChange | null {
  const { box, text, format } = typed;
  const name = box.added ? box.added.name : ObjectName.of(box.fragments[0]!);
  const held = doc.getMap('objects').has(ObjectKey.of(page, name));
  if (box.added) {
    if (BoxText.plain(text) === '') return held ? PdfChange.clearTextBox(page, name) : null;
    if (!held) {
      track('Pdf', 'Added', 'TextBox');
      debugLog(`[pdf] text-added page=${typed.page + 1}`);
    }
    return PdfChange.addTextBox(
      page,
      box.added.name,
      AddedTextBox.of(box.added.look, text, format),
    );
  }
  if (!sameWords(text, box.runs) || !fallbackAlone(format))
    return PdfChange.editTextBox(page, TextBoxEntry.of(box.lines, text, format));
  return held ? PdfChange.clearTextBox(page, name) : null;
}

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

  const tell = useCallback(() => {
    if (!live) return;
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
    const own = (before: Shown) => (before.engine === live.engine ? before : shownFor(live.engine));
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
    const root = live.binding.doc.getMap('objects');
    const pending = timers.current;
    const typed = typing.current;
    tell();
    root.observeDeep(tell);
    return () => {
      root.unobserveDeep(tell);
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
      caret,
      tool,
      edit,
      restyle,
      settle,
    }),
    [
      current.drawings,
      current.laid,
      current.texts,
      current.formats,
      current.added,
      caret,
      tool,
      edit,
      restyle,
      settle,
    ],
  );
}
