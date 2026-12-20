// The headings of the open file (docs/specs/035-pdf-documents/document-tools.md "Making bookmarks from headings"):
// every page's heading elements where its tags name any; else every page's blocks of text, each with the size most of
// its characters are set at, against the body size of the whole file. Reading them changes nothing.
import {
  BookmarkHeadings,
  type HeadingFound,
  type HeadingsRead,
  type SizedBlock,
} from '../bookmark-headings';
import { PDF_HEADINGS_MAX } from '../limits';
import { TextBoxGrouping } from '../text-box-grouping';
import { readPageTags } from './read-tags';
import { readPageText } from './read-text';
import { readTextFragments } from './read-text-fragments';
import type { ReaderFile } from './reader-file';

/** Every heading the file's tags name, page by page; stops once more than can be listed are found. */
function headingsOfTags(file: ReaderFile): HeadingFound[] {
  const found: HeadingFound[] = [];
  for (let index = 0; index < file.count && found.length <= PDF_HEADINGS_MAX; index += 1) {
    const tags = readPageTags(file, index);
    if (!tags || tags.elements.length === 0) continue;
    const page = readPageText(file, index);
    if (!page?.marked) continue;
    found.push(...BookmarkHeadings.ofTags(tags.elements, page, index));
  }
  return found;
}

/** Every page's blocks with their sizes, and how many characters the file sets at each size. */
function blocksOf(file: ReaderFile): { blocks: SizedBlock[]; characters: Map<number, number> } {
  const blocks: SizedBlock[] = [];
  const characters = new Map<number, number>();
  for (let index = 0; index < file.count; index += 1) {
    const read = readTextFragments(file, index);
    if (!read) continue;
    const byAt = new Map(read.fragments.map((fragment) => [fragment.at, fragment]));
    for (const fragment of read.fragments)
      characters.set(fragment.size, (characters.get(fragment.size) ?? 0) + fragment.text.length);
    const boxes = TextBoxGrouping.group(read.fragments, { rules: null, blocks: null }, []);
    for (const box of boxes) {
      const parts = box.fragments.flatMap((at) => byAt.get(at) ?? []);
      const largest = parts.reduce<(typeof parts)[number] | null>(
        (best, each) => (!best || each.text.length > best.text.length ? each : best),
        null,
      );
      if (!largest) continue;
      blocks.push({
        page: index,
        text: box.text,
        lines: box.lines.length,
        size: largest.size,
        top: Math.max(...box.corners.map((corner) => corner.y)),
      });
    }
  }
  return { blocks, characters };
}

/** The file's headings: by its tags where they name any, else by the sizes of its text. */
export function readHeadings(file: ReaderFile): HeadingsRead {
  if (!file.doc) return BookmarkHeadings.listed('none', []);
  const tagged = headingsOfTags(file);
  if (tagged.length > 0) return BookmarkHeadings.listed('tags', tagged);
  const { blocks, characters } = blocksOf(file);
  return BookmarkHeadings.listed(
    'sizes',
    BookmarkHeadings.bySize(blocks, BookmarkHeadings.bodySize(characters)),
  );
}
