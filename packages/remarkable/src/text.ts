// A page's typed text as paragraphs (docs/specs/020-import-export/remarkable-import.md "Mapping"), as rmscene's
// `TextDocument.from_scene_item` reads it (MIT, Rick Lupton): each text item expanded to one item per character (its
// id the item's, counting up), the characters put in the sequence's order, and split into paragraphs at each newline.
// Inline bold and italic codes are dropped: styles land as plain text (R1).
import type { RmRootText, RmTextItem } from './blocks';
import { orderCrdtItems } from './crdt-sequence';
import { idKey, type CrdtId } from './data-stream';

/** A paragraph style code (rmscene's `ParagraphStyle`). */
export const PARAGRAPH_STYLE = {
  basic: 0,
  plain: 1,
  heading: 2,
  bold: 3,
  bullet: 4,
  bullet2: 5,
  checkbox: 6,
  checkboxChecked: 7,
} as const;

export type RmParagraph = {
  readonly text: string;
  /** The newline character that starts it, or the end marker 0:0 for the first. */
  readonly start: CrdtId;
  /** Every character's id, for strokes anchored to one. */
  readonly chars: readonly CrdtId[];
  readonly style: number;
  /** Whether it carried inline bold or italic, dropped here. */
  readonly formatted: boolean;
};

const END_MARKER: CrdtId = { part1: 0, part2: 0 };

function expand(item: RmTextItem): RmTextItem[] {
  if (typeof item.value === 'number') return [item];
  const deleted = item.deletedLength > 0;
  const chars = deleted ? Array.from({ length: item.deletedLength }, () => '') : [...item.value];
  const out: RmTextItem[] = [];
  let id = item.id;
  let left = item.left;
  chars.forEach((char, i) => {
    const last = i === chars.length - 1;
    const right = last ? item.right : { part1: id.part1, part2: id.part2 + 1 };
    out.push({ id, left, right, deletedLength: deleted ? 1 : 0, value: char });
    left = id;
    id = right;
  });
  return out;
}

/** The text's paragraphs in order, each with its style (plain when none is stored). */
export function textParagraphs(text: RmRootText): RmParagraph[] {
  const chars = orderCrdtItems(text.items.flatMap(expand));
  const paragraphs: RmParagraph[] = [];
  let i = 0;
  while (i < chars.length) {
    let start = END_MARKER;
    if (chars[i]!.value === '\n') {
      start = chars[i]!.id;
      i += 1;
    }
    let content = '';
    let formatted = false;
    const ids: CrdtId[] = [];
    for (; i < chars.length && chars[i]!.value !== '\n'; i += 1) {
      const { value, id } = chars[i]!;
      if (typeof value === 'number') {
        formatted = true;
        continue;
      }
      content += value;
      if (value) ids.push(id);
    }
    paragraphs.push({
      text: content,
      start,
      chars: ids,
      style: text.styles.get(idKey(start)) ?? PARAGRAPH_STYLE.plain,
      formatted,
    });
  }
  return paragraphs;
}
