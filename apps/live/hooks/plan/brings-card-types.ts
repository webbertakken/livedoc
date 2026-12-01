import type { Tab } from '@livedoc/document';

// What can bring card types (docs/specs/026-plan/item-types.md "The type catalogue"): boards, and Gantt charts
// (boardTypeIdsOf). Light, so the core can tell whether placing elements needs the Plan part at all.
export const bringsCardTypes = (el: Tab['elements'][number]): boolean =>
  el.type === 'shape' && (el.shape === 'plan-board' || el.shape === 'plan-view');
