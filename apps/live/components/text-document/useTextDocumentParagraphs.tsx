'use client';

// A text document's paragraph formatting on the surface (docs/specs/034-text-documents/text-and-paragraphs.md
// "Alignment and indents", "Tab stops", "Spacing and keep rules", "Borders and shading"): Format > Align & indent and Line &
// paragraph spacing, and the toolbar's controls for them, bound to the editor there is now, with the Indentation
// options, Custom spacing and Borders and shading dialogs they open.
import { useMemo, useState, type RefObject } from 'react';
import type { EditorView } from 'prosemirror-view';
import type * as Y from 'yjs';
import type { TextDocumentFormat } from '@livedoc/document';
import { lazyPart } from '@/lib/lazy-part';
import { track } from '@/lib/telemetry';
import { indentUnit } from '@/lib/text-document/indent-units';
import { textDocumentParagraphActions } from '@/lib/text-document/text-document-paragraph-actions';
import {
  indentsOf,
  setIndents,
  setSpacing,
  spacingOf,
  type Indents,
  type Spacing,
} from '@/lib/text-document/text-document-paragraph-formatting';
import { textFormattingReader } from '@/lib/text-document/useTextDocumentFormatting';
import {
  applyTabStops,
  tabIntervalOf,
  tabStopsOf,
  type TabStopsReading,
} from '@/lib/text-document/text-document-tab-stops';
import { bordersOf, setBordersAndShading } from '@/lib/text-document/text-document-borders';

// Drawn only when asked for: loaded on first use (performance.md "Loaded on first use").
const TextDocumentBordersDialog = lazyPart('TextDocumentBordersDialog', () =>
  import('./TextDocumentBordersDialog').then((m) => m.TextDocumentBordersDialog),
);
const TextDocumentSpacingDialog = lazyPart('TextDocumentSpacingDialog', () =>
  import('./TextDocumentSpacingDialog').then((m) => m.TextDocumentSpacingDialog),
);
const TextDocumentTabStopsDialog = lazyPart('TextDocumentTabStopsDialog', () =>
  import('./TextDocumentTabStopsDialog').then((m) => m.TextDocumentTabStopsDialog),
);
const TextDocumentIndentationDialog = lazyPart('TextDocumentIndentationDialog', () =>
  import('./TextDocumentIndentationDialog').then((m) => m.TextDocumentIndentationDialog),
);

export function useTextDocumentParagraphs(
  view: EditorView | null,
  liveDoc: RefObject<Y.Doc | null>,
  format: TextDocumentFormat,
  canEdit: boolean,
  // Moves list items a level, for Increase and Decrease indent (lists.md "Levels").
  stepList: ((delta: number) => boolean) | null = null,
) {
  // The paragraphs' indents as the dialog opened on them; null while it is closed.
  const [indentation, setIndentation] = useState<Indents | null>(null);
  // The paragraphs' tab stops as the Tab stops dialog opened on them; null while it is closed.
  const [tabStops, setTabStopsDraft] = useState<TabStopsReading | null>(null);
  // The paragraphs' spacing as Custom spacing opened on them; null while it is closed.
  const [spacing, setSpacingDraft] = useState<Spacing | null>(null);
  // Borders and shading is open (it reads the paragraphs as its positions change).
  const [bordering, setBordering] = useState(false);
  const readFormatting = useMemo(
    () => textFormattingReader(view, liveDoc, format),
    [view, liveDoc, format],
  );
  const bound = useMemo(
    () =>
      textDocumentParagraphActions({
        view,
        readFormatting,
        canEdit,
        openIndentation: () => {
          if (view) setIndentation(indentsOf(view.state, readFormatting()));
        },
        openTabStops: () => {
          const doc = liveDoc.current;
          if (!view || !doc) return;
          setTabStopsDraft(tabStopsOf(view.state, readFormatting(), tabIntervalOf(doc, format)));
          track('UI', 'Opened', 'TextDocumentTabStops');
        },
        openSpacing: () => {
          if (view) setSpacingDraft(spacingOf(view.state, readFormatting()));
        },
        openBorders: () => setBordering(true),
        stepList,
      }),
    [view, liveDoc, format, readFormatting, canEdit, stepList],
  );
  const close = () => {
    setIndentation(null);
    setTabStopsDraft(null);
    setSpacingDraft(null);
    setBordering(false);
    if (view && !view.isDestroyed) view.focus();
  };
  const dialog =
    bordering && view ? (
      <TextDocumentBordersDialog
        open
        odf={format === 'odf'}
        read={(sides) => bordersOf(view.state, readFormatting(), sides)}
        onClose={close}
        onApply={(change) => {
          if (!view.isDestroyed) {
            setBordersAndShading(readFormatting(), change)(view.state, view.dispatch);
            track('Element', 'Changed', 'TextDocumentBordersAndShading');
          }
          close();
        }}
      />
    ) : spacing && view ? (
      <TextDocumentSpacingDialog
        open
        spacing={spacing}
        onClose={close}
        onApply={(next) => {
          if (!view.isDestroyed) {
            setSpacing(readFormatting(), next)(view.state, view.dispatch);
            track('Element', 'Changed', 'TextDocumentCustomSpacing');
          }
          close();
        }}
      />
    ) : tabStops && view ? (
      <TextDocumentTabStopsDialog
        open
        reading={tabStops}
        unit={indentUnit()}
        onClose={close}
        onApply={(applied) => {
          const doc = liveDoc.current;
          if (!view.isDestroyed && doc) {
            applyTabStops(view, doc, format, readFormatting(), applied);
            track('Element', 'Changed', 'TextDocumentTabStop');
          }
          close();
        }}
      />
    ) : indentation && view ? (
      <TextDocumentIndentationDialog
        open
        indents={indentation}
        unit={indentUnit()}
        onClose={close}
        onApply={(indents) => {
          if (!view.isDestroyed) {
            setIndents(readFormatting(), indents)(view.state, view.dispatch);
            track('Element', 'Changed', 'TextDocumentIndentation');
          }
          close();
        }}
      />
    ) : null;
  return { ...bound, dialog };
}
