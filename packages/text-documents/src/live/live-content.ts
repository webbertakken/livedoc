// What a text document holds, by the empty document clean-up's test (docs/specs/013-workspace/empty-document-cleanup.md
// "Which documents"). Nothing is named; everything else is content, so a node added later keeps its document until it is
// named here.
import * as Y from 'yjs';
import { DOCUMENT_MAP, PARAGRAPH } from './live-names';
import { liveStoryIds, storyFragment } from './live-stories';
import { liveTabFragments } from './live-tabs';
import { LiveThreads } from './live-threads';

/** An empty page's one element: a paragraph, which is content by what stands in it alone. */
const isParagraph = (node: unknown): node is Y.XmlElement =>
  node instanceof Y.XmlElement && node.nodeName === PARAGRAPH;

const nodeHoldsContent = (node: unknown): boolean => {
  if (node instanceof Y.XmlText) return node.length > 0;
  return isParagraph(node) ? node.toArray().some(nodeHoldsContent) : true;
};

const fragmentHoldsContent = (fragment: Y.XmlFragment): boolean =>
  fragment.toArray().some(nodeHoldsContent);

/** Whether the document holds anything but empty paragraphs: in a tab, a header, a footer or a note, or beside them. */
export const liveDocumentHoldsContent = (doc: Y.Doc): boolean =>
  liveTabFragments(doc).some(fragmentHoldsContent) ||
  liveStoryIds(doc).some((id) => fragmentHoldsContent(storyFragment(doc, id))) ||
  doc.getMap<unknown>(DOCUMENT_MAP).has('watermark') ||
  LiveThreads.read(doc).length > 0;

/**
 * Whether a stored item is writing: words, an object, a block or a comment. Formatting and a map's values (styles,
 * metadata, a file's own parts) are none, and neither is an item whose content has gone.
 */
const isWriting = (item: Y.Item): boolean => {
  const { content } = item;
  if (content instanceof Y.ContentType)
    return !(content.type instanceof Y.XmlText || isParagraph(content.type));
  return !(
    content instanceof Y.ContentFormat ||
    content instanceof Y.ContentAny ||
    content instanceof Y.ContentBinary ||
    content instanceof Y.ContentJSON ||
    content instanceof Y.ContentDeleted
  );
};

/**
 * Whether anything was ever written in the state the updates make, taken out since or not: what its version history
 * can bring back. Read without a document.
 */
export const everWritten = (updates: readonly Uint8Array[]): boolean =>
  updates.some((update) =>
    Y.decodeUpdate(update).structs.some((struct) => struct instanceof Y.Item && isWriting(struct)),
  );
