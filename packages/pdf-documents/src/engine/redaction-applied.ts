// A redaction mark's look when applied as one appearance (docs/specs/035-pdf-documents/redaction-and-protection.md
// "A redaction mark": In the file, its `RO`): each box it covers filled in its fill, then its overlay words in their
// colour and font over them. A reader applying the mark draws it where the mark stood, so the file needs no drawing of
// LiveDoc's own once applied. Its drawing is an artifact naming `APPLIED_REDACTION_KEY`, so the check that follows
// applying tells the overlay's words from text left under the mark.
import type { RedactionMark } from '../mark';
import { MarkDrawing } from '../mark-drawing';
import { MarkWords } from '../mark-words';
import { appearanceOf, type Appearance, type RunSetter } from './appearance';

const NOTHING = { fills: [], strokes: [] };

/** The artifact's property that marks a redaction's drawing when applied. */
export const APPLIED_REDACTION_KEY = 'LDr';

/** `look` set apart as the artifact a redaction draws. */
const marked = (look: Appearance): Appearance => ({
  ...look,
  content: `/Artifact << /${APPLIED_REDACTION_KEY} true >> BDC\n${look.content}\nEMC`,
});

/** What `mark` draws once applied; null where it draws nothing, no fill and no overlay words. */
export function appliedAppearance(
  mark: RedactionMark,
  setter: RunSetter | null,
): Appearance | null {
  const words = MarkWords.applied(mark);
  const filled = mark.fill
    ? appearanceOf(MarkDrawing.applied(mark), { colour: mark.fill, opacity: 1 })
    : null;
  const worded =
    words && words.lines.length > 0 && mark.overlay
      ? appearanceOf(NOTHING, { colour: mark.overlay.colour, opacity: 1 }, words, setter)
      : null;
  if (!filled || !worded) {
    const one = filled ?? worded;
    return one ? marked(one) : null;
  }
  const boxes = [filled.box, worded.box];
  return marked({
    content: `${filled.content}\n${worded.content}`,
    box: [
      Math.min(...boxes.map((box) => box[0])),
      Math.min(...boxes.map((box) => box[1])),
      Math.max(...boxes.map((box) => box[2])),
      Math.max(...boxes.map((box) => box[3])),
    ],
    opacity: null,
    fonts: worded.fonts,
    faces: worded.faces,
  });
}
