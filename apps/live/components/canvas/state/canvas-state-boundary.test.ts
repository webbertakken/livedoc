// docs/specs/006-document/kinds-outside-the-canvas.md "The editor's state": a field of the canvas's state is the
// canvas's alone. The document core (what useEditorContext gives every reader outside the canvas: the shortcuts, the
// search and command palette, a surface's menus and panels, split view's other pane) names none of them, so no reader
// outside the canvas's provider can reach a canvas act; the type check fails the moment one is put back in the core.
import { describe, expectTypeOf, it } from 'vitest';
import type { DocumentCore } from '@/app/document/[id]/EditorContext';
import type { CanvasState } from './useCanvasState';

describe('the canvas’s state', () => {
  it('shares no field with the document core', () => {
    expectTypeOf<Extract<keyof CanvasState, keyof DocumentCore>>().toEqualTypeOf<never>();
  });

  it('holds the acts that left the core', () => {
    expectTypeOf<CanvasState>().toHaveProperty('endVote');
    expectTypeOf<CanvasState>().toHaveProperty('structureActions');
    expectTypeOf<CanvasState>().toHaveProperty('beginErase');
  });
});
