// The text boxes typed in (editing-text.md "Typing"), drawn by every reader that draws the pages, and the faces their
// characters the file's fonts lack are set in ("Missing glyphs"), read round by round before a box is laid out.
import { AddedTextBox, type AddedTextBoxEntry } from '../added-text-box';
import { BoxFaces } from '../box-faces';
import { BoxLayout } from '../box-layout';
import type { PdfEngineLog, TextBoxEdit, TextBoxLaidOut } from '../engine-contract';
import { TextBoxClipboard } from '../text-box-clipboard';
import { PDF_TEXT_BOX_COPY_ROOM_PT, TextBoxCopy, type CopiedTextBox } from '../text-box-copy';
import { outOfFrame } from '../text-fragment';
import { PDF_TEXT_BOX_PLACE_MAX_PT } from '../text-format';
import { BoxFaceRack } from './box-face-rack';
import type { PdfReader } from './reader';
import type { MarkFaceSource } from './typesetter';

export class ShownTextEdits {
  readonly #reader: PdfReader;
  readonly #faces: BoxFaceRack;
  readonly #log: PdfEngineLog;
  #edits: readonly TextBoxEdit[] = [];
  // The last set asked to be shown, settled: each set waits on the one before.
  #settled: Promise<unknown> = Promise.resolve();

  constructor(reader: PdfReader, faces: MarkFaceSource | null, log: PdfEngineLog) {
    this.#reader = reader;
    this.#faces = new BoxFaceRack(faces, log);
    this.#log = log;
    reader.useFaces(this.#faces);
  }

  /** The faces the boxes are set in: the sets of headers and footers are set in the same. */
  get faces(): BoxFaceRack {
    return this.#faces;
  }

  /** Has another reader of the file, a drawing copy's, draw the same edits in the same faces. */
  drawnBy(drawer: PdfReader): void {
    drawer.useFaces(this.#faces);
    drawer.showTextEdits(this.#edits);
  }

  /** Drops the edits, as another file opens. */
  forget(): void {
    this.#edits = [];
  }

  /**
   * Shows `edits` on the reader and on `copy`'s, in the order asked: a later set is never overtaken by an earlier one
   * still reading its faces.
   */
  show(
    edits: readonly TextBoxEdit[],
    copy: () => PdfReader | null | undefined,
  ): Promise<(TextBoxLaidOut | null)[]> {
    const shown = this.#settled.then(async () => {
      await this.#readFaces(edits);
      return this.#apply(edits, copy());
    });
    this.#settled = shown.catch(() => undefined);
    return shown;
  }

  /** Lays `edit` out for the caret, its faces read first. */
  async lay(edit: TextBoxEdit): Promise<TextBoxLaidOut | null> {
    await this.#readFaces([edit]);
    return this.#reader.layTextBox(edit);
  }

  /**
   * A box of the file's own as a copy takes it (editing-text.md "Boxes as objects": A box of the file's own); a box of
   * one line stays one, wider where the font it is copied in sets it longer.
   */
  async copy(edit: TextBoxEdit): Promise<CopiedTextBox | null> {
    const laid = await this.lay(edit);
    const looks = laid && this.#reader.copiedLooks(edit, laid);
    if (!looks) return null;
    const lines = laid.layout.lines.length;
    const as = (entry: AddedTextBoxEntry) => this.lay(AddedTextBox.edit(edit.page, entry));
    let entry = TextBoxCopy.of(edit, { shape: laid.shape, lines, looks });
    let set = entry && (await as(entry));
    if (entry && set && lines === 1 && set.layout.lines.length > 1) {
      const [line] =
        (await as(TextBoxCopy.widened(entry, PDF_TEXT_BOX_PLACE_MAX_PT - entry.width)))?.layout
          .lines ?? [];
      const length = line ? line.x.at(-1)! - line.x[0]! : 0;
      entry = TextBoxCopy.widened(
        entry,
        Math.max(0, length + PDF_TEXT_BOX_COPY_ROOM_PT - entry.width),
      );
      set = await as(entry);
    }
    if (!entry || !set) return null;
    const { angle } = set.layout;
    const { left, right, bottom, top } = BoxLayout.bounds(set.layout, set.shape);
    const corners = [
      { x: left, y: bottom },
      { x: right, y: bottom },
      { x: right, y: top },
      { x: left, y: top },
    ].map((corner) => outOfFrame(corner, angle));
    const kept = [...looks.values()].every(({ font }) => BoxFaces.serves(font.family));
    return { box: TextBoxClipboard.of(entry, corners), font: kept ? null : entry.font };
  }

  /** Reads every face the edits' characters ask for, round by round, until each is answered or left out. */
  async #readFaces(edits: readonly TextBoxEdit[]): Promise<void> {
    for (let wanted = this.#reader.boxFacesWanted(edits); wanted.size > 0;) {
      await this.#faces.load(wanted);
      wanted = this.#reader.boxFacesWanted(edits);
    }
  }

  /** What was laid out, and what stood in for a file's font, logged. */
  #apply(edits: readonly TextBoxEdit[], copy: PdfReader | null | undefined) {
    this.#edits = [...edits];
    const laid = this.#reader.showTextEdits(this.#edits);
    copy?.showTextEdits(this.#edits);
    const missing = laid.reduce((sum, each) => sum + (each?.missing ?? 0), 0);
    const gone = laid.filter((each) => !each).length;
    this.#log(`[pdf] text-edits count=${laid.length} gone=${gone} missing=${missing}`);
    const answered = new Map<string, number>();
    for (const each of laid)
      for (const [answer, count] of Object.entries(each?.answered ?? {}))
        answered.set(answer, (answered.get(answer) ?? 0) + (count ?? 0));
    for (const [answer, count] of answered)
      this.#log(`[pdf] glyph-missing count=${count} answered=${answer}`);
    return laid;
  }
}
