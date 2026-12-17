// A text box's edits as the live changes hold them (docs/specs/035-pdf-documents/editing-text.md "Typing", "Boxes as
// objects", "Together"): a box's name on its page and among the edits, every edit held read back as the engine takes it,
// and the change that writes a box's words.
import type * as Y from 'yjs';
import {
  type BoxFormat,
  BoxText,
  PdfChange,
  PdfLiveChanges,
  TextBoxEntry,
  ObjectKey,
  ObjectName,
  ADDED_LOOK,
  AddedTextBox,
  PageTextEntry,
  type AddedName,
  type PageName,
  type PageInfo,
  type TextBox,
  type TextBoxEdit,
} from '@livedoc/pdf-documents';
import { debugLog } from '@/lib/debug-log';
import { track } from '@/lib/telemetry';
import { fallbackAlone } from './pdf-default-font';

/** A box's name on its page: its first fragment, or an added box's own name. */
export const textBoxId = (box: Pick<TextBox, 'fragments' | 'added'>): string =>
  box.added ? box.added.name : String(box.fragments[0]);

/** The look typed text takes where nothing in the box comes before it: its first run's, or the box's own. */
export const firstLookOf = (box: Pick<TextBox, 'fragments' | 'added' | 'runs'>): number =>
  box.runs[0]?.look ?? (box.added ? ADDED_LOOK : box.fragments[0]!);

/** A box's name among the edits: its page and its name on it. */
export const textEditKey = (page: number, box: Pick<TextBox, 'fragments' | 'added'>): string =>
  `${page}:${textBoxId(box)}`;

/** Words typed and not yet written, with the box they replace and its format. */
export type Typing = {
  readonly page: number;
  readonly box: TextBox;
  readonly text: BoxText;
  readonly format: BoxFormat | undefined;
};

const sameWords = (one: BoxText, other: BoxText) => JSON.stringify(one) === JSON.stringify(other);

/** Every edit the live changes hold on a page of the file, by its key, as the engine takes it; and the boxes added. */
export function heldEdits(doc: Y.Doc, pages: readonly Pick<PageInfo, 'name'>[]) {
  const index = new Map(pages.map(({ name }, at) => [name, at]));
  const edits = new Map<string, TextBoxEdit>();
  const added = new Map<string, TextBox>();
  for (const { page, object, edit } of PdfLiveChanges.textBoxEdits(doc)) {
    const at = index.get(page);
    if (at === undefined) continue;
    const held = PageTextEntry.edit(at, edit);
    if (edit.kind === 'added') {
      const name = object as AddedName;
      const box = AddedTextBox.box(name, AddedTextBox.look(edit), held.text);
      added.set(textEditKey(at, box), box);
      edits.set(textEditKey(at, box), held);
    } else edits.set(textEditKey(at, { fragments: held.lines[0]! }), held);
  }
  return { edits, added };
}

/** Each page's added boxes, by page index, in the order of their keys. */
export function addedByPage(added: ReadonlyMap<string, TextBox>): Map<number, TextBox[]> {
  const pages = new Map<number, TextBox[]>();
  for (const [key, box] of added) {
    const page = Number(key.slice(0, key.indexOf(':')));
    const list = pages.get(page);
    if (list) list.push(box);
    else pages.set(page, [box]);
  }
  return pages;
}

/**
 * The change that writes a box's words typed: its whole edit, or its edit taken away where the words are the box's
 * own again; an added box put whole, or taken away once it holds no words (editing-text.md "Boxes as objects": Add).
 */
export function changeOf(doc: Y.Doc, page: PageName, typed: Typing): PdfChange | null {
  const { box, text, format } = typed;
  const name = box.added ? box.added.name : ObjectName.of(box.fragments[0]!);
  const held = doc.getMap('objects').has(ObjectKey.of(page, name));
  if (box.added) {
    if (BoxText.plain(text) === '') return held ? PdfChange.clearTextBox(page, name) : null;
    if (!held) {
      track('Pdf', 'Added', 'TextBox');
      debugLog(`[pdf] text-added page=${typed.page + 1}`);
    }
    return PdfChange.addTextBox(
      page,
      box.added.name,
      AddedTextBox.of(box.added.look, text, format),
    );
  }
  if (!sameWords(text, box.runs) || !fallbackAlone(format))
    return PdfChange.editTextBox(page, TextBoxEntry.of(box.lines, text, format));
  return held ? PdfChange.clearTextBox(page, name) : null;
}
