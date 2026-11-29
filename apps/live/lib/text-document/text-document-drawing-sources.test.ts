import { describe, expect, it } from 'vitest';
import type { TabSummary } from '@livedoc/api-schema';
import { drawingSources } from './text-document-drawing-sources';

const tab = (id: string, more: Partial<TabSummary> = {}) =>
  ({ id, name: id, ...more }) as TabSummary;

describe('drawingSources', () => {
  it('keeps the canvas tabs, Diagram and Event Storming, in the tab list’s order', () => {
    const tabs = [
      tab('board', { kind: 'board' }),
      tab('diagram'),
      tab('es', { kind: 'event-storming' }),
    ];

    expect(drawingSources(tabs).map((t) => t.id)).toEqual(['diagram', 'es']);
  });

  it('leaves out a drawing tab, a tab outside the share and every other kind', () => {
    const tabs = [
      tab('drawing', { drawingOf: 'text' }),
      tab('hidden', { outOfScope: true }),
      tab('text', { kind: 'text-document' }),
      tab('sheet', { kind: 'sheet' }),
      tab('pdf', { kind: 'pdf' }),
      tab('form', { kind: 'form' }),
      tab('dashboard', { kind: 'dashboard' }),
    ];

    expect(drawingSources(tabs)).toEqual([]);
  });
});
