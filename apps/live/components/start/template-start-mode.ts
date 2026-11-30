// Which template start an empty tab shows (docs/specs/007-editor/start-diagramming.md "When it shows"): Start
// Sketching or Start Diagramming (Start a Workshop with the Workshop control on), to someone who can edit, while the
// tab is empty, outside zen and embed, with no draw tool armed. Sketch keeps a pen in hand on an empty tab, so there an
// armed pen does not hide it. Empty is no elements. A Plan start has Start Planning.
import type { EditorMode } from '@livedoc/document';
import type { TemplateStartMode } from './start-template-items';

export function templateStartMode(at: {
  hydrated: boolean;
  zen: boolean;
  embed: boolean;
  readOnly: boolean;
  drawToolArmed: boolean;
  mode: EditorMode;
  // The Workshop control: on an empty Structured tab it swaps Start Diagramming for Start a Workshop.
  workshop: boolean;
  elementCount: number;
}): TemplateStartMode | null {
  if (!at.hydrated || at.zen || at.embed || at.readOnly) return null;
  if (at.drawToolArmed && at.mode !== 'draw') return null;
  if (at.elementCount > 0) return null;
  if (at.mode === 'diagram') return at.workshop ? 'workshop' : 'diagram';
  if (at.mode === 'draw') return 'draw';
  return null;
}
