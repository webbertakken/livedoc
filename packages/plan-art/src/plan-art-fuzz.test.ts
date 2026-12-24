import { fuzzMarkup } from '@livedoc/icons/markup-fuzz';
import type { DashboardLayout, ShapeElement, Tab } from '@livedoc/document';
import { formLook } from '@livedoc/document';
import { blankQuestion, QUESTION_TYPES, type FormDefinition } from '@livedoc/forms';
import { describe, expect, it } from 'vitest';
import { dashboardExportTab } from './dashboard-export';
import { formArt } from './form-art';
import { planViewArt } from './plan-view-art';
import { artData, card, NOW, shape } from './test-fixtures';

// Every field a Plan or a Form picture reads is written escaped (docs/specs/006-document/document-structure.md
// "Markup is written escaped").
const VIEWS = ['workload', 'priority-matrix', 'gantt', 'calendar'];
const CARDS = [
  card({ title: 'Ship it', status: 'todo', priority: 'urgent', due: '2026-10-14' }),
  card({ title: 'Launch', status: 'doing', start: '2026-10-05', due: '2026-10-25' }, 'project'),
];

describe('a plan view’s picture', () => {
  it.each(VIEWS)('writes no field of the view or its cards as it is: %s', (view) => {
    const input = {
      element: shape('v', 'plan-view', { planView: { view } }) as ShapeElement,
      cards: CARDS,
    };
    const { raw, renders } = fuzzMarkup(input, ({ element, cards }) =>
      planViewArt(element, artData(cards), 'light'),
    );

    expect(raw).toEqual([]);
    expect(renders).toBeGreaterThan(20);
  });
});

describe('a Dashboard’s picture', () => {
  it('writes no field of its layout as it is', () => {
    const style = {
      preset: 'soft',
      fill: '#ffffff',
      stroke: '#0f172a',
      text: '#0f172a',
      borderWidth: 'medium',
      borderStyle: 'dashed',
    } as const;
    const words = { title: 'Notes', text: 'A line', style };
    const dashboard: DashboardLayout = {
      rows: [
        {
          id: 'r1',
          height: 320,
          slots: [
            { id: 'a', span: 6, content: { type: 'note', ...words } },
            { id: 'b', span: 6, content: { type: 'title', ...words } },
          ],
        },
        {
          id: 'r2',
          height: 320,
          slots: [
            { id: 'c', span: 6, content: { type: 'element', elementId: 'v1' } },
            { id: 'd', span: 6, content: { type: 'tab', tabId: 'gone', of: 'board' } },
          ],
        },
      ],
    };
    const view = shape('v1', 'plan-view', { planView: { view: 'workload' } });
    const { raw, renders } = fuzzMarkup(dashboard, (layout) => {
      const tab: Tab = {
        id: 'd',
        name: 'D',
        kind: 'dashboard',
        elements: [view],
        dashboard: layout,
      };
      const { art } = dashboardExportTab({ tab, tabs: [tab], now: NOW, renderDiagram: () => '' });
      return [...art.values()].join('');
    });

    expect(raw).toEqual([]);
    expect(renders).toBeGreaterThan(100);
  });
});

describe('a form’s picture', () => {
  it('writes no field of its questions or its look as it is', () => {
    const form: FormDefinition = {
      v: 1,
      heading: 'Every type',
      description: 'One of each.',
      sections: [
        {
          id: 's-1',
          title: 'First',
          questions: QUESTION_TYPES.map((type, i) => blankQuestion(type, `q-${i}`)),
        },
      ],
    };
    const input = { form, tab: { theme: 'ocean', backgroundColor: '#ffffff' } };
    const { raw, renders } = fuzzMarkup(
      input,
      ({ form: asked, tab }) => formArt(asked, formLook(tab)).svg,
    );

    expect(raw).toEqual([]);
    expect(renders).toBeGreaterThan(100);
  });
});
