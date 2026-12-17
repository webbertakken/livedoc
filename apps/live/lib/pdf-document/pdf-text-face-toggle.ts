// Bold and Italic for the caret's text box (docs/specs/035-pdf-documents/editing-text.md "Formatting": Bold and
// italic): checked where every run read is bold, or italic, by its format or else its fragment's own; pressed, every
// run changed takes the other, set back to no format where that is its fragment's own. Unavailable where a run changed
// has no face of its family in the weight and slant it would take, so nothing is ever drawn in a faked face. Pure.
import { BoxFaces, type BoxRun, type FaceStyle, type TextBoxLaidOut } from '@livedoc/pdf-documents';
import type { PdfCaretFormat } from './pdf-text-caret-format';

export type FaceToggleKind = keyof FaceStyle;

/** A toolbar toggle and a checkable menu item, as the office actions take it. */
export type FaceToggle = {
  readonly run: () => void;
  readonly checked: boolean;
  readonly disabled: boolean;
};

const REGULAR: FaceStyle = { bold: false, italic: false };

/** A run's fragment's own weight and slant. */
const ownStyle = (laid: TextBoxLaidOut, run: BoxRun): FaceStyle => laid.styles[run.look] ?? REGULAR;

/** A run's weight and slant as it is drawn: its format's, else its fragment's own. */
const styleOf = (laid: TextBoxLaidOut, run: BoxRun): FaceStyle => {
  const own = ownStyle(laid, run);
  return { bold: run.format?.bold ?? own.bold, italic: run.format?.italic ?? own.italic };
};

/** Bold or Italic for the caret's box; `then` runs after a change, to put the caret back. */
export function faceToggle(
  kind: FaceToggleKind,
  laid: TextBoxLaidOut,
  { runs, changed, setRuns }: Pick<PdfCaretFormat, 'runs' | 'changed' | 'setRuns'>,
  then: () => void,
): FaceToggle {
  const checked = runs.length > 0 && runs.every((run) => styleOf(laid, run)[kind]);
  const to = !checked;
  const disabled =
    changed.length === 0 ||
    changed.some(
      (run) =>
        BoxFaces.held(
          run.format?.font ?? laid.fonts[run.look] ?? '',
          { ...styleOf(laid, run), [kind]: to },
          laid.pageFonts,
        ) === null,
    );
  return {
    checked,
    disabled,
    run: () => {
      setRuns((run) => ({ [kind]: ownStyle(laid, run)[kind] === to ? null : to }));
      then();
    },
  };
}
