// A page's text boxes as Editing shows them (docs/specs/035-pdf-documents/editing-text.md "Text boxes", "Split and
// Join"): its fragments grouped by its claims first (its edits' boxes and those grouped by hand), the rest by its tags
// where they cover the page, else by its geometry, the lines it draws keeping apart what they lie between. Reading
// them changes nothing of the page.
import { PageTags } from '../page-tags';
import { TextBoxGrouping, type PageClaims } from '../text-box-grouping';
import { TextBoxes, type PageTextBoxes } from '../text-boxes';
import { readPageRules } from './read-rules';
import { readPageTags } from './read-tags';
import { readPageText } from './read-text';
import { readTextFragments } from './read-text-fragments';
import type { ReaderFile } from './reader-file';

/** The page's text boxes, from at most `most` fragments; null where there is no such page. */
export function readTextBoxes(
  file: ReaderFile,
  index: number,
  claims: PageClaims,
  most?: number,
): PageTextBoxes | null {
  const read = readTextFragments(file, index, most);
  if (!read) return null;
  const tags = readPageTags(file, index);
  const reading = PageTags.read(tags, tags?.elements.length ? readPageText(file, index) : null);
  const blocks = reading.source === 'tags' && tags ? TextBoxes.blocksOf(tags.elements) : null;
  const context = { rules: readPageRules(file, index), blocks };
  const boxes = TextBoxGrouping.group(read.fragments, context, claims);
  return { source: blocks ? 'tags' : 'geometry', boxes, cut: read.cut };
}
