// What the tests of a page's text in Editing share: a box, its layout, the edits, the page shown and a press on it.
import { act, fireEvent, render, type RenderResult } from '@testing-library/react';
import { vi } from 'vitest';
import {
  BoxLayout,
  type PageMatrix,
  type PdfEngine,
  type TextBox,
  type TextBoxLaidOut,
  type TextBoxShape,
} from '@livedoc/pdf-documents';
import { PdfTextCaretStore } from '@/lib/pdf-document/pdf-text-caret-store';
import { PdfTextBoxTool } from '@/lib/pdf-document/pdf-text-box-tool';
import { PdfTextJoinChoice } from '@/lib/pdf-document/pdf-text-join-choice';
import { PdfTextBoxSelection } from '@/lib/pdf-document/pdf-text-box-selection';
import type { PdfPeerTyping } from '@/lib/pdf-document/pdf-presence-held';
import type { PdfTextEdits } from '@/lib/pdf-document/usePdfTextEdits';
import { PdfPageTextEditing } from './PdfPageTextEditing';

export const MATRIX: PageMatrix = [1, 0, 0, -1, 0, 792];
export const WORDS = 'aa bb cc';
export const SHAPE: TextBoxShape = {
  angle: 0,
  left: 100,
  width: 50,
  indent: 0,
  firstBaseline: 700,
  leading: 12,
  align: 'left',
  size: 10,
};
export const laidOf = (text: string): TextBoxLaidOut => ({
  shape: SHAPE,
  layout: BoxLayout.lay(
    text,
    [...text].map(() => ({ advance: 10, size: 10 })),
    SHAPE,
  ),
  missing: 0,
  sizes: {},
  fonts: {},
  styles: {},
  pageFonts: [],
});
export const box = (first: number, readable = true): TextBox => ({
  fragments: [first],
  lines: [[first]],
  corners: [
    { x: 100, y: 686 },
    { x: 150, y: 686 },
    { x: 150, y: 708 },
    { x: 100, y: 708 },
  ],
  angle: 0,
  text: WORDS,
  runs: [{ text: WORDS, look: first }],
  readable,
});

export function editsOf(over: Partial<PdfTextEdits> = {}): PdfTextEdits {
  return {
    drawings: new Map(),
    laid: new Map(),
    texts: new Map(),
    formats: new Map(),
    caret: PdfTextCaretStore.create(),
    tool: PdfTextBoxTool.create(),
    join: PdfTextJoinChoice.create(),
    selection: PdfTextBoxSelection.create(),
    claims: new Map(),
    added: new Map(),
    edit: vi.fn(),
    restyle: vi.fn(),
    settle: vi.fn(),
    rewrite: vi.fn(() => null),
    addBoxes: vi.fn(() => null),
    ...over,
  };
}

/** A page's text in Editing, shown: its view, its engine, the caret's field, a box's outline, and the edits. */
export type ShownEditing = {
  readonly view: RenderResult;
  readonly engine: Pick<PdfEngine, 'pageTextBoxes' | 'layTextBox'>;
  readonly field: HTMLTextAreaElement;
  readonly outline: (first: number | string) => SVGPolygonElement;
  readonly edits: PdfTextEdits;
};

export async function shown(
  boxes: readonly TextBox[],
  edits = editsOf(),
  laid = laidOf(WORDS),
  // Collaborators typing in a box of the page (editing-text.md "Together").
  peerTyping: readonly PdfPeerTyping[] = [],
  // The file's own language (editing-text.md "Typing": Spelling).
  language?: string,
): Promise<ShownEditing> {
  const engine: Pick<PdfEngine, 'pageTextBoxes' | 'layTextBox'> = {
    pageTextBoxes: async () => ({
      source: 'geometry',
      boxes,
      cut: false,
      ...(language ? { language } : {}),
    }),
    layTextBox: vi.fn(async () => laid),
  };
  const view = render(
    <PdfPageTextEditing
      engine={engine}
      index={2}
      drawn
      editing
      edits={edits}
      matrix={MATRIX}
      width={612}
      height={792}
      gap={24}
      peerTyping={peerTyping}
    />,
  );
  await act(async () => new Promise((resolve) => setTimeout(resolve, 0)));
  const field = view.container.querySelector('textarea')!;
  const outline = (first: number | string) =>
    view.container.querySelector<SVGPolygonElement>(`[data-pdf-text-box="${first}"]`)!;
  return { view, engine, field, outline, edits };
}

/** A press at a place on the page, in points from its bottom left. */
export async function press(target: Element, x: number, y: number, detail = 1) {
  await act(async () => {
    fireEvent.pointerDown(target, { button: 0, clientX: x, clientY: 792 - y, detail });
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
}
