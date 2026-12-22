'use client';

// The page artifacts a PDF's Editor adds over its pages, headers and footers, watermarks and backgrounds alike
// (docs/specs/035-pdf-documents/document-tools.md "The dialog", "A watermark"): an Editor's, in Editing. Those standing
// are the stored file's, read from it once, with every one added, updated or taken out here over them; the engine
// draws those of the live changes into the pages and the file's own updated or taken out without, for everyone. Add…
// opens the dialog's fields, Update… opens them on one and Remove takes one out, asking which where there are several;
// while the dialog is open its fields are drawn into the pages a pause after each change, for this person alone, until
// Add or Update writes them, one undo step. Another program's, looked for once a file as Editing is entered, are one
// more: Remove takes them out, Update replaces them with what the fields make ("Another program's headers and
// footers"). On a signed file, Editing's question comes first (signing.md "Changes after a signature").
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  PdfChangeset,
  type ArtifactsFound,
  type PdfChange,
  type PdfEngine,
} from '@livedoc/pdf-documents';
import type * as Y from 'yjs';
import { debugLog } from '@/lib/debug-log';
import { track } from '@/lib/telemetry';
import type { OfficeActions } from '@/lib/office/office-catalogue';
import { PdfEditAnyway } from './pdf-edit-anyway';
import { PDF_HEADER_PREVIEW_MS } from './pdf-header-footer';
import { PDF_LOCAL_ORIGIN } from './pdf-undo';
import type { PdfDocumentOpen } from './usePdfDocument';

type Ready = Extract<PdfDocumentOpen, { phase: 'ready' }>;

/** One artifact standing, by its id. */
export type ShownArtifact<S> = { readonly id: string; readonly set: S };

/** What the dialogs show: closed, which to update or remove, or the fields of one; `O` what the fields opened with. */
export type PdfArtifactView<F, O> =
  | { readonly phase: 'closed' }
  | { readonly phase: 'choosing'; readonly op: 'update' | 'remove' }
  | ({
      readonly phase: 'editing';
      /** The one updated; null for one being added. */
      readonly id: string | null;
      readonly form: F;
      readonly problem: string | null;
      /** Opened by Update on another program's: what the fields make replaces theirs. */
      readonly replacing: boolean;
    } & O);

/** What a kind of artifact is to the hook: how it is read, shown, written, opened and said. */
export type PdfArtifactKind<S extends { readonly added: number }, F, O, A = void> = {
  /** Another program's, as an id: taken out together. */
  readonly others: string;
  /** Which count of another program's says theirs stand. */
  readonly found: keyof ArtifactsFound;
  readonly max: number;
  /** At most one stands: Add is offered only while none does, another program's included. */
  readonly single?: true;
  readonly menu: { readonly add: string; readonly update: string; readonly remove: string };
  /** The telemetry type, and the fingerprint's name and count word: `[pdf] <log> op=… <count>=<n>`. */
  readonly track: 'HeaderFooter' | 'Watermark' | 'Background';
  readonly log: string;
  /** The fingerprint of a refusal, as its spec names it (document-tools.md "Telemetry and observability"). */
  readonly refused: string;
  readonly count: string;
  readonly copy: {
    readonly added: string;
    readonly updated: string;
    readonly replaced: string;
    readonly tooMany: string;
    readonly removed: (count: number) => string;
  };
  /** The stored file's own, read once a file; null where it cannot be read. */
  readonly fileSets: (
    engine: PdfEngine,
  ) => Promise<{ readonly sets: ReadonlyMap<string, S> } | null>;
  readonly readFailed: string;
  readonly entries: (doc: Y.Doc) => ReadonlyMap<string, S | { readonly removed: true }>;
  readonly shown: (
    file: ReadonlyMap<string, S>,
    entries: ReadonlyMap<string, S | { readonly removed: true }>,
  ) => ShownArtifact<S>[];
  readonly show: (
    engine: PdfEngine,
    shown: readonly ShownArtifact<S>[],
    hidden: string[],
  ) => Promise<void>;
  readonly put: (id: string, set: S) => PdfChange;
  readonly remove: (id: string, ofFile: boolean) => PdfChange;
  readonly fresh: () => string;
  /** The fields of one, or of a new one opened with `asked`, and what they open with. */
  readonly open: (set: S | null, asked: A) => { readonly form: F; readonly opened: O };
  /** What the fields make on a document of `pages` pages, `kept` the one updated; or the problem with them. */
  readonly read: (
    form: F,
    pages: number,
    kept: S | undefined,
    doc: Y.Doc,
  ) => { readonly ok: true; readonly set: S } | { readonly ok: false; readonly problem: string };
};

export type PdfPageArtifacts<S, F, O, A = void> = {
  readonly actions: OfficeActions;
  readonly view: PdfArtifactView<F, O>;
  /** Those standing, in the order added. */
  readonly sets: readonly ShownArtifact<S>[];
  /** Whether another program's stand on any page. */
  readonly others: boolean;
  /** How many times the pages were drawn again with them; every page's count. */
  readonly drawn: number;
  /** What the dialog draws while it is open, as its fields stand; null where they make none. */
  readonly draft: S | null;
  /** Editing's question on a signed file, before the dialog opens; null where none is asked. */
  readonly invalidating: string | null;
  /** What was done, said politely. */
  readonly said: string;
  /** Whether a new one is being written another way than as a live change. */
  readonly busy: boolean;
  readonly change: (form: F) => void;
  /** Changes the fields as they stand when it lands: for what is read or kept after a pause (a file chosen). */
  readonly amend: (patch: (form: F) => F) => void;
  /** Writes the dialog's: added, updated, or replacing another program's. */
  readonly write: () => void;
  /** Opens the fields on one chosen, or takes it out; null takes every one out. */
  readonly choose: (id: string | null) => void;
  readonly editAnyway: () => void;
  readonly close: () => void;
  /** Opens Add's fields with `asked`, as a menu item does. */
  readonly add: (asked: A) => void;
};

/**
 * Writes a new one another way than as a live change, where its fields ask so: `written`, or the problem to say; `none`
 * where it comes to nothing more than a live change, which is then made. Null where the fields do not ask.
 */
export type PdfArtifactWriteNew<S, F> = (
  form: F,
  made: { readonly id: string; readonly set: S },
) => Promise<'written' | 'none' | { readonly problem: string }> | null;

const CLOSED = { phase: 'closed' } as const;
// What the dialog draws while it is open, under an id none takes.
export const DRAFT_ARTIFACT = 'draft';

export function usePdfPageArtifacts<S extends { readonly added: number }, F, O, A = void>(
  kind: PdfArtifactKind<S, F, O, A>,
  {
    ready,
    editing,
    writeNew = null,
  }: {
    ready: Ready | null;
    // An Editor in Editing.
    editing: boolean;
    writeNew?: PdfArtifactWriteNew<S, F> | null;
  },
): PdfPageArtifacts<S, F, O, A> {
  const engine = ready?.engine ?? null;
  const doc = ready?.binding.doc ?? null;
  const [view, setView] = useState<PdfArtifactView<F, O>>(CLOSED);
  const [fileSets, setFileSets] = useState<{
    engine: Ready['engine'] | null;
    sets: ReadonlyMap<string, S>;
  }>({ engine: null, sets: new Map() });
  const [entries, setEntries] = useState<ReadonlyMap<string, S | { readonly removed: true }>>(() =>
    doc ? kind.entries(doc) : new Map(),
  );
  const [draft, setDraft] = useState<ShownArtifact<S> | null>(null);
  const [drawn, setDrawn] = useState(0);
  const [held, setHeld] = useState<{ next: () => void; sentence: string } | null>(null);
  const [said, setSaid] = useState('');
  const [busy, setBusy] = useState(false);
  // How many of the file's pages hold another program's, read once a file in Editing.
  const [found, setFound] = useState<{ engine: Ready['engine'] | null; pages: number }>({
    engine: null,
    pages: 0,
  });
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

  // The stored file's own, read once a file.
  useEffect(() => {
    if (!engine) return;
    let live = true;
    void kind.fileSets(engine).then((read) => {
      if (!live) return;
      setFileSets({ engine, sets: read?.sets ?? new Map() });
      if (!read) debugLog(kind.readFailed);
    });
    return () => {
      live = false;
    };
  }, [engine, kind]);
  const own = useMemo(
    () => (fileSets.engine === engine ? fileSets.sets : new Map<string, S>()),
    [fileSets, engine],
  );

  // The live changes' entries, as they change, whoever changed them.
  useEffect(() => {
    if (!doc) return;
    const read = () => setEntries(kind.entries(doc));
    read();
    const root = doc.getMap('document');
    root.observeDeep(read);
    return () => root.unobserveDeep(read);
  }, [doc, kind]);

  // Another program's, looked for once a file as Editing is entered.
  const looked = found.engine === engine;
  useEffect(() => {
    if (!engine || !editing || looked) return;
    let live = true;
    void engine.artifactsFound().then((read) => {
      if (live) setFound({ engine, pages: read?.[kind.found] ?? 0 });
    });
    return () => {
      live = false;
    };
  }, [engine, editing, looked, kind]);
  const others = looked && found.pages > 0 && !entries.has(kind.others);

  const sets = useMemo(() => kind.shown(own, entries), [kind, own, entries]);

  // What the engine draws: those of the live changes and the dialog's, the file's own updated or taken out hidden.
  const replacing = view.phase === 'editing' && view.replacing;
  useEffect(() => {
    if (!engine) return;
    const live = kind.shown(new Map(), entries).filter(({ id }) => id !== draft?.id);
    const drawnSets = draft ? [...live, draft].sort((a, b) => a.set.added - b.set.added) : live;
    // The dialog replacing another program's draws the pages without theirs.
    const hidden = [
      ...new Set([
        ...entries.keys(),
        ...(draft ? [draft.id] : []),
        ...(replacing ? [kind.others] : []),
      ]),
    ].filter((id) => own.has(id) || id === kind.others);
    const key = JSON.stringify([drawnSets, hidden]);
    if (key === told.current) return;
    const first = told.current === '';
    told.current = key;
    // Nothing to draw and nothing drawn before: the pages are as the file has them.
    if (first && drawnSets.length === 0 && hidden.length === 0) return;
    void kind.show(engine, drawnSets, hidden).then(() => setDrawn((count) => count + 1));
  }, [engine, entries, own, draft, replacing, kind]);
  useEffect(() => {
    told.current = '';
  }, [engine]);

  const keptOf = useCallback(
    (id: string | null) => (id ? sets.find((each) => each.id === id)?.set : undefined),
    [sets],
  );

  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const preview = useCallback(
    (id: string | null, form: F) => {
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(() => {
        if (!ready) return;
        const read = kind.read(form, ready.pages.length, keptOf(id), ready.binding.doc);
        setDraft(read.ok ? { id: id ?? DRAFT_ARTIFACT, set: read.set } : null);
      }, PDF_HEADER_PREVIEW_MS);
    },
    [ready, keptOf, kind],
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

  /** Opens the fields on one, or new ones opened with `asked`; `replacing`, new ones replacing another program's. */
  const openFields = useCallback(
    (id: string | null, asked: A, replacing = false) => {
      const set = keptOf(id) ?? null;
      const { form, opened } = kind.open(set, asked);
      setView({ phase: 'editing', id, form, problem: null, replacing, ...opened });
      if (set && id) setDraft({ id, set });
    },
    [keptOf, kind],
  );

  /** Takes some out, one undo step. */
  const remove = useCallback(
    (ids: readonly string[]) => {
      if (!ready || ids.length === 0) return;
      const home = ready.pages[0]?.name;
      if (!home) return;
      const changes = ids.map((id) => kind.remove(id, own.has(id) || id === kind.others));
      const refusal = ready.undo.step({ page: home }, () => {
        const result = PdfChangeset.apply(ready.binding.doc, changes, PDF_LOCAL_ORIGIN);
        return result.ok ? null : result.refusal;
      });
      if (refusal) {
        debugLog(`[pdf] ${kind.refused} reason=${refusal}`);
        return;
      }
      debugLog(`[pdf] ${kind.log} op=removed ${kind.count}=${ids.length}`);
      setSaid(kind.copy.removed(ids.length));
      return true;
    },
    [ready, own, kind],
  );

  const add = useCallback(
    (asked: A) => {
      if (sets.length >= kind.max) {
        debugLog(`[pdf] ${kind.refused} reason=too-many`);
        setSaid(kind.copy.tooMany);
        return;
      }
      guarded(() => openFields(null, asked));
    },
    [sets.length, guarded, openFields, kind],
  );

  /** Opens the fields on what was chosen: one standing, or new ones replacing another program's. */
  const update = useCallback(
    (id: string) =>
      id === kind.others ? openFields(null, undefined as A, true) : openFields(id, undefined as A),
    [openFields, kind],
  );

  const removed = useCallback(
    (ids: readonly string[]) => {
      if (remove(ids)) trackRemoved(kind.track);
    },
    [remove, kind],
  );

  const ask = useCallback(
    (op: 'update' | 'remove') => {
      const ids = [...sets.map(({ id }) => id), ...(others ? [kind.others] : [])];
      const [only] = ids;
      if (!only) return;
      if (ids.length > 1) {
        guarded(() => setView({ phase: 'choosing', op }));
        return;
      }
      guarded(() => (op === 'update' ? update(only) : removed([only])));
    },
    [sets, others, guarded, update, removed, kind],
  );

  const choose = useCallback(
    (id: string | null) => {
      if (view.phase !== 'choosing') return;
      if (view.op === 'update' && id !== null) {
        update(id);
        return;
      }
      setView(CLOSED);
      removed(
        id === null ? [...sets.map((each) => each.id), ...(others ? [kind.others] : [])] : [id],
      );
    },
    [view, sets, others, update, removed, kind],
  );

  const change = useCallback(
    (form: F) => {
      if (view.phase !== 'editing') return;
      setView({ ...view, form, problem: null });
      preview(view.id, form);
    },
    [view, preview],
  );
  // The fields as they stand now, for a change that lands after a pause.
  const latest = useRef(view);
  useEffect(() => {
    latest.current = view;
  }, [view]);
  const amend = useCallback(
    (patch: (form: F) => F) => {
      const now = latest.current;
      if (now.phase !== 'editing') return;
      const form = patch(now.form);
      latest.current = { ...now, form, problem: null };
      setView(latest.current);
      preview(now.id, form);
    },
    [preview],
  );

  const write = useCallback(() => {
    if (!ready || view.phase !== 'editing') return;
    const read = kind.read(view.form, ready.pages.length, keptOf(view.id), ready.binding.doc);
    if (!read.ok) {
      setView({ ...view, problem: read.problem || null });
      return;
    }
    const home = ready.pages[0]?.name;
    if (!home || busy) return;
    const id = view.id ?? kind.fresh();
    const updated = view.id !== null;
    const done = () => {
      debugLog(
        `[pdf] ${kind.log} op=${updated ? 'updated' : 'added'} ${kind.count}=${sets.length + (updated ? 0 : 1)}`,
      );
      if (updated) trackChanged(kind.track);
      else trackAdded(kind.track);
      setSaid(view.replacing ? kind.copy.replaced : updated ? kind.copy.updated : kind.copy.added);
      close();
    };
    const writeLive = () => {
      // Replacing another program's: theirs taken out and this one added, one step.
      const changes = [
        ...(view.replacing ? [kind.remove(kind.others, true)] : []),
        kind.put(id, read.set),
      ];
      const refusal = ready.undo.step({ page: home }, () => {
        const result = PdfChangeset.apply(ready.binding.doc, changes, PDF_LOCAL_ORIGIN);
        return result.ok ? null : result.refusal;
      });
      if (!refusal) return done();
      debugLog(`[pdf] ${kind.refused} reason=${refusal}`);
      setView({ ...view, problem: null });
    };
    const elsewhere =
      updated || view.replacing ? null : writeNew?.(view.form, { id, set: read.set });
    if (!elsewhere) return writeLive();
    setBusy(true);
    void elsewhere
      .then((answer) => {
        if (answer === 'written') return done();
        if (answer === 'none') return writeLive();
        setView((now) => (now.phase === 'editing' ? { ...now, problem: answer.problem } : now));
      })
      .finally(() => setBusy(false));
  }, [ready, view, keptOf, sets.length, close, kind, busy, writeNew]);

  const editAnyway = useCallback(() => {
    if (!held || !ready) return;
    PdfEditAnyway.keep(ready.storedFile);
    setHeld(null);
    held.next();
  }, [held, ready]);

  const actions: OfficeActions = useMemo(() => {
    if (!ready || !editing) return {};
    const offered: OfficeActions =
      kind.single && (sets.length > 0 || others)
        ? {}
        : { [kind.menu.add]: { run: () => add(undefined as A) } };
    if (sets.length === 0 && !others) return offered;
    return {
      ...offered,
      [kind.menu.update]: { run: () => ask('update') },
      [kind.menu.remove]: { run: () => ask('remove') },
    };
  }, [ready, editing, sets.length, others, add, ask, kind]);

  return {
    actions,
    view: editing ? view : CLOSED,
    sets,
    others,
    drawn,
    draft: view.phase === 'editing' ? (draft?.set ?? null) : null,
    invalidating: held?.sentence ?? null,
    said,
    busy,
    change,
    amend,
    write,
    choose,
    editAnyway,
    close,
    add,
  };
}

/** Counted as one of the closed telemetry pairs, each written whole (telemetry.md). */
function trackAdded(type: PdfArtifactKind<{ added: number }, unknown, unknown>['track']): void {
  if (type === 'Watermark') track('Pdf', 'Added', 'Watermark');
  else if (type === 'Background') track('Pdf', 'Added', 'Background');
  else track('Pdf', 'Added', 'HeaderFooter');
}

function trackChanged(type: PdfArtifactKind<{ added: number }, unknown, unknown>['track']): void {
  if (type === 'Watermark') track('Pdf', 'Changed', 'Watermark');
  else if (type === 'Background') track('Pdf', 'Changed', 'Background');
  else track('Pdf', 'Changed', 'HeaderFooter');
}

function trackRemoved(type: PdfArtifactKind<{ added: number }, unknown, unknown>['track']): void {
  if (type === 'Watermark') track('Pdf', 'Removed', 'Watermark');
  else if (type === 'Background') track('Pdf', 'Removed', 'Background');
  else track('Pdf', 'Removed', 'HeaderFooter');
}

/** Each page's drawings with `every` more for each of `count` pages: what the artifacts drew again, on every page. */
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
