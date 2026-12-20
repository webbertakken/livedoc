'use client';

// Detect fields while fields are built (docs/specs/035-pdf-documents/building-fields.md "Detecting fields"): the
// Fields panel's More ▸ Detect fields reads every page's lines, boxes and text in the engine, a page at a time, and
// lists a proposal for each blank, every one ticked; each is renamed, retyped, unticked or dismissed, shown on its page
// while the list shows, and Add fields makes those ticked as one step of undo. Cancel makes nothing. Nothing leaves the
// browser.
import { useCallback, useMemo, useRef, useState } from 'react';
import {
  FieldDetection,
  PDF_DETECT_PAGES_MAX,
  PageRules,
  type BuiltField,
  type BuiltFieldId,
  type DetectedBlank,
  type PageName,
  type PdfEngine,
} from '@livedoc/pdf-documents';
import { debugLog } from '@/lib/debug-log';
import { track } from '@/lib/telemetry';
import type { PdfNamedField } from './pdf-field-naming';
import {
  fieldOf,
  proposalProblem,
  proposalsOf,
  type PdfFieldProposal,
} from './pdf-field-detection';

export const DETECT_COPY = {
  scan: (page: number) => `Page ${page} is a scan, so no blanks were read on it.`,
  unread: (page: number) => `Page ${page} couldn’t be read, so no blanks were read on it.`,
  pagesCut: (most: number) => `Only the first ${most} pages were read.`,
} as const;

/** What a proposal may be changed in. */
export type PdfProposalChange = Partial<Pick<PdfFieldProposal, 'name' | 'type' | 'ticked'>>;

export type PdfFieldDetection = {
  // Whether the Fields panel shows the proposals, and whether they are still being read.
  readonly open: boolean;
  readonly reading: boolean;
  readonly start: () => void;
  readonly cancel: () => void;
  readonly proposals: readonly PdfFieldProposal[];
  // Why a proposal's name cannot be made, by key.
  readonly problems: ReadonlyMap<string, string>;
  // What the list says of pages not read: scans, pages unread, pages past the most read.
  readonly notes: readonly string[];
  // Whether more blanks were found than are listed.
  readonly cut: boolean;
  readonly change: (key: string, change: PdfProposalChange) => void;
  readonly dismiss: (key: string) => void;
  // How many fields Add fields makes; 0 dims it.
  readonly adding: number;
  readonly add: () => void;
  // The proposals shown on the page at an index.
  readonly onPage: (index: number) => readonly PdfFieldProposal[];
};

type Engine = Pick<PdfEngine, 'pageRules' | 'pageText' | 'fields' | 'pagePictures'>;

/** One page read: its blanks, the fields already there by name and type, and why none were read, where none were. */
async function readPage(
  engine: Engine,
  index: number,
): Promise<{ blanks: DetectedBlank[]; named: PdfNamedField[]; note: string | null }> {
  const [rules, text, fields] = await Promise.all([
    engine.pageRules(index),
    engine.pageText(index),
    engine.fields(index),
  ]);
  const named = fields.map(({ name, type }) => ({ name, type }));
  if (!rules && !text) return { blanks: [], named, note: DETECT_COPY.unread(index + 1) };
  const plain = !text || text.text.trim() === '';
  if (plain && (!rules || (rules.lines.length === 0 && rules.boxes.length === 0))) {
    const pictures = await engine.pagePictures(index);
    if (pictures && pictures.pictures.length > 0)
      return { blanks: [], named, note: DETECT_COPY.scan(index + 1) };
  }
  const taken = fields.map(({ rect }) => rect);
  return {
    blanks: FieldDetection.blanks(rules ?? PageRules.none(), text, taken),
    named,
    note: null,
  };
}

export function usePdfFieldDetection({
  engine,
  building,
  pages,
  copy,
}: {
  engine: Engine | null;
  // Whether fields are being built now: Detect fields is offered only then.
  building: boolean;
  pages: readonly { readonly name: PageName }[];
  // The fields made as one step from the page given (usePdfBuiltFieldWrites' copy).
  copy: (fields: readonly BuiltField[], from?: PageName) => readonly BuiltFieldId[] | null;
}): PdfFieldDetection | null {
  const [state, setState] = useState<{
    reading: boolean;
    proposals: readonly PdfFieldProposal[];
    named: readonly PdfNamedField[];
    notes: readonly string[];
    cut: boolean;
  } | null>(null);
  // The read under way: a new start or a cancel leaves the one before unheard.
  const run = useRef(0);
  const open = building && state !== null;

  const start = useCallback(() => {
    if (!engine) return;
    const at = (run.current += 1);
    track('Pdf', 'Used', 'DetectFields');
    setState({ reading: true, proposals: [], named: [], notes: [], cut: false });
    void (async () => {
      const read = pages.slice(0, PDF_DETECT_PAGES_MAX);
      const found: DetectedBlank[][] = [];
      const named: PdfNamedField[] = [];
      const notes: string[] = [];
      for (let index = 0; index < read.length; index += 1) {
        try {
          const page = await readPage(engine, index);
          found.push(page.blanks);
          named.push(...page.named);
          if (page.note) notes.push(page.note);
        } catch {
          found.push([]);
          notes.push(DETECT_COPY.unread(index + 1));
        }
        if (run.current !== at) return;
      }
      if (pages.length > read.length) notes.push(DETECT_COPY.pagesCut(PDF_DETECT_PAGES_MAX));
      const { proposals, cut } = proposalsOf(found, named);
      setState({ reading: false, proposals, named, notes, cut });
    })();
  }, [engine, pages]);

  const proposals = useMemo(() => state?.proposals ?? [], [state]);
  const cancel = useCallback(() => {
    run.current += 1;
    if (state && !state.reading)
      debugLog(`[pdf] fields-detected proposed=${state.proposals.length} added=0`);
    setState(null);
  }, [state]);

  const change = useCallback((key: string, next: PdfProposalChange) => {
    setState(
      (was) =>
        was && {
          ...was,
          proposals: was.proposals.map((each) => (each.key === key ? { ...each, ...next } : each)),
        },
    );
  }, []);

  const dismiss = useCallback((key: string) => {
    setState(
      (was) => was && { ...was, proposals: was.proposals.filter((each) => each.key !== key) },
    );
  }, []);

  const problems = useMemo(() => {
    const named = state?.named ?? [];
    return new Map(
      proposals.flatMap((each) => {
        const problem = each.ticked ? proposalProblem(each, proposals, named) : null;
        return problem ? [[each.key, problem] as const] : [];
      }),
    );
  }, [proposals, state]);
  const ticked = useMemo(() => proposals.filter(({ ticked }) => ticked), [proposals]);
  const adding = problems.size > 0 ? 0 : ticked.length;

  const add = useCallback(() => {
    if (adding === 0) return;
    const now = Date.now();
    const fields = ticked.flatMap((each) => {
      const page = pages[each.page]?.name;
      return page ? [fieldOf(each, page, now)] : [];
    });
    const made = copy(fields, fields[0]?.page);
    if (!made) {
      debugLog(`[pdf] built-field-failed page=${(ticked[0]?.page ?? 0) + 1} reason=detect`);
      return;
    }
    debugLog(`[pdf] fields-detected proposed=${proposals.length} added=${made.length}`);
    run.current += 1;
    setState(null);
  }, [adding, ticked, pages, copy, proposals.length]);

  const onPage = useCallback(
    (index: number) => (open ? proposals.filter(({ page }) => page === index) : []),
    [open, proposals],
  );

  return useMemo(
    () =>
      building
        ? {
            open,
            reading: state?.reading ?? false,
            start,
            cancel,
            proposals,
            problems,
            notes: state?.notes ?? [],
            cut: state?.cut ?? false,
            change,
            dismiss,
            adding,
            add,
            onPage,
          }
        : null,
    [
      building,
      open,
      state,
      start,
      cancel,
      proposals,
      problems,
      change,
      dismiss,
      adding,
      add,
      onPage,
    ],
  );
}
