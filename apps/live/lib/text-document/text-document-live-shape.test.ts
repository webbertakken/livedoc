// docs/specs/034-text-documents/review.md "How a suggestion is kept": what may stand in the live writing is one closed
// list, and the editor draws exactly that. A node, a mark or an attribute added to the editor's schema is refused in a
// Participant's update until it has its shape on the list, and this says so first.
import { describe, expect, it } from 'vitest';
import type { NodeType } from 'prosemirror-model';
import { LiveShape } from '@livedoc/text-documents';
import { textDocumentSchema } from './text-document-schema';
import { isUndrawn } from './text-document-undrawn';

const types: readonly NodeType[] = Object.values(textDocumentSchema.nodes).filter(
  (type) => !isUndrawn(type.name),
);
const drawn = types.filter((type) => type.name !== 'doc' && !type.isText);
const heldBy = (parent: NodeType): string[] =>
  types
    .filter((type) => parent.contentMatch.matchType(type))
    .map((type) => (type.isText ? LiveShape.text : type.name))
    .sort();

describe('the closed list of the live writing', () => {
  it('names the elements the editor draws, and no others', () => {
    expect(Object.keys(LiveShape.elements).sort()).toEqual(drawn.map((type) => type.name).sort());
  });

  it.each(drawn.map((type) => [type.name, type] as const))(
    'gives %s the attributes the editor gives it, and what stands in it',
    (name, type) => {
      const element = LiveShape.elements[name]!;
      expect(Object.keys(element.attributes).sort()).toEqual(
        Object.keys(type.spec.attrs ?? {}).sort(),
      );
      expect([...(element.holds?.of ?? [])].sort()).toEqual(heldBy(type));
    },
  );

  it('puts in a body what the editor puts in one', () => {
    expect([...LiveShape.blocks].sort()).toEqual(heldBy(textDocumentSchema.nodes.doc!));
  });

  it('names the marks the editor draws, and no others', () => {
    expect([...LiveShape.marks].sort()).toEqual(Object.keys(textDocumentSchema.marks).sort());
  });
});
