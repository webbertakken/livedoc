import { sameValue } from '@livedoc/edit-operations';
import type { Element, Tab } from '@livedoc/document';

// Whether a save changes nothing but the ideas in an Idea box (docs/specs/012-collaboration/idea-box.md), so that no
// record of it may name who saved.

type StoredTab = Tab & Partial<Record<'rev' | 'documentId' | 'orderIndex' | 'updatedAt', unknown>>;

const isIdeaBox = (el: Element): boolean => el.type === 'shape' && el.shape === 'idea-box';

function withoutIdeas(tab: StoredTab): Tab {
  const {
    rev: _rev,
    documentId: _documentId,
    orderIndex: _order,
    updatedAt: _at,
    folder: _folder,
    ...body
  } = tab;
  return {
    ...body,
    elements: body.elements.map((el) => {
      if (!isIdeaBox(el)) return el;
      const {
        ideaCards: _cards,
        ideaCardIds: _ids,
        ...box
      } = el as Element & {
        ideaCards?: unknown;
        ideaCardIds?: unknown;
      };
      return box;
    }),
  };
}

export function bringsOnlyIdeas(next: Tab, stored: StoredTab): boolean {
  if (!next.elements.some(isIdeaBox)) return false;
  return sameValue(withoutIdeas(next), withoutIdeas(stored));
}
