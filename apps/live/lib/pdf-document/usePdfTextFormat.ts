'use client';

// The caret's text box formatted from the toolbar, Format > Text and Format > Align text (docs/specs/035-pdf-documents/
// editing-text.md "Formatting"): a character format changes the selected characters, or the whole box with none
// selected; an alignment always the whole box. The controls read the selection's format, or the character's before the
// caret, and show nothing where the selection mixes two. Each change is one restyle of the box, its words and its
// format together, then the caret's field is focused again so typing goes on. Only an Editor reaches Editing, so only
// an Editor's caret is ever in a box.
import { useMemo, useSyncExternalStore } from 'react';
import {
  lucideAlignCenter,
  lucideAlignJustify,
  lucideAlignLeft,
  lucideAlignRight,
} from '@livedoc/icons/lucide';
import {
  BoxFormat,
  BoxText,
  type BoxAlign,
  type BoxRun,
  type RunFormatPatch,
  type TextScript,
} from '@livedoc/pdf-documents';
import type { OfficeChoices } from '@/components/office/OfficeChoiceMenu';
import type { OfficeColours } from '@/components/office/OfficeColourControl';
import type { OfficeFontSize } from '@/components/office/OfficeFontSizeField';
import type { OfficeActions, OfficeEntry } from '@/lib/office/office-catalogue';
import { clampFontSize } from '@/lib/office/office-font-size';
import { track } from '@/lib/telemetry';
import { debugLog } from '@/lib/debug-log';
import type { PdfTextCaretAt } from './pdf-text-caret-store';
import { ALIGN_ITEMS } from './pdf-mark-restyle';
import {
  TEXT_SIZE_DOWN,
  TEXT_SIZE_UP,
  TEXT_STRIKETHROUGH,
  TEXT_SUBSCRIPT,
  TEXT_SUPERSCRIPT,
  TEXT_UNDERLINE,
} from './pdf-menus';
import { TEXT_ALIGN_CONTROL, TEXT_COLOUR_CONTROL } from './pdf-toolbar';
import { textEditKey, type PdfTextEdits } from './usePdfTextEdits';

export type PdfTextFormat = {
  readonly actions: OfficeActions;
  readonly choices: OfficeChoices;
  readonly colours: OfficeColours | null;
  readonly fontSize: OfficeFontSize | null;
};

const NONE: PdfTextFormat = { actions: {}, choices: {}, colours: null, fontSize: null };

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

/** The one value every run holds, or null where two differ. */
function common<T>(runs: readonly BoxRun[], of: (run: BoxRun) => T): T | null {
  const values = runs.map(of);
  return values.length > 0 && values.every((value) => value === values[0]) ? values[0]! : null;
}

/** What a format of the caret's box reads and changes: the runs it reads, the characters it changes. */
function spanOf(at: PdfTextCaretAt, words: BoxText) {
  const length = BoxText.plain(words).length;
  const selected = at.start < at.end;
  const before = BoxText.runAt(words, at.start);
  return {
    runs: selected ? BoxText.between(words, at.start, at.end) : before ? [before] : [],
    from: selected ? at.start : 0,
    to: selected ? at.end : length,
  };
}

/**
 * The toolbar's and the menus' formats for the caret's box. `editing`: whether the person is in Editing, where alone
 * a caret stands in a box.
 */
export function usePdfTextFormat(edits: PdfTextEdits, editing: boolean): PdfTextFormat {
  const { caret } = edits;
  const at = useSyncExternalStore(caret.subscribe, caret.get, () => null);

  return useMemo((): PdfTextFormat => {
    if (!editing || !at) return NONE;
    const key = textEditKey(at.page, at.box);
    const words = edits.texts.get(key) ?? at.box.runs;
    const format = edits.formats.get(key);
    const { runs, from, to } = spanOf(at, words);
    const sizeOf = (run: BoxRun) =>
      run.format?.size ?? at.laid.sizes[run.look] ?? at.laid.shape.size;

    const apply = (patch: RunFormatPatch) => {
      track('Pdf', 'Changed', 'Text.Formatted');
      debugLog(`[pdf] text-format page=${at.page + 1} fields=${Object.keys(patch).join(',')}`);
      edits.restyle(at.page, at.box, BoxText.format(words, from, to, patch), format);
      caret.refocus();
    };
    const align = (to: BoxAlign) => {
      track('Pdf', 'Changed', 'Text.Formatted');
      debugLog(`[pdf] text-format page=${at.page + 1} fields=align`);
      edits.restyle(at.page, at.box, words, BoxFormat.patch(format, { align: to }));
      caret.refocus();
    };

    const lined = (kind: 'underline' | 'strike') =>
      common(runs, (run) => run.format?.[kind] === true) === true;
    const scripted = (kind: TextScript) => common(runs, (run) => run.format?.script) === kind;
    const toggleLine = (kind: 'underline' | 'strike') => ({
      run: () => apply({ [kind]: !lined(kind) }),
      checked: lined(kind),
    });
    const toggleScript = (kind: TextScript) => ({
      run: () => apply({ script: scripted(kind) ? null : kind }),
      checked: scripted(kind),
    });
    const size = common(runs, sizeOf);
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
      [TEXT_UNDERLINE]: toggleLine('underline'),
      [TEXT_STRIKETHROUGH]: toggleLine('strike'),
      [TEXT_SUPERSCRIPT]: toggleScript('super'),
      [TEXT_SUBSCRIPT]: toggleScript('sub'),
      [TEXT_SIZE_UP]: step(1),
      [TEXT_SIZE_DOWN]: step(-1),
      ...alignActions,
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
            const colour = common(runs, (run) => run.format?.colour ?? '');
            return colour === null ? null : colour || undefined;
          },
          set: (colour) => apply({ colour }),
          leading: 'Reset',
          none: '#000000',
        },
      },
      fontSize: { read: () => size, set: (pt) => apply({ size: pt }) },
    };
  }, [editing, at, edits, caret]);
}
