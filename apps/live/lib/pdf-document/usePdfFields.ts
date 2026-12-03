'use client';

// A PDF's fields on its surface (docs/specs/035-pdf-documents/fields.md "Filling"): the values filled and how a field
// sends one, every page's fields read for the tab order, Highlight fields and Next field. Composed here so the surface
// takes one thing: what its pages draw, its items, and the keys it hears.
import { useMemo, type KeyboardEvent } from 'react';
import type { OfficeActions } from '@/lib/office/office-catalogue';
import { usePdfFieldFilling, type PdfPageFilling } from './usePdfFieldFilling';
import { usePdfFieldHighlight } from './usePdfFieldHighlight';
import { usePdfFieldTabbing } from './usePdfFieldTabbing';
import { usePdfFormFields } from './usePdfFormFields';
import type { PdfDocumentOpen } from './usePdfDocument';

type Ready = Extract<PdfDocumentOpen, { phase: 'ready' }>;

export function usePdfFields({
  ready,
  marking,
  author,
  ownerId,
  onProblem,
  pages,
  page,
  goToPage,
  focusPages,
}: {
  ready: Ready | null;
  // Whether this session changes what Reviewing changes, in a mode that does (editing-modes.md).
  marking: boolean;
  // Who fills: the change's author.
  author: string;
  // The person, whose preferences hold Highlight fields.
  ownerId: string | null;
  onProblem: (problem: string) => void;
  // The pages' scroller, and the page in view by its index.
  pages: HTMLElement | null;
  page: number;
  goToPage: (index: number) => void;
  focusPages: () => void;
}): {
  filling: PdfPageFilling | null;
  actions: OfficeActions;
  onKey: (event: KeyboardEvent<HTMLElement>) => boolean;
} {
  const filling = marking && ready !== null;
  const fields = usePdfFormFields({
    engine: ready?.engine ?? null,
    pages: ready?.pages.length ?? 0,
    form: ready?.form ?? null,
    wanted: filling,
  });
  const highlight = usePdfFieldHighlight({ ownerId, filling, onProblem });
  const tabbing = usePdfFieldTabbing({ fields, pages, page, goToPage, filling });
  const pageFilling = usePdfFieldFilling({
    ready,
    marking,
    author,
    focusPages,
    highlight: highlight.on,
    tab: tabbing.tab,
  });
  const actions = useMemo(
    () => ({ ...highlight.actions, ...tabbing.actions }),
    [highlight.actions, tabbing.actions],
  );
  return { filling: pageFilling, actions, onKey: highlight.onKey };
}
