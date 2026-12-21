'use client';

// The caret's text box formatted from the toolbar, Format > Text and Format > Align text (docs/specs/035-pdf-documents/
// editing-text.md "Formatting"): the Font, the size, Bold and Italic (pdf-text-face-toggle.ts), and the lines; a
// character format changes the selected characters, or the whole box with none selected; an alignment always the whole
// box; Format > List the paragraphs the selection touches (pdf-text-list.ts). The controls read the selection's
// format, or the character's before the caret, and show nothing where the selection mixes two
// (pdf-text-caret-format.ts); after each change the caret's field is focused again so typing goes on. Only an Editor
// reaches Editing, so only an Editor's caret is ever in a box.
import { useMemo, useSyncExternalStore } from 'react';
import {
  lucideAlignCenter,
  lucideAlignJustify,
  lucideAlignLeft,
  lucideAlignRight,
} from '@livedoc/icons/lucide';
import {
  MARK_FONTS,
  type BoxAlign,
  type BoxRun,
  type RunFormatPatch,
  type TextScript,
} from '@livedoc/pdf-documents';
import type { OfficeChoices } from '@/components/office/OfficeChoiceMenu';
import type { OfficeColours } from '@/components/office/OfficeColourControl';
import type { OfficeFontFamily } from '@/components/office/OfficeFontMenu';
import type { OfficeFontSize } from '@/components/office/OfficeFontSizeField';
import type { OfficeActions, OfficeEntry } from '@/lib/office/office-catalogue';
import { clampFontSize } from '@/lib/office/office-font-size';
import { ALIGN_ITEMS } from './pdf-mark-restyle';
import {
  TEXT_BOLD,
  TEXT_ITALIC,
  TEXT_SIZE_DOWN,
  TEXT_SIZE_UP,
  TEXT_STRIKETHROUGH,
  TEXT_SUBSCRIPT,
  TEXT_SUPERSCRIPT,
  TEXT_UNDERLINE,
} from './pdf-menus';
import { TEXT_ALIGN_CONTROL, TEXT_COLOUR_CONTROL } from './pdf-toolbar';
import { caretFormat } from './pdf-text-caret-format';
import { textBoxTurns } from './pdf-text-box-turns';
import { textListActions } from './pdf-text-list';
import { faceToggle } from './pdf-text-face-toggle';
import { addMarkFont } from './pdf-mark-faces';
import { pdfFontMenu } from './pdf-font-menu';
import type { PdfTextEdits } from './usePdfTextEdits';

export type PdfTextFormat = {
  readonly actions: OfficeActions;
  readonly choices: OfficeChoices;
  readonly colours: OfficeColours | null;
  readonly fontSize: OfficeFontSize | null;
  readonly fontFamily: OfficeFontFamily | null;
};

const NONE: PdfTextFormat = {
  actions: {},
  choices: {},
  colours: null,
  fontSize: null,
  fontFamily: null,
};

/** The Font menu's families each drawn in its own face as the menu opens. */
const addFontFaces = () => {
  for (const font of MARK_FONTS) addMarkFont(font);
};

const ALIGN_LABELS: Readonly<Record<BoxAlign, string>> = {
  left: 'Left',
  centre: 'Centre',
  right: 'Right',
  justified: 'Justified',
};
const ALIGN_ICONS = new Map([
  ['Left', lucideAlignLeft],
  ['Centre', lucideAlignCenter],
  ['Right', lucideAlignRight],
  ['Justified', lucideAlignJustify],
]);
const ALIGN_ENTRIES: readonly OfficeEntry[] = Object.entries(ALIGN_ITEMS).map(([id, align]) => ({
  kind: 'item',
  id,
  label: ALIGN_LABELS[align],
  level: 'participate',
  status: 'built',
  checkable: 'radio',
}));

/**
 * The toolbar's and the menus' formats for the caret's box. `editing`: whether the person is in Editing, where alone
 * a caret stands in a box.
 */
export function usePdfTextFormat(edits: PdfTextEdits, editing: boolean): PdfTextFormat {
  const { caret } = edits;
  const at = useSyncExternalStore(caret.subscribe, caret.get, () => null);

  return useMemo((): PdfTextFormat => {
    if (!editing || !at) return NONE;
    const caretAt = caretFormat(edits, at);
    const { runs, common, setRuns, setBox, format } = caretAt;
    const sizeOf = (run: BoxRun) =>
      run.format?.size ?? at.laid.sizes[run.look] ?? at.laid.shape.size;
    const apply = (patch: RunFormatPatch) => {
      setRuns(patch);
      caret.refocus();
    };
    const align = (to: BoxAlign) => {
      setBox({ align: to });
      caret.refocus();
    };

    const lined = (kind: 'underline' | 'strike') =>
      common((run) => run.format?.[kind] === true) === true;
    const scripted = (kind: TextScript) => common((run) => run.format?.script) === kind;
    const toggleLine = (kind: 'underline' | 'strike') => ({
      run: () => apply({ [kind]: !lined(kind) }),
      checked: lined(kind),
    });
    const toggleScript = (kind: TextScript) => ({
      run: () => apply({ script: scripted(kind) ? null : kind }),
      checked: scripted(kind),
    });
    const size = common(sizeOf);
    // The file's font a run is in, as the file names it; the first character's where the selection's differ.
    const ownFontOf = (run: BoxRun) => at.laid.fonts[run.look] ?? '';
    const ownFont = runs[0] ? ownFontOf(runs[0]) : '';
    const menu = pdfFontMenu(ownFont, at.laid.pageFonts);
    const fontFamily: OfficeFontFamily = {
      read: () => (runs.length === 0 ? null : common((run) => run.format?.font ?? ownFontOf(run))),
      set: (family) => apply({ font: family === ownFont ? null : family }),
      // The own font and the page's others first, apart from the document fonts (OfficeFontMenu's fixed list).
      families: menu.families,
      layout: menu.layout,
      onOpen: addFontFaces,
    };
    const step = (delta: number) => ({
      run: () => apply({ size: clampFontSize((size ?? sizeOf(runs[0]!)) + delta) }),
      disabled: runs.length === 0,
    });
    const aligned = format?.align ?? at.laid.shape.align;
    const alignActions: OfficeActions = Object.fromEntries(
      Object.entries(ALIGN_ITEMS).map(([id, each]) => [
        id,
        { run: () => align(each), checked: aligned === each },
      ]),
    );

    const actions: OfficeActions = {
      [TEXT_BOLD]: faceToggle('bold', at.laid, caretAt, caret.refocus),
      [TEXT_ITALIC]: faceToggle('italic', at.laid, caretAt, caret.refocus),
      [TEXT_UNDERLINE]: toggleLine('underline'),
      [TEXT_STRIKETHROUGH]: toggleLine('strike'),
      [TEXT_SUPERSCRIPT]: toggleScript('super'),
      [TEXT_SUBSCRIPT]: toggleScript('sub'),
      [TEXT_SIZE_UP]: step(1),
      [TEXT_SIZE_DOWN]: step(-1),
      ...alignActions,
      // editing-text.md "Boxes as objects": Format > Rotate turns the caret's box.
      ...textBoxTurns(edits, at, caret.refocus),
      // editing-text.md "Lists": Format > List on the paragraphs the selection touches.
      ...textListActions(edits, at, caret.refocus),
    };
    return {
      actions,
      choices: {
        [TEXT_ALIGN_CONTROL]: {
          read: () => ALIGN_LABELS[aligned],
          entries: ALIGN_ENTRIES,
          actions: alignActions,
          iconOf: (value) => ALIGN_ICONS.get(value ?? 'Left') ?? lucideAlignLeft,
        },
      },
      colours: {
        [TEXT_COLOUR_CONTROL]: {
          // The fragment's own colour is no colour of the format's: the bar draws it as black ink.
          read: () => {
            if (runs.length === 0) return undefined;
            const colour = common((run) => run.format?.colour ?? '');
            return colour === null ? null : colour || undefined;
          },
          set: (colour) => apply({ colour }),
          leading: 'Reset',
          none: '#000000',
        },
      },
      fontSize: { read: () => size, set: (pt) => apply({ size: pt }) },
      fontFamily,
    };
  }, [editing, at, edits, caret]);
}
