'use client';

// Headers and footers on a PDF's surface (docs/specs/035-pdf-documents/document-tools.md "Headers and footers"): an
// Editor's, in Editing. The sets standing are the stored file's, read from it once, with every set added, updated or
// taken out here over them; the engine draws those of the live changes into the pages and the file's own updated or
// taken out without, for everyone. Insert > Header and footer ▸ Add… opens the dialog with every box empty, Update…
// on a set and Remove takes one out, asking which where there are several; while the dialog is open its set is drawn
// into the pages a pause after each change, for this person alone, until Add or Update writes it, one undo step. On a
// signed file, Editing's question comes first (signing.md "Changes after a signature"). Headers and footers another
// program added are looked for once a file as Editing is entered, and listed as one more, "Added by another program":
// Remove takes them out, Update replaces them with the set the dialog makes ("Another program's headers and footers").
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  HEADER_FOOTER_OTHERS,
  HeaderFooter,
  PDF_HEADER_SETS_MAX,
  PdfChange,
  PdfChangeset,
  PdfLiveChanges,
  type HeaderFooterEntry,
  type HeaderFooterId,
  type HeaderFooterSet,
  type ShownHeaderFooter,
} from '@livedoc/pdf-documents';
import { debugLog } from '@/lib/debug-log';
import type { OfficeActions } from '@/lib/office/office-catalogue';
import { readUserPreferences } from '@/lib/user-preferences';
import { track } from '@/lib/telemetry';
import { pdfDefaultFont } from './pdf-default-font';
import { PdfEditAnyway } from './pdf-edit-anyway';
import {
  PDF_HEADER_PREVIEW_MS,
  PdfHeaderFooterCopy,
  PdfHeaderFooterForm,
  tokenText,
  type PdfHeaderFooterStamp,
} from './pdf-header-footer';
import {
  INSERT_HEADER_FOOTER_ADD,
  INSERT_HEADER_FOOTER_REMOVE,
  INSERT_HEADER_FOOTER_UPDATE,
  INSERT_PAGE_NUMBERS,
} from './pdf-menus';
import { PDF_LOCAL_ORIGIN } from './pdf-undo';
import type { PdfDocumentOpen } from './usePdfDocument';

type Ready = Extract<PdfDocumentOpen, { phase: 'ready' }>;

/** What the dialogs show: closed, which set to update or remove, or a set's fields. */
export type PdfHeaderFooterView =
  | { readonly phase: 'closed' }
  | { readonly phase: 'choosing'; readonly op: 'update' | 'remove' }
  | {
      readonly phase: 'editing';
      /** The set updated; null for one being added. */
      readonly id: HeaderFooterId | null;
      readonly form: PdfHeaderFooterForm;
      readonly problem: string | null;
      /** The day the set is written for, `yyyy-mm-dd`: what each date format shows. */
      readonly date: string;
      /** Opened by Page numbers: the caret starts after the footer's page number. */
      readonly numbered: boolean;
      /** Opened by Update on another program's: the set made replaces theirs. */
      readonly replacing: boolean;
    };

export type PdfHeaderFooters = {
  readonly actions: OfficeActions;
  readonly view: PdfHeaderFooterView;
  /** The sets standing, in the order added. */
  readonly sets: readonly ShownHeaderFooter[];
  /** Whether headers and footers another program added stand on any page. */
  readonly others: boolean;
  /** How many times the pages were drawn again with the sets; every page's count. */
  readonly drawn: number;
  /** The set the dialog draws while it is open, as its fields stand; null where they make none. */
  readonly draft: HeaderFooterSet | null;
  /** Editing's question on a signed file, before the dialog opens; null where none is asked. */
  readonly invalidating: string | null;
  /** What was done, said politely. */
  readonly said: string;
  readonly change: (form: PdfHeaderFooterForm) => void;
  /** Writes the dialog's set: added, or the set updated. */
  readonly write: () => void;
  /** Opens the fields on a set chosen, or takes it out; null takes every set out. */
  readonly choose: (id: HeaderFooterId | null) => void;
  readonly editAnyway: () => void;
  readonly close: () => void;
};

const CLOSED: PdfHeaderFooterView = { phase: 'closed' };
const NO_SETS: ReadonlyMap<HeaderFooterId, HeaderFooterSet> = new Map();
const NO_ENTRIES: ReadonlyMap<HeaderFooterId, HeaderFooterEntry> = new Map();
// The set the dialog draws while it is open, under an id no set takes.
const DRAFT = 'draft';

export function usePdfHeaderFooters({
  ready,
  editing,
  documentName,
}: {
  ready: Ready | null;
  // An Editor in Editing.
  editing: boolean;
  documentName: string;
}): PdfHeaderFooters {
  const engine = ready?.engine ?? null;
  const doc = ready?.binding.doc ?? null;
  const [view, setView] = useState<PdfHeaderFooterView>(CLOSED);
  const [fileSets, setFileSets] = useState<{
    engine: Ready['engine'] | null;
    sets: ReadonlyMap<HeaderFooterId, HeaderFooterSet>;
  }>({ engine: null, sets: new Map() });
  const [entries, setEntries] = useState<ReadonlyMap<HeaderFooterId, HeaderFooterEntry>>(() =>
    doc ? PdfLiveChanges.headerFooters(doc) : NO_ENTRIES,
  );
  const [draft, setDraft] = useState<{ id: HeaderFooterId; set: HeaderFooterSet } | null>(null);
  // How many of the file's pages hold another program's, read once a file in Editing.
  const [found, setFound] = useState<{ engine: Ready['engine'] | null; pages: number }>({
    engine: null,
    pages: 0,
  });
  const [drawn, setDrawn] = useState(0);
  const [held, setHeld] = useState<{ next: () => void; sentence: string } | null>(null);
  const [said, setSaid] = useState('');
  // Leaving Editing closes the dialogs and drops what they drew.
  const [wasEditing, setWasEditing] = useState(editing);
  if (wasEditing !== editing) {
    setWasEditing(editing);
    if (!editing) {
      setView(CLOSED);
      setDraft(null);
      setHeld(null);
    }
  }
  const told = useRef('');

  // The stored file's own sets, read once a file.
  useEffect(() => {
    if (!engine) return;
    let live = true;
    void engine.headerFooters().then((read) => {
      if (!live) return;
      setFileSets({ engine, sets: read?.sets ?? new Map() });
      if (!read) debugLog('[pdf] headers-read-failed');
    });
    return () => {
      live = false;
    };
  }, [engine]);
  const own = useMemo(
    () => (fileSets.engine === engine ? fileSets.sets : NO_SETS),
    [fileSets, engine],
  );

  // The live changes' entries, as they change, whoever changed them.
  useEffect(() => {
    if (!doc) return;
    const read = () => setEntries(PdfLiveChanges.headerFooters(doc));
    read();
    const root = doc.getMap('document');
    root.observeDeep(read);
    return () => root.unobserveDeep(read);
  }, [doc]);

  // Another program's, looked for once a file as Editing is entered.
  const looked = found.engine === engine;
  useEffect(() => {
    if (!engine || !editing || looked) return;
    let live = true;
    void engine.artifactsFound().then((read) => {
      if (live) setFound({ engine, pages: read?.headers ?? 0 });
    });
    return () => {
      live = false;
    };
  }, [engine, editing, looked]);
  const others = looked && found.pages > 0 && !entries.has(HEADER_FOOTER_OTHERS);

  const sets = useMemo(() => HeaderFooter.shown(own, entries), [own, entries]);

  // What the engine draws: the sets of the live changes and the dialog's, the file's own updated or taken out hidden.
  useEffect(() => {
    if (!engine) return;
    const live = HeaderFooter.shown(new Map(), entries).filter(({ id }) => id !== draft?.id);
    const drawnSets = draft ? [...live, draft].sort((a, b) => a.set.added - b.set.added) : live;
    // The dialog replacing another program's draws the pages without theirs.
    const replacing = view.phase === 'editing' && view.replacing;
    const hidden = [
      ...new Set([
        ...entries.keys(),
        ...(draft ? [draft.id] : []),
        ...(replacing ? [HEADER_FOOTER_OTHERS] : []),
      ]),
    ].filter((id) => own.has(id) || id === HEADER_FOOTER_OTHERS);
    const key = JSON.stringify([drawnSets, hidden]);
    if (key === told.current) return;
    const first = told.current === '';
    told.current = key;
    // Nothing to draw and nothing drawn before: the pages are as the file has them.
    if (first && drawnSets.length === 0 && hidden.length === 0) return;
    void engine.showHeaderFooters(drawnSets, hidden).then(() => setDrawn((count) => count + 1));
  }, [engine, entries, own, draft, view]);
  useEffect(() => {
    told.current = '';
  }, [engine]);

  /** The fields of a set, drawn into the pages a pause after each change. */
  const stampOf = useCallback(
    (id: HeaderFooterId | null): PdfHeaderFooterStamp => {
      const kept = id ? sets.find((each) => each.id === id)?.set : undefined;
      const title = doc ? (PdfLiveChanges.properties(doc).standard.title ?? '') : '';
      return {
        date: HeaderFooter.today(new Date()),
        name: documentName,
        title,
        added: kept?.added ?? Date.now(),
      };
    },
    [sets, doc, documentName],
  );

  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const preview = useCallback(
    (id: HeaderFooterId | null, form: PdfHeaderFooterForm) => {
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(() => {
        const read = PdfHeaderFooterForm.read(form, ready?.pages.length ?? 0, stampOf(id));
        setDraft(read.ok ? { id: id ?? DRAFT, set: read.set } : null);
      }, PDF_HEADER_PREVIEW_MS);
    },
    [ready, stampOf],
  );
  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
    },
    [],
  );

  const close = useCallback(() => {
    if (timer.current) clearTimeout(timer.current);
    setDraft(null);
    setHeld(null);
    setView(CLOSED);
  }, []);

  /** Asks Editing's question on a signed file first, then does `next`. */
  const guarded = useCallback(
    (next: () => void) => {
      if (!ready) return;
      const sentence = PdfEditAnyway.asks(ready.binding.doc, ready.storedFile);
      if (sentence) setHeld({ next, sentence });
      else next();
    },
    [ready],
  );

  /**
   * Opens the fields on a set, or empty ones; `numbered`, Page numbers', the footer's centre holding the number;
   * `replacing`, Update on another program's, empty ones whose set replaces theirs.
   */
  const openFields = useCallback(
    (id: HeaderFooterId | null, numbered = false, replacing = false) => {
      const set = id ? (sets.find((each) => each.id === id)?.set ?? null) : null;
      const own = PdfHeaderFooterForm.of(set, pdfDefaultFont(readUserPreferences()));
      const form = numbered
        ? { ...own, boxes: { ...own.boxes, footerCentre: tokenText('page') } }
        : own;
      setView({
        phase: 'editing',
        id,
        form,
        problem: null,
        date: HeaderFooter.today(new Date()),
        numbered,
        replacing,
      });
      if (set) setDraft({ id: id!, set });
    },
    [sets],
  );

  /** Takes sets out, one undo step; answers how many. */
  const remove = useCallback(
    (ids: readonly HeaderFooterId[]) => {
      if (!ready || ids.length === 0) return;
      const home = ready.pages[0]?.name;
      if (!home) return;
      const changes = ids.map((id) =>
        PdfChange.removeHeaderFooter(id, own.has(id) || id === HEADER_FOOTER_OTHERS),
      );
      const refusal = ready.undo.step({ page: home }, () => {
        const result = PdfChangeset.apply(ready.binding.doc, changes, PDF_LOCAL_ORIGIN);
        return result.ok ? null : result.refusal;
      });
      if (refusal) {
        debugLog(`[pdf] header-footer-refused reason=${refusal}`);
        return;
      }
      debugLog(`[pdf] header-footer op=removed sets=${ids.length}`);
      track('Pdf', 'Removed', 'HeaderFooter');
      setSaid(PdfHeaderFooterCopy.removed(ids.length));
    },
    [ready, own],
  );

  const add = useCallback(
    (numbered: boolean) => {
      if (sets.length >= PDF_HEADER_SETS_MAX) {
        debugLog('[pdf] header-footer-refused reason=too-many');
        setSaid(PdfHeaderFooterCopy.tooMany);
        return;
      }
      guarded(() => openFields(null, numbered));
    },
    [sets.length, guarded, openFields],
  );

  /** Opens the fields on what was chosen: a set, or empty ones replacing another program's. */
  const update = useCallback(
    (id: HeaderFooterId) =>
      id === HEADER_FOOTER_OTHERS ? openFields(null, false, true) : openFields(id),
    [openFields],
  );

  const ask = useCallback(
    (op: 'update' | 'remove') => {
      const ids = [...sets.map(({ id }) => id), ...(others ? [HEADER_FOOTER_OTHERS] : [])];
      const [only] = ids;
      if (!only) return;
      if (ids.length > 1) {
        guarded(() => setView({ phase: 'choosing', op }));
        return;
      }
      guarded(() => (op === 'update' ? update(only) : remove([only])));
    },
    [sets, others, guarded, update, remove],
  );

  const choose = useCallback(
    (id: HeaderFooterId | null) => {
      if (view.phase !== 'choosing') return;
      if (view.op === 'update' && id !== null) {
        update(id);
        return;
      }
      setView(CLOSED);
      remove(
        id === null
          ? [...sets.map((each) => each.id), ...(others ? [HEADER_FOOTER_OTHERS] : [])]
          : [id],
      );
    },
    [view, sets, others, update, remove],
  );

  const change = useCallback(
    (form: PdfHeaderFooterForm) => {
      if (view.phase !== 'editing') return;
      setView({ ...view, form, problem: null });
      preview(view.id, form);
    },
    [view, preview],
  );

  const write = useCallback(() => {
    if (!ready || view.phase !== 'editing') return;
    const read = PdfHeaderFooterForm.read(view.form, ready.pages.length, stampOf(view.id));
    if (!read.ok) {
      setView({ ...view, problem: read.problem || null });
      return;
    }
    const home = ready.pages[0]?.name;
    if (!home) return;
    const id = view.id ?? HeaderFooter.fresh();
    // Replacing another program's: theirs taken out and the set added, one step.
    const changes = [
      ...(view.replacing ? [PdfChange.removeHeaderFooter(HEADER_FOOTER_OTHERS, true)] : []),
      PdfChange.headerFooter(id, read.set),
    ];
    const refusal = ready.undo.step({ page: home }, () => {
      const result = PdfChangeset.apply(ready.binding.doc, changes, PDF_LOCAL_ORIGIN);
      return result.ok ? null : result.refusal;
    });
    if (refusal) {
      debugLog(`[pdf] header-footer-refused reason=${refusal}`);
      setView({ ...view, problem: null });
      return;
    }
    const updated = view.id !== null;
    debugLog(
      `[pdf] header-footer op=${updated ? 'updated' : 'added'} sets=${sets.length + (updated ? 0 : 1)}`,
    );
    if (updated) track('Pdf', 'Changed', 'HeaderFooter');
    else track('Pdf', 'Added', 'HeaderFooter');
    setSaid(
      view.replacing
        ? PdfHeaderFooterCopy.replaced
        : updated
          ? PdfHeaderFooterCopy.updated
          : PdfHeaderFooterCopy.added,
    );
    close();
  }, [ready, view, stampOf, sets.length, close]);

  const editAnyway = useCallback(() => {
    if (!held || !ready) return;
    PdfEditAnyway.keep(ready.storedFile);
    setHeld(null);
    held.next();
  }, [held, ready]);

  const actions: OfficeActions = useMemo(() => {
    if (!ready || !editing) return {};
    const offered: OfficeActions = {
      [INSERT_HEADER_FOOTER_ADD]: { run: () => add(false) },
      [INSERT_PAGE_NUMBERS]: { run: () => add(true) },
    };
    if (sets.length === 0 && !others) return offered;
    return {
      ...offered,
      [INSERT_HEADER_FOOTER_UPDATE]: { run: () => ask('update') },
      [INSERT_HEADER_FOOTER_REMOVE]: { run: () => ask('remove') },
    };
  }, [ready, editing, sets.length, others, add, ask]);

  return {
    actions,
    view: editing ? view : CLOSED,
    sets,
    others,
    drawn,
    draft: view.phase === 'editing' ? (draft?.set ?? null) : null,
    invalidating: held?.sentence ?? null,
    said,
    change,
    write,
    choose,
    editAnyway,
    close,
  };
}

/** Each page's drawings with `every` more for each of `count` pages: what the sets drew again, on every page. */
export function withEveryPage(
  drawings: ReadonlyMap<number, number>,
  count: number,
  every: number,
): ReadonlyMap<number, number> {
  if (every === 0) return drawings;
  const sum = new Map(drawings);
  for (let index = 0; index < count; index += 1) sum.set(index, (sum.get(index) ?? 0) + every);
  return sum;
}
