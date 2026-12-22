'use client';

// A text of a page's accessible tree, with what is selected and found marked where it lies
// (docs/specs/035-pdf-documents/accessibility.md "The accessible tree": the tree's own selection mirrors the canvas
// selection and the find highlight). Each marked run is a `mark` element, described by what marks it.
import { TracedText, type TextMarking } from '@livedoc/pdf-documents';

/** What a marked run is described as. */
export const TREE_MARK_DESCRIPTIONS: Readonly<Record<TextMarking, string>> = {
  selected: 'Selected',
  found: 'Found',
  current: 'Current match',
};

/** A text of the tree: plain, or traced to the page's text and marked by `layer` (`TextMarks.layer`). */
export function PdfTreeText({
  text,
  layer,
}: {
  text: string | TracedText;
  layer: Uint8Array | null;
}) {
  if (typeof text === 'string') return text;
  if (!layer) return text.text;
  return TracedText.runs(text, layer).map(({ text: words, marking }, at) =>
    marking ? (
      <mark
        key={at}
        aria-description={TREE_MARK_DESCRIPTIONS[marking]}
        data-pdf-tree-mark={marking}
      >
        {words}
      </mark>
    ) : (
      words
    ),
  );
}
