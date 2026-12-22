'use client';

// Tools > Compare on a PDF's surface (docs/specs/035-pdf-documents/document-tools.md "Comparing"): everyone's who may
// read both. The item opens the dialog; a PDF file chosen is the left side and this PDF now, its bake, the right; each
// opens in an engine of its own, a protected one asking its password in the dialog; their texts are read and compared
// in the right side's worker, and the view opens over the window. Too different, or unreadable, is said in the dialog.
// Two too different to match page by page keep both engines, so Compare text only compares them again as they were
// read. Cancel, or closing the view, ends both engines; a comparison cancelled meanwhile is never shown.
import { useCallback, useMemo, useRef, useState } from 'react';
import type { PdfEngineClient, PdfEngineStop } from './pdf-engine-client';
import { chosenOf } from './chosen-file';
import type { OfficeActions } from '@/lib/office/office-catalogue';
import { debugLog } from '@/lib/debug-log';
import { track } from '@/lib/telemetry';
import { bakeForDownload } from './download-pdf';

/** What this PDF now is baked from, as Download > PDF bakes it. */
export type CompareNow = Parameters<typeof bakeForDownload>[0];
import {
  compareCut,
  compareOptionsOf,
  PDF_COMPARE_OPTIONS_KEY,
  withObjects,
  type CompareOptions,
  compareSides,
  compareSummary,
  openSide,
  PDF_COMPARE_COPY,
  readSideTexts,
  unlockSide,
  type CompareEngine,
  type CompareSide,
  type SideOpened,
} from './pdf-compare';
import { COMPARE } from './pdf-menus';
import { useLocalStorageValue, writeLocalStorageValue } from '@/hooks/ui/useLocalStorageValue';
import {
  browserCombineDocuments,
  combineDocumentKind,
  combineDocumentRowName,
  readCombineDocumentTabs,
  writeCombineDocument,
  writeStandingPdf,
  type CombineDocumentDeps,
  type CombineDocumentWritten,
} from './pdf-combine-documents';
import { signedVersionName } from './pdf-signatures';
import { signedVersionBytes, type PdfVersion } from './pdf-version';
import type { PdfDocumentPlace } from './usePdfDocumentSource';
import type { PdfCombineFiles } from './usePdfCombineFiles';
import type { TabSummary } from '@livedoc/api-schema';
import type { FileSignature } from '@livedoc/pdf-documents';

type Side = 'left' | 'right';

/**
 * Where the dialog is: choosing (with what stopped the last try, and whether the two it read may be compared as text
 * only), comparing, or asking a side's password.
 */
export type CompareAsking =
  | { readonly step: 'choosing'; readonly problem: string | null; readonly offersTextOnly?: true }
  | { readonly step: 'comparing' }
  | {
      readonly step: 'password';
      readonly side: Side;
      readonly name: string;
      readonly wrong: boolean;
    };

/** A comparison shown over the window. */
export type PdfCompareShown = {
  readonly left: CompareSide;
  readonly right: CompareSide;
  readonly differences: Extract<
    Awaited<ReturnType<typeof compareSides>>,
    { ok: true }
  >['differences'];
  readonly rows: Extract<Awaited<ReturnType<typeof compareSides>>, { ok: true }>['rows'];
  readonly line: string;
  readonly summary: string;
  readonly cut: boolean;
  /** Compared as text only: page i beside page i, a page past the other side's last beside none. */
  readonly textOnly: boolean;
  /** This document's name, which the report's file is named after. */
  readonly documentName: string;
};

export type PdfComparing = {
  /** The dialog; null while it is closed. */
  readonly asking: CompareAsking | null;
  readonly chooseFile: (files: readonly File[]) => void;
  /** The Options, remembered in this browser, and their change. */
  readonly options: CompareOptions;
  readonly setOptions: (options: CompareOptions) => void;
  /** Whether the person's documents are listed, to choose one from; null where none are offered. */
  readonly choosingDocument: boolean | null;
  readonly chooseDocument: (choosing: boolean) => void;
  /** The chooser's side: whose documents, a document's PDF tabs, and the tab chosen compared. */
  readonly documents: Pick<PdfCombineFiles, 'place' | 'documentTabs' | 'addDocument'>;
  /** Compare with now, from a signature's row; null where the stored file cannot be read. */
  readonly compareSigned: ((signature: FileSignature) => void) | null;
  /** Compare with now, from a version's row in version history: the version by its name, as it stood. */
  readonly compareVersion: (name: string, version: PdfVersion) => void;
  readonly unlock: (password: string) => void;
  /** The two read, too different to match page by page, compared again as text only. */
  readonly compareTextOnly: () => void;
  readonly cancel: () => void;
  /** The view; null while none is open. */
  readonly shown: PdfCompareShown | null;
  readonly close: () => void;
};

export type CompareEngineClient = CompareEngine & Pick<PdfEngineClient, 'terminate'>;

/** What this PDF is compared with: its kind (as it is counted), its name, its bytes, and its bake once a password. */
type Other = {
  readonly kind: 'File' | 'Signed' | 'Document' | 'Version';
  readonly name: string;
  readonly bytes: Promise<Uint8Array<ArrayBuffer> | null>;
  /** A protected PDF document with live changes: its stored file opened, its bake made once its password is given. */
  readonly bake?: (password: string) => Promise<Uint8Array<ArrayBuffer> | null>;
};

// A comparison under way: its two engines, the bytes each opens, and each side's pages once open.
type Run = {
  readonly id: number;
  readonly other: Other;
  readonly options: CompareOptions;
  readonly names: Record<Side, string>;
  readonly engines: Record<Side, CompareEngineClient>;
  readonly opened: Partial<Record<Side, SideOpened>>;
  readonly documentName: string;
  /** Both sides read, once they are. */
  read?: readonly [CompareSide, CompareSide];
};

const SIDES: readonly Side[] = ['left', 'right'];

type StandingPdf = Extract<CombineDocumentWritten, { ok: true }>;

/** A version reads itself, whatever scope it is asked with. */
const VERSION_SCOPE = { ownerId: '', documentId: '', tabId: '', shareCode: null };

export function usePdfCompare({
  now,
  startEngine,
  readStored = null,
  place = null,
  documents: documentsGiven,
  documentTabs: documentTabsGiven,
}: {
  /** The stored file's bytes, read again, for a signed version; null until one is known. */
  readStored?: (() => Promise<Uint8Array<ArrayBuffer>>) | null;
  /** This document and its owner, for A PDF document…; null offers none. */
  place?: PdfDocumentPlace | null;
  /** How another document is read and written as PDF; the browser's where none is given. */
  documents?: CombineDocumentDeps;
  documentTabs?: (documentId: string) => Promise<readonly TabSummary[] | null>;
  /** This PDF now, every live change baked in when read; null until the PDF is open. */
  now: CompareNow | null;
  startEngine: (onStopped: (reason: PdfEngineStop) => void) => CompareEngineClient;
}): { actions: OfficeActions; comparing: PdfComparing } {
  const readNow = useMemo(() => (now ? () => bakeForDownload(now) : null), [now]);
  const [asking, setAsking] = useState<CompareAsking | null>(null);
  const [shown, setShown] = useState<PdfCompareShown | null>(null);
  const [choosingDocument, setChoosingDocument] = useState(false);
  const stored = useLocalStorageValue(PDF_COMPARE_OPTIONS_KEY);
  const options = useMemo(() => compareOptionsOf(stored), [stored]);
  const setOptions = useCallback(
    (next: CompareOptions) => writeLocalStorageValue(PDF_COMPARE_OPTIONS_KEY, JSON.stringify(next)),
    [],
  );
  const documents = useMemo(() => documentsGiven ?? browserCombineDocuments(), [documentsGiven]);
  const ownerId = place?.ownerId ?? '';
  const readTabs = useMemo(
    () => documentTabsGiven ?? ((id: string) => readCombineDocumentTabs(ownerId, id)),
    [documentTabsGiven, ownerId],
  );
  const run = useRef<Run | null>(null);
  const runs = useRef(0);

  const end = useCallback((ending: Run | null) => {
    if (!ending) return;
    for (const side of SIDES) ending.engines[side].terminate();
    if (run.current === ending) run.current = null;
  }, []);

  const stop = useCallback(
    (problem: string | null) => {
      end(run.current);
      setAsking(problem === null ? null : { step: 'choosing', problem });
    },
    [end],
  );

  // Two sides read, compared as `options` ask, and the view opened; too different, the dialog offers text only.
  const show = useCallback(
    async (
      current: Run,
      [left, right]: readonly [CompareSide, CompareSide],
      options: CompareOptions,
    ) => {
      const compared = await compareSides(left, right, options);
      if (run.current !== current) return;
      if (!compared) return stop(PDF_COMPARE_COPY.unreadable);
      if (!compared.ok)
        return setAsking({
          step: 'choosing',
          problem: PDF_COMPARE_COPY.tooDifferent,
          offersTextOnly: true,
        });
      const differences = options.textOnly
        ? compared.differences
        : await withObjects(left, right, compared, options);
      if (run.current !== current) return;
      track('Pdf', 'Opened', `Compare.${current.other.kind}`);
      setAsking(null);
      const summary = compareSummary(differences);
      setShown({
        left,
        right,
        rows: compared.rows,
        differences,
        line: PDF_COMPARE_COPY.line(left.name),
        summary: options.textOnly ? PDF_COMPARE_COPY.textOnlySummary(summary) : summary,
        cut: compareCut(left, right),
        textOnly: options.textOnly,
        documentName: current.documentName,
      });
    },
    [stop],
  );

  // Once both sides are open: their texts read, compared, and the view opened.
  const finish = useCallback(
    async (current: Run) => {
      const pagesOf = (side: Side) => {
        const opened = current.opened[side];
        return opened?.outcome === 'open' ? opened.pages : null;
      };
      const [leftPages, rightPages] = [pagesOf('left'), pagesOf('right')];
      if (!leftPages || !rightPages) return;
      setAsking({ step: 'comparing' });
      const sideOf = async (side: Side, pages: CompareSide['pages']): Promise<CompareSide> => ({
        name: current.names[side],
        engine: current.engines[side],
        pages,
        texts: await readSideTexts(current.engines[side], pages.length),
      });
      current.read = await Promise.all([sideOf('left', leftPages), sideOf('right', rightPages)]);
      await show(current, current.read, current.options);
    },
    [show],
  );

  const compareTextOnly = useCallback(() => {
    const current = run.current;
    if (!current?.read) return;
    setAsking({ step: 'comparing' });
    void show(current, current.read, { ...current.options, textOnly: true });
  }, [show]);

  // What follows a side opening: the next password asked, a side unread said, or the comparison made.
  const next = useCallback(
    (current: Run) => {
      if (run.current !== current) return;
      for (const side of SIDES) {
        const opened = current.opened[side];
        if (opened?.outcome === 'unreadable') {
          debugLog(`[pdf] compare-failed side=${side} reason=unreadable`);
          return stop(PDF_COMPARE_COPY.unreadable);
        }
      }
      for (const side of SIDES) {
        const opened = current.opened[side];
        if (opened?.outcome === 'password')
          return setAsking({
            step: 'password',
            side,
            name: current.names[side],
            wrong: opened.wrong,
          });
      }
      void finish(current);
    },
    [finish, stop],
  );

  const compareWith = useCallback(
    async (other: Other) => {
      if (!readNow) return;
      end(run.current);
      runs.current += 1;
      const current: Run = {
        id: runs.current,
        other,
        options,
        names: { left: other.name, right: PDF_COMPARE_COPY.now },
        engines: {
          left: startEngine((reason) =>
            debugLog(`[pdf] compare-failed side=left reason=${reason}`),
          ),
          right: startEngine((reason) =>
            debugLog(`[pdf] compare-failed side=right reason=${reason}`),
          ),
        },
        opened: {},
        documentName: now?.documentName ?? '',
      };
      run.current = current;
      setAsking({ step: 'comparing' });
      try {
        const baked = await readNow();
        if (!baked.ok) {
          debugLog(`[pdf] compare-failed side=right reason=${baked.refusal}`);
          if (run.current === current) stop(PDF_COMPARE_COPY.unreadable);
          return;
        }
        const left = await other.bytes;
        if (!left) throw new Error('no bytes');
        const sides = { left, right: baked.bytes };
        await Promise.all(
          SIDES.map(async (side) => {
            current.opened[side] = await openSide(current.engines[side], sides[side]);
          }),
        );
      } catch (error) {
        debugLog('[pdf] compare-failed side=left reason=unread', String(error));
        if (run.current === current) stop(PDF_COMPARE_COPY.unreadable);
        return;
      }
      next(current);
    },
    [readNow, now, startEngine, end, stop, next, options],
  );

  const chooseFile = useCallback(
    (files: readonly File[]) => {
      const file = files[0];
      if (!file) return;
      const chosen = chosenOf(file);
      void compareWith({ kind: 'File', name: chosen.name, bytes: chosen.bytes() });
    },
    [compareWith],
  );

  const unlock = useCallback(
    (password: string) => {
      const current = run.current;
      if (!current || asking?.step !== 'password') return;
      const { side } = asking;
      setAsking({ step: 'comparing' });
      const engine = current.engines[side];
      const bake = side === 'left' ? current.other.bake : undefined;
      const opening = bake
        ? bake(password).then(async (baked): Promise<SideOpened> => {
            if (!baked) return { outcome: 'password', wrong: true };
            const opened = await openSide(engine, baked);
            return opened.outcome === 'password' ? unlockSide(engine, password) : opened;
          })
        : unlockSide(engine, password);
      void opening.then((opened) => {
        current.opened[side] = opened;
        next(current);
      });
    },
    [asking, next],
  );

  const compareSigned = useCallback(
    (signature: FileSignature) => {
      if (!readStored) return;
      const bytes = readStored().then((stored) => signedVersionBytes(stored, signature));
      void compareWith({ kind: 'Signed', name: signedVersionName(signature), bytes });
    },
    [readStored, compareWith],
  );

  /** A PDF as it stands beside this one now: its bytes, or its stored file waiting for a password before its bake. */
  const compareStanding = useCallback(
    (kind: 'Document' | 'Version', name: string, written: StandingPdf | null) => {
      const waiting = written?.waiting ?? null;
      void compareWith({
        kind,
        name,
        bytes: Promise.resolve(written?.bytes ?? null),
        ...(waiting
          ? {
              bake: async (password: string) => {
                const baked = await documents.bake(waiting, password);
                return baked.ok ? baked.bytes : null;
              },
            }
          : {}),
      });
    },
    [documents, compareWith],
  );

  // A PDF document chosen: written as Combine files writes it, its bake, or its stored file waiting for a password.
  const addDocument = useCallback(
    async (
      document: { readonly id: string; readonly name: string },
      tab: TabSummary,
      several: boolean,
    ) => {
      if (!place) return;
      setChoosingDocument(false);
      const asked = runs.current;
      const name = combineDocumentRowName(document.name, tab.name, several);
      setAsking({ step: 'comparing' });
      const written: CombineDocumentWritten = await writeCombineDocument(
        { ownerId: place.ownerId, documentId: document.id, tab },
        documents,
      ).catch(() => ({ ok: false, reason: 'unread' }) as const);
      // Cancelled while it was written: nothing is compared.
      if (runs.current !== asked) return;
      compareStanding('Document', name, written.ok ? written : null);
    },
    [place, documents, compareStanding],
  );

  // version-history.md "Comparing with now": the version as it stood, its live changes baked into its own stored file.
  const compareVersion = useCallback(
    async (name: string, version: PdfVersion) => {
      const asked = runs.current;
      setAsking({ step: 'comparing' });
      const written = await writeStandingPdf(VERSION_SCOPE, {
        loadState: version.deps.loadState,
        readBlob: version.deps.readBlob,
        bake: documents.bake,
      }).catch((error: unknown) => {
        debugLog('[pdf] compare-failed side=left reason=unread', String(error));
        return null;
      });
      if (runs.current !== asked) return;
      compareStanding('Version', name, written);
    },
    [documents, compareStanding],
  );

  const documentTabs = useCallback(
    async (documentId: string) => {
      const tabs = await readTabs(documentId);
      return tabs && tabs.filter((tab) => combineDocumentKind(tab) === 'pdf');
    },
    [readTabs],
  );

  const close = useCallback(() => {
    end(run.current);
    setShown(null);
  }, [end]);

  const actions: OfficeActions = useMemo(
    () =>
      readNow ? { [COMPARE]: { run: () => setAsking({ step: 'choosing', problem: null }) } } : {},
    [readNow],
  );

  return {
    actions,
    comparing: {
      asking,
      chooseFile,
      options,
      setOptions,
      choosingDocument: place ? choosingDocument : null,
      chooseDocument: setChoosingDocument,
      documents: {
        place: { ownerId: place?.ownerId ?? '', documentId: place?.documentId ?? '' },
        documentTabs,
        addDocument,
      },
      compareSigned: readStored ? compareSigned : null,
      compareVersion: (name, version) => void compareVersion(name, version),
      unlock,
      compareTextOnly,
      cancel: () => {
        runs.current += 1;
        setChoosingDocument(false);
        stop(null);
      },
      shown,
      close,
    },
  };
}
