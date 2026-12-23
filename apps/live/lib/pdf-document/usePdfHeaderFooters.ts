'use client';

// Headers and footers on a PDF's surface (docs/specs/035-pdf-documents/document-tools.md "Headers and footers"): the
// page artifacts of `usePdfPageArtifacts.ts` whose fields are six boxes. Insert > Header and footer ▸ Add… opens them
// empty, Insert > Page numbers with the footer's centre holding the page number; each set is stamped with the day, the
// document's name and the file's title as Add or Update writes it. Add ticked to shrink the pages writes the set over
// them in the stored file (pdf-scale-pages.ts).
import { useCallback, useMemo } from 'react';
import {
  HEADER_FOOTER_OTHERS,
  HeaderFooter,
  PDF_HEADER_SETS_MAX,
  PdfChange,
  PdfLiveChanges,
  type HeaderFooterSet,
} from '@livedoc/pdf-documents';
import { readUserPreferences } from '@/lib/user-preferences';
import { pdfDefaultFont } from './pdf-default-font';
import { PdfHeaderFooterCopy, PdfHeaderFooterForm, tokenText } from './pdf-header-footer';
import {
  INSERT_HEADER_FOOTER_ADD,
  INSERT_HEADER_FOOTER_REMOVE,
  INSERT_HEADER_FOOTER_UPDATE,
  INSERT_PAGE_NUMBERS,
} from './pdf-menus';
import {
  usePdfPageArtifacts,
  type PdfArtifactKind,
  type PdfArtifactView,
  type PdfPageArtifacts,
} from './usePdfPageArtifacts';
import { addShrinking, type PdfScaleDeps } from './pdf-scale-pages';
import type { PdfDocumentOpen } from './usePdfDocument';

export { withEveryPage } from './usePdfPageArtifacts';

type Ready = Extract<PdfDocumentOpen, { phase: 'ready' }>;

/** What the fields open with: the day each date format shows, and whether Page numbers opened them. */
type Opened = {
  /** The day the set is written for, `yyyy-mm-dd`: what each date format shows. */
  readonly date: string;
  /** Opened by Page numbers: the caret starts after the footer's page number. */
  readonly numbered: boolean;
};

/** What the dialogs show: closed, which set to update or remove, or a set's fields. */
export type PdfHeaderFooterView = PdfArtifactView<PdfHeaderFooterForm, Opened>;

export type PdfHeaderFooters = PdfPageArtifacts<
  HeaderFooterSet,
  PdfHeaderFooterForm,
  Opened,
  boolean | undefined
>;

export function usePdfHeaderFooters({
  ready,
  editing,
  documentName,
  scaling = null,
}: {
  ready: Ready | null;
  // An Editor in Editing.
  editing: boolean;
  documentName: string;
  // How the stored file is rewritten, for pages shrunk to make room; null where they are not.
  scaling?: PdfScaleDeps | null;
}): PdfHeaderFooters {
  const kind = useMemo(
    (): PdfArtifactKind<HeaderFooterSet, PdfHeaderFooterForm, Opened, boolean | undefined> => ({
      others: HEADER_FOOTER_OTHERS,
      found: 'headers',
      max: PDF_HEADER_SETS_MAX,
      menu: {
        add: INSERT_HEADER_FOOTER_ADD,
        update: INSERT_HEADER_FOOTER_UPDATE,
        remove: INSERT_HEADER_FOOTER_REMOVE,
      },
      track: 'HeaderFooter',
      log: 'header-footer',
      refused: 'header-footer-refused',
      count: 'sets',
      copy: PdfHeaderFooterCopy,
      fileSets: (engine) => engine.headerFooters(),
      readFailed: '[pdf] headers-read-failed',
      entries: PdfLiveChanges.headerFooters,
      shown: HeaderFooter.shown,
      show: (engine, shown, hidden) => engine.showHeaderFooters(shown, hidden),
      put: PdfChange.headerFooter,
      remove: PdfChange.removeHeaderFooter,
      fresh: HeaderFooter.fresh,
      open: (set, numbered) => {
        const own = PdfHeaderFooterForm.of(set, pdfDefaultFont(readUserPreferences()));
        const form =
          numbered === true
            ? { ...own, boxes: { ...own.boxes, footerCentre: tokenText('page') } }
            : own;
        return {
          form,
          opened: { date: HeaderFooter.today(new Date()), numbered: numbered === true },
        };
      },
      read: (form, pages, kept, doc) =>
        PdfHeaderFooterForm.read(form, pages, {
          date: HeaderFooter.today(new Date()),
          name: documentName,
          title: PdfLiveChanges.properties(doc).standard.title ?? '',
          added: kept?.added ?? Date.now(),
        }),
    }),
    [documentName],
  );
  const pages = ready?.pages;
  const writeNew = useCallback(
    (form: PdfHeaderFooterForm, made: { readonly id: string; readonly set: HeaderFooterSet }) =>
      form.shrink && scaling && pages ? addShrinking(scaling, pages, made) : null,
    [scaling, pages],
  );
  const artifacts = usePdfPageArtifacts(kind, { ready, editing, writeNew });
  const { add } = artifacts;
  const actions = useMemo(
    () =>
      Object.keys(artifacts.actions).length === 0
        ? artifacts.actions
        : { ...artifacts.actions, [INSERT_PAGE_NUMBERS]: { run: () => add(true) } },
    [artifacts.actions, add],
  );
  return { ...artifacts, actions };
}
