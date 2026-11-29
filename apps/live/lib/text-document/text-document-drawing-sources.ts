// The tabs Insert > Drawing > From a LiveDoc document may take (docs/specs/034-text-documents/objects.md "Inserting and
// editing"): a document's canvases, a Diagram or Event Storming tab, in the tab list's order; never a drawing tab, a tab
// outside the person's share or one of another kind.
import type { TabSummary } from '@livedoc/api-schema';
import { tabKindOf } from '@livedoc/document';

const CANVAS_KINDS: ReadonlySet<string> = new Set(['diagram', 'event-storming']);

export function drawingSources(tabs: readonly TabSummary[]): TabSummary[] {
  return tabs.filter((t) => !t.drawingOf && !t.outOfScope && CANVAS_KINDS.has(tabKindOf(t)));
}
