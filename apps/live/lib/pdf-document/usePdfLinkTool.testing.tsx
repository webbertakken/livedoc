// The Link tool's hook under test, with the links it changes (usePdfLinkTool.test.tsx, usePdfLinkProperties.test.tsx).
import { renderHook } from '@testing-library/react';
import type { ReactElement } from 'react';
import { vi } from 'vitest';
import { PageName, PdfLiveChanges, type NamedPlace } from '@livedoc/pdf-documents';
import { usePdfLinkEdits } from './usePdfLinkEdits';
import { usePdfLinkTool, type PdfLinkLive, type PdfLinkText } from './usePdfLinkTool';

export const PAGES = [
  { name: PageName.ofObject(4), label: null, width: 612, height: 792 },
  { name: PageName.ofObject(9), label: null, width: 612, height: 792 },
];
/** No named places: a stable list, as the surface hands one. */
export const NO_PLACES: readonly NamedPlace[] = [];
export const ANCHOR = { left: 10, top: 20, bottom: 40 };
export const RECT = [72, 700, 216, 718] as const;
export const FILE_LINK = {
  id: 'o:7',
  rect: [72, 600, 216, 618] as [number, number, number, number],
  target: { kind: 'address' as const, address: 'https://example.com/old' },
  ...{ look: null, locked: false, drawn: false },
};

export type EditorProps = {
  onApply: (text: string | null, link: string) => string | null;
  href: string;
};
export type DialogProps = { open: boolean; message: string; onConfirm: () => void };
export type Shown = ReactElement<{
  children: [ReactElement<EditorProps> | null, ReactElement<DialogProps>];
}>;
/** The link editor while it is open, and Remove all links' question, as the hook hands them on together. */
export const shownOf = (editor: unknown) => (editor as Shown).props.children;
export const editorOf = (editor: unknown): EditorProps => shownOf(editor)[0]!.props;
export const dialogOf = (editor: unknown): DialogProps => shownOf(editor)[1].props;

/** No text selected. */
export const NO_TEXT: PdfLinkText = { selected: null, clear: () => {}, anchor: () => null };

export function setUp(
  flags: { writable: boolean; editing: boolean; text?: PdfLinkText } = {
    writable: true,
    editing: true,
  },
  places: readonly NamedPlace[] = NO_PLACES,
) {
  const doc = PdfLiveChanges.load();
  const onProblem = vi.fn<(problem: string) => void>();
  const steps: string[] = [];
  const live: PdfLinkLive = {
    // Page one holds one link of its own, by its name.
    engine: {
      links: vi.fn(async (index: number) => (index === 0 ? [FILE_LINK] : [])),
      // Upright pages, a US Letter's.
      pageMatrix: vi.fn(async () => [1, 0, 0, -1, 0, 792] as const),
      pageText: vi.fn(async () => null),
    },
    binding: { doc },
    pages: PAGES,
    undo: {
      step: (place, act) => {
        steps.push(place.page);
        return act();
      },
    },
  };
  const view = renderHook(
    (props: { writable: boolean; editing: boolean; text?: PdfLinkText }) => {
      const links = usePdfLinkEdits(doc, PAGES, places);
      return {
        tool: usePdfLinkTool(live, {
          writable: props.writable,
          editing: props.editing,
          text: props.text ?? NO_TEXT,
          documents: [],
          places,
          edits: links,
          onProblem,
        }),
        links,
      };
    },
    { initialProps: flags },
  );
  return { doc, steps, view, onProblem };
}
