'use client';

// Opening a PDF document on its surface (docs/specs/035-pdf-documents/opening.md "While it opens";
// live-editing-and-storage.md "The layout"): read the live changes, which name the stored file; fetch that file; open
// it in the engine's worker; only then load the live changes and bind them. Each state is logged, and a refusal is
// named. A change the room refuses is dropped (live-editing-and-storage.md "Limits"): the live changes are read and
// bound again, what was made since the refused one settled on them, the pages staying as drawn. A stored file replaced is opened in place,
// and what the room had not confirmed is made again on it ("A change carried across a replacement").
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type * as Y from 'yjs';
import type { BlobKey } from '@livedoc/document';
import {
  CALCULATION_ORDER_ENTRY,
  PageBoxes,
  PageContent,
  FileFieldChanges,
  PdfLiveChanges,
  PdfPermissions,
  type Box,
  type InsertedPage,
  type PageInfo,
  type PageLabelPlace,
  type PageName,
  type PdfOpened,
  type UnconfirmedChange,
} from '@livedoc/pdf-documents';
import type { PdfDocumentScope, PdfStateRead } from '@/lib/api/pdf-documents';
import { ApiError } from '@/lib/api-client';
import { debugLog } from '@/lib/debug-log';
import { track } from '@/lib/telemetry';
import { carryPdfChanges } from './pdf-carry';
import type { PdfEngineClient } from './pdf-engine-client';
import { LIVE_TAB_ID_TAKEN } from '@livedoc/api-schema';
import type { LiveTabStop } from '@/lib/live-tab/live-tab-room-types';
import type { PdfDocumentRefusal } from './pdf-document-bus';
import type { PdfDocumentDeps, PdfFileRead } from './pdf-document-deps';
import type { BindPdfLiveChanges, PdfLiveBinding } from './pdf-live-binding';
import { pdfPageDrawer, type PdfPageDrawer } from './pdf-page-drawer';
import { PdfFileLabels, pdfLabelsShown, relabelled } from './pdf-page-labels';
import {
  pdfOpenedFormType,
  pdfOpenedType,
  type PdfOpenOutcome,
  type PdfSurfaceRefusal,
} from './pdf-refusals';
import { pdfUndo, type PdfUndo } from './pdf-undo';
import { PdfPasswordHandoff } from './pdf-password-handoff';

export type PdfDocumentOpen =
  | { phase: 'opening' }
  | {
      phase: 'ready';
      /** The pages in the live order (organising-pages.md "Together"). */
      pages: readonly PageInfo[];
      /** The stored file's pages by name, in its own order: where each page stands until it is moved. */
      storedPages: readonly PageName[];
      /** Each stored page's own turn, as the file holds it (organising-pages.md "Rotating, cropping and resizing"). */
      storedTurns: ReadonlyMap<PageName, PageInfo['rotation']>;
      storedFile: BlobKey;
      bytes: number;
      /** The PDF version the file names, as "1.7"; null where it names none. */
      version: string | null;
      /** Its interactive form: none, fields, or an XFA form (fields.md "XFA"). */
      form: 'none' | 'fields' | 'xfa';
      /** Whether the file is protected: opened with a password, or its permissions limited (opening.md "Passwords"). */
      protected: boolean;
      /** What the file asks of its reader, for the password it was opened with (opening.md "Passwords"). */
      permissions: PdfPermissions;
      /**
       * Gives the engine the permissions password: true where it lifts every limit, which go for this person for the
       * session; false, the limits kept, where it does not.
       */
      liftLimits: (password: string) => Promise<boolean>;
      /** Whether the file was read only by rebuilding it, known once the first page shows (opening.md "Damaged files"). */
      repaired: boolean;
      /** The conformance claims the file makes, known once the first page shows (saving.md "Conformance claims"). */
      conformanceClaims: readonly string[];
      engine: PdfEngineClient;
      drawer: PdfPageDrawer;
      binding: PdfLiveBinding;
      /**
       * This person's undo on these live changes ("Undo"). Each binding has its own, so a replaced stored file or a
       * dropped change ends the steps before it.
       */
      undo: PdfUndo;
      /**
       * Listen for changes made here that could not be placed on a replaced stored file, by their count; the same
       * across bindings, and what nobody has heard yet is told to the first to listen.
       */
      onLost: (listener: (count: number) => void) => () => void;
      /** Listen for a change made here being dropped because the room refused it; the same across bindings. */
      onDropped: (listener: (refusal: PdfDocumentRefusal) => void) => () => void;
    }
  /**
   * The file asks for an open password (opening.md "Passwords"): the engine holds it and waits. `tries`: how many
   * given so far did not open it. `unlock` gives the engine a password and settles once it has answered.
   */
  | {
      phase: 'locked';
      storedFile: BlobKey;
      tries: number;
      unlock: (password: string) => Promise<void>;
    }
  // `storedFile`: the bytes are held and can be downloaded as they came.
  | { phase: 'refused'; refusal: PdfSurfaceRefusal; storedFile: BlobKey | null }
  // The tab is no longer a PDF tab of this document.
  | { phase: 'gone' }
  // The surface could not reach what it needs: "This tab couldn't load."
  | { phase: 'failed' };

const OPENING: PdfDocumentOpen = { phase: 'opening' };

const codeOf = (error: unknown): string | null => (error instanceof ApiError ? error.code : null);

/** What the engine answers once it has a password it can open the file with, or a refusal. */
type PdfUnlocked = Exclude<PdfOpened, { needsPassword: true }>;

const asksPassword = (opened: PdfOpened): opened is Extract<PdfOpened, { needsPassword: true }> =>
  !opened.ok && opened.needsPassword === true;

export function usePdfDocument(
  scope: PdfDocumentScope,
  bind: BindPdfLiveChanges,
  // Bumped to read once more ("Try again").
  attempt: number,
  deps: PdfDocumentDeps,
): PdfDocumentOpen {
  const { ownerId, documentId, tabId, shareCode } = scope;
  // What the open of this tab, at this attempt, has come to; until it says, the PDF is opening.
  const opening = `${documentId}:${tabId}:${attempt}`;
  const [shown, setShown] = useState<{ of: string; open: PdfDocumentOpen } | null>(null);
  // Read as each open begins: a surface is keyed by its tab, so neither changes under an open that is under way.
  const latest = useRef({ bind, deps });
  useLayoutEffect(() => {
    latest.current = { bind, deps };
  });

  useEffect(() => {
    const where: PdfDocumentScope = { ownerId, documentId, tabId, shareCode };
    const { bind: bindLive, deps: from } = latest.current;
    let cancelled = false;
    // The engine whose pages are shown, or that is opening the file; and the live changes bound to them.
    let engine: PdfEngineClient | null = null;
    let binding: PdfLiveBinding | null = null;
    let undo: PdfUndo | null = null;
    const dropped = new Set<(refusal: PdfDocumentRefusal) => void>();
    const onDropped = (listener: (refusal: PdfDocumentRefusal) => void) => {
      dropped.add(listener);
      return () => dropped.delete(listener);
    };
    const lostListeners = new Set<(count: number) => void>();
    let untold = 0;
    const onLost = (listener: (count: number) => void) => {
      lostListeners.add(listener);
      const count = untold;
      untold = 0;
      if (count > 0) listener(count);
      return () => lostListeners.delete(listener);
    };
    const tellLost = (count: number) => {
      if (lostListeners.size === 0) untold += count;
      else if (count > 0) for (const listener of [...lostListeners]) listener(count);
    };
    const show = (next: PdfDocumentOpen) => {
      if (cancelled) return;
      const name = next.phase === 'refused' ? `refused name=${next.refusal}` : next.phase;
      debugLog(`[pdf] surface ${name} tab=${tabId}`);
      setShown({ of: opening, open: next });
    };
    // Asks this person for the open password until the engine opens the file or refuses it; the password goes to the
    // engine and nowhere else, never logged or kept here.
    const passwordGiven = (client: PdfEngineClient, storedFile: BlobKey) =>
      new Promise<PdfUnlocked>((resolve) => {
        const ask = (tries: number) =>
          show({
            phase: 'locked',
            storedFile,
            tries,
            unlock: async (password) => {
              const answer = await client.unlock(password);
              if (cancelled) return;
              if (answer.ok || !answer.needsPassword) return resolve(answer);
              debugLog(`[pdf] password-wrong tab=${tabId}`);
              ask(tries + 1);
            },
          });
        debugLog(`[pdf] password-asked tab=${tabId}`);
        ask(0);
      });
    // The open password this person set on the file a moment ago, handed to its engine once
    // (redaction-and-protection.md "Writing it"); null where none was, or it does not open the file.
    const passwordHanded = async (client: PdfEngineClient, storedFile: BlobKey) => {
      const password = PdfPasswordHandoff.take(storedFile);
      if (password === null) return null;
      const answer = await client.unlock(password);
      if (!answer.ok && answer.needsPassword) return null;
      debugLog(`[pdf] password-handed tab=${tabId}`);
      return answer;
    };
    const readState = async (): Promise<PdfStateRead | null> => {
      try {
        return await from.loadState(where);
      } catch (error) {
        show(codeOf(error) === 'pdf_not_found' ? { phase: 'gone' } : { phase: 'failed' });
        return null;
      }
    };

    // Opens the stored file the state names and binds the state to it. `shown`: the engine of the pages still on
    // screen, which stay until the new file's are ready ("Replacing the stored file"), then end with it.
    // `carrying`: what the room had not confirmed on the file these pages replace.
    const open = async (
      read: PdfStateRead,
      shown: PdfEngineClient | null,
      started: number,
      carrying: readonly UnconfirmedChange[] = [],
    ) => {
      // What is on screen ends when this open does, however it ends.
      const ending = <T>(result: T): T => {
        shown?.terminate();
        return result;
      };
      // Counted once per open (opening.md "Telemetry and observability"): a replaced stored file is no new open.
      const counted = (outcome: PdfOpenOutcome) => {
        if (!shown && !cancelled) track('Pdf', 'Opened', pdfOpenedType(outcome));
      };
      const storedFile = read.storedFile;
      let file: PdfFileRead;
      try {
        file = await from.readFile(where, storedFile);
      } catch (error) {
        const code = codeOf(error);
        if (code === 'blob_missing' || code === 'files_unavailable') {
          counted(code);
          return ending(show({ phase: 'refused', refusal: code, storedFile: null }));
        }
        return ending(show({ phase: 'failed' }));
      }
      if (cancelled) return ending(undefined);
      const size = file.bytes;
      const fetched = Date.now();
      const { engine: client, opened: opening } = file.open(() => {
        // Only the engine whose pages are shown says so: one ended for its successor stopped on purpose.
        if (engine === client) show({ phase: 'refused', refusal: 'pdf_stopped', storedFile });
      });
      const first = await opening;
      if (cancelled) return ending(client.terminate());
      engine = client;
      const opened = asksPassword(first)
        ? ((await passwordHanded(client, storedFile)) ?? (await passwordGiven(client, storedFile)))
        : first;
      const asked = opened !== first;
      if (!opened.ok) {
        counted(opened.refusal);
        return ending(show({ phase: 'refused', refusal: opened.refusal, storedFile }));
      }
      counted(asked ? 'password' : 'read');
      // fields.md "Telemetry and observability": the file's form, once per open.
      if (!shown) track('Pdf', 'Opened', pdfOpenedFormType(opened.document.form));
      debugLog(
        `[pdf] opened pages=${opened.pages.length} bytes=${size} ranged=false ms=${Date.now() - started} read=${fetched - started} engine=${Date.now() - fetched}`,
      );
      let drawer = pdfPageDrawer(client);
      // organising-pages.md "Together": the pages as the engine holds them, in the live order. The stored file's own
      // order names them; each change to where a page stands, whether it is deleted, how it is turned or cropped or
      // which pages are inserted, puts them in order again, whoever made it, one at a time.
      const storedNames: readonly PageName[] = opened.pages.map(({ name }) => name);
      const storedTurns = new Map(opened.pages.map(({ name, rotation }) => [name, rotation]));
      let pages: readonly PageInfo[] = opened.pages;
      // The sheets and crop boxes the engine was last handed, by page name.
      let sheetsShown: ReadonlyMap<PageName, Box> = new Map();
      let cropsShown: ReadonlyMap<PageName, Box> = new Map();
      // The replaced pages' content the engine was last handed, as one key.
      let contentsShown = '';
      // building-fields.md "The field tools": the fields built the file shown holds, as one text.
      let builtShown = '[]';
      let tabsShown = '[]';
      let calculationShown = 'null';
      // A file with no form has one once a field is built.
      const formWith = (built: number) =>
        built > 0 && opened.document.form === 'none' ? ('fields' as const) : opened.document.form;
      const sameBoxes = (a: ReadonlyMap<PageName, Box>, b: ReadonlyMap<PageName, Box>) =>
        a.size === b.size && [...a].every(([name, box]) => PageBoxes.same(b.get(name), box));
      const boxesOf = (doc: PdfLiveBinding['doc'], kind: 'media' | 'crop') =>
        new Map(
          [...PdfLiveChanges.pageBoxes(doc)].flatMap(([name, set]) =>
            set[kind] ? [[name, set[kind]] as const] : [],
          ),
        );
      // organising-pages.md "Page labels": the file's own ranges, known at once where it labels no page, else read
      // once the first page shows; until then the labels shown are the file's by place.
      let fileLabels: readonly PageLabelPlace[] | null = opened.pages.some(({ label }) => label)
        ? null
        : [];
      let arranging: Promise<void> = Promise.resolve();
      // organising-pages.md "In the file": the PDFs pages were inserted from, and the PDFs and pictures replaced
      // pages take, handed to the engine once each.
      const filesHanded = new Set<string>();
      const filesOf = async (
        inserted: readonly InsertedPage[],
        replaced: ReadonlyMap<PageName, PageContent>,
      ) => {
        const files = new Map<string, Uint8Array>();
        const keys = [
          ...inserted.flatMap(({ from: source }) => ('file' in source ? [source.file] : [])),
          ...[...replaced.values()].map(PageContent.key),
        ];
        let unread = 0;
        for (const key of keys) {
          if (filesHanded.has(key) || files.has(key)) continue;
          try {
            files.set(key, await from.readBlob(where, key));
          } catch {
            unread += 1;
          }
        }
        // Asked again on the next arrangement: the pages stay as they were shown meanwhile.
        if (unread > 0) debugLog(`[pdf] pages-file-unread count=${unread}`);
        return files;
      };
      const arrangeFor = (doc: PdfLiveBinding['doc']): Promise<void> =>
        (arranging = arranging.then(async () => {
          if (fileLabels && !PdfFileLabels.held(doc))
            PdfFileLabels.hold(doc, storedNames, fileLabels);
          const wanted = PdfLiveChanges.pageOrder(doc, storedNames);
          const labels = pdfLabelsShown(doc, wanted);
          const turns = PdfLiveChanges.pageTurns(doc);
          const sheets = boxesOf(doc, 'media');
          const crops = boxesOf(doc, 'crop');
          // organising-pages.md "In the file": the inserted pages the engine writes into the file it shows.
          const inserted = PdfLiveChanges.insertedPages(doc, storedNames);
          // organising-pages.md "Deleting, extracting and replacing": the content each replaced page takes.
          const replaced = PdfLiveChanges.pageContents(doc);
          const contents = PageContent.keyOf(replaced);
          // building-fields.md "In the file": the fields built, written into the file shown after its pages.
          const builtFields = PdfLiveChanges.builtFields(doc);
          // building-fields.md "A field of the file": the file's own fields changed, written onto them.
          const fileFields = PdfLiveChanges.fileFieldChanges(doc);
          const fileFieldsRemoved = new Set(
            [...PdfLiveChanges.removed(doc)].flatMap(([id, kind]) =>
              kind === 'field' && FileFieldChanges.isId(id) ? [id] : [],
            ),
          );
          const built = JSON.stringify([...builtFields, ...fileFields, ...fileFieldsRemoved]);
          // building-fields.md "Tab order and calculation order": each page's tab order set, the fields read in it.
          const tabs = PdfLiveChanges.pageTabs(doc);
          const tabbed = JSON.stringify([...tabs]);
          const calculationOrder = PdfLiveChanges.calculationOrder(doc);
          const calculated = JSON.stringify(calculationOrder);
          const same =
            contents === contentsShown &&
            built === builtShown &&
            tabbed === tabsShown &&
            calculated === calculationShown &&
            wanted.length === pages.length &&
            wanted.every(
              (name, at) =>
                pages[at]?.name === name &&
                pages[at].rotation === (turns.get(name) ?? storedTurns.get(name) ?? 0),
            ) &&
            sameBoxes(sheets, sheetsShown) &&
            sameBoxes(crops, cropsShown);
          if (cancelled) return;
          if (same) {
            // The labels alone may have changed: nothing is drawn again.
            const labelled = relabelled(pages, labels);
            if (labelled !== pages && current?.binding.doc === doc)
              show((current = { ...current, pages: (pages = labelled) }));
            return;
          }
          const files = await filesOf(inserted, replaced);
          if (cancelled) return;
          const now = await client.arrangePages(
            wanted,
            { turns, sheets, crops },
            {
              inserted,
              replaced,
              builtFields,
              fileFields,
              fileFieldsRemoved,
              tabs,
              calculationOrder,
            },
            files.size > 0 ? files : undefined,
          );
          for (const key of files.keys()) filesHanded.add(key);
          if (cancelled) return;
          if (!now) {
            debugLog(`[pdf] pages-refused reason=arrange count=${wanted.length}`);
            return;
          }
          pages = relabelled(now, labels);
          sheetsShown = sheets;
          cropsShown = crops;
          contentsShown = contents;
          builtShown = built;
          tabsShown = tabbed;
          calculationShown = calculated;
          // Each page is drawn again where it now stands: a draw asked before the move would show another page.
          drawer = pdfPageDrawer(client);
          const form = formWith(builtFields.size);
          if (current?.binding.doc === doc) show((current = { ...current, pages, drawer, form }));
        }));
      // What the file asks, lifted by its permissions password; and the pages as last shown, to show again lifted.
      let permissions = opened.document.permissions;
      let current: Extract<PdfDocumentOpen, { phase: 'ready' }> | null = null;
      let repaired = false;
      let conformanceClaims: readonly string[] = [];
      const liftLimits = async (password: string): Promise<boolean> => {
        const answer = await client.unlock(password);
        if (!answer.ok || !PdfPermissions.asksNothing(answer.document.permissions)) {
          debugLog(`[pdf] limits-wrong tab=${tabId}`);
          return false;
        }
        debugLog(`[pdf] limits-lifted tab=${tabId}`);
        permissions = answer.document.permissions;
        // Reached only from the pages shown, so they are there to show again.
        show((current = { ...current!, permissions }));
        return true;
      };
      // The live changes bound to the pages that are open. A refusal of a change of this binding, or its id, binds anew;
      // the stored file replaced opens the new one in place.
      const showBound = (bound: PdfLiveBinding) => {
        binding = bound;
        const pagesRoot = bound.doc.getMap('pages');
        const fieldsRoot = bound.doc.getMap('fields');
        const documentRoot = bound.doc.getMap('document');
        const rearrange = () => void arrangeFor(bound.doc);
        // building-fields.md "Tab order and calculation order": the calculation order set, of the document root.
        const reordered = (event: Y.YMapEvent<unknown>) => {
          if (event.keysChanged.has(CALCULATION_ORDER_ENTRY)) rearrange();
        };
        pagesRoot.observeDeep(rearrange);
        fieldsRoot.observeDeep(rearrange);
        documentRoot.observe(reordered);
        // Pages still shown from another stored file: this binding follows a replacement, which ended the steps before.
        const steps = pdfUndo(bound.doc, { replaced: shown !== null });
        undo = steps;
        const offRefused = bound.onRefused((why) => {
          stopHearing();
          void refresh(bound, why);
        });
        const offMoved = bound.onMoved(() => {
          stopHearing();
          void refresh(bound, null);
        });
        const stopHearing = () => {
          offRefused();
          offMoved();
          pagesRoot.unobserveDeep(rearrange);
          fieldsRoot.unobserveDeep(rearrange);
          documentRoot.unobserve(reordered);
        };
        current = {
          phase: 'ready',
          pages,
          storedPages: storedNames,
          storedTurns,
          storedFile,
          bytes: size,
          version: opened.document.version,
          protected: opened.document.encrypted,
          form: formWith(PdfLiveChanges.builtFields(bound.doc).size),
          permissions,
          liftLimits,
          repaired,
          conformanceClaims,
          engine: client,
          drawer,
          binding: bound,
          undo: steps,
          onLost,
          onDropped,
        };
        show(current);
      };
      // What was not confirmed, here or in a local copy left behind on another stored file, made again on these.
      const carry = (bound: PdfLiveBinding, unconfirmed: readonly UnconfirmedChange[]) =>
        carryPdfChanges(bound.doc, [...unconfirmed, ...bound.left], {
          pages,
          fileMarks: (index) => client.fileMarks(index),
        });
      // The binding's changes no longer stand: one was refused or their client id was (`why`), or the stored file was
      // replaced. The state is read again as the room holds it; the new binding settles what was made here since a
      // refusal, and what this browser had not confirmed is carried across a replacement. An id refused loses nothing,
      // so nobody is told.
      const refresh = async (old: PdfLiveBinding, why: LiveTabStop | null) => {
        const refusal = why === LIVE_TAB_ID_TAKEN ? null : why;
        if (refusal) debugLog(`[pdf] change-dropped tab=${tabId} name=${refusal}`);
        const unconfirmed = refusal ? [] : old.unconfirmed();
        const told = () => {
          if (refusal) for (const listener of [...dropped]) listener(refusal);
        };
        binding = null;
        undo?.destroy();
        undo = null;
        const past = why ? old.past?.() : undefined;
        if (!past) await old.discard();
        if (cancelled) return;
        const again = await readState();
        if (!again || cancelled) {
          // What a new binding would have settled waits in the local copy for the next open.
          if (past) old.close();
          return;
        }
        if (again.storedFile !== storedFile) {
          if (past) await old.discard();
          told();
          return open(again, client, Date.now(), unconfirmed);
        }
        let next: PdfLiveBinding;
        try {
          next = await bindLive(again, past);
        } catch {
          if (past) old.close();
          return show({ phase: 'failed' });
        }
        // The new binding settled them itself where it took over from the old one.
        const lost = await carry(next, past ? [] : unconfirmed);
        await arrangeFor(next.doc);
        if (cancelled) return next.close();
        showBound(next);
        told();
        tellLost(lost);
      };
      // No live change is loaded until the engine has opened the file (opening.md "Passwords").
      let bound: PdfLiveBinding;
      try {
        bound = await bindLive(read);
      } catch {
        return ending(show({ phase: 'failed' }));
      }
      const lost = await carry(bound, carrying);
      await arrangeFor(bound.doc);
      if (cancelled) return ending(bound.close());
      shown?.terminate();
      showBound(bound);
      tellLost(lost);
      // Asked once the first page shows: asking reads the whole file a second time (opening.md "Damaged files").
      await drawer.firstDrawn();
      if (!fileLabels) {
        fileLabels = (await client.pageLabels()) ?? null;
        if (cancelled || engine !== client) return;
        if (binding) void arrangeFor(binding.doc);
      }
      const claims = await client.conformanceClaims();
      if (cancelled || engine !== client) return;
      if (claims.length > 0) {
        debugLog(`[pdf] conformance-claimed tab=${tabId} claims=${claims.length}`);
        conformanceClaims = claims;
        show((current = { ...current!, conformanceClaims }));
      }
      if (!(await client.repaired()) || cancelled || engine !== client) return;
      debugLog(`[pdf] repaired tab=${tabId}`);
      counted('repaired');
      repaired = true;
      show((current = { ...current!, repaired }));
    };

    const run = async () => {
      const started = Date.now();
      const read = await readState();
      if (read) await open(read, null, started);
    };
    void run();
    return () => {
      cancelled = true;
      binding?.close();
      undo?.destroy();
      engine?.terminate();
      dropped.clear();
      lostListeners.clear();
    };
  }, [ownerId, documentId, tabId, shareCode, opening]);

  return shown?.of === opening ? shown.open : OPENING;
}
