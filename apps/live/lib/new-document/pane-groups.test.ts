import { describe, expect, it } from 'vitest';
import {
  NEW_DOCUMENT_BLANKS,
  isBlankTemplate,
  newDocumentBlankOf,
  newDocumentTemplateMode,
  templateOpening,
} from '@livedoc/templates';
import { TEMPLATE_STARTS } from '@/components/start/start-template-items';
import { paneGroupsFor } from './pane-groups';

const groupsOf = (id: string) => paneGroupsFor(newDocumentBlankOf(id)!);

// docs/specs/013-workspace/new-document-menu.md "The menu"
describe('paneGroupsFor', () => {
  it('lists a whole mode as its start does, Recommended first', () => {
    const groups = groupsOf('diagram');
    expect(groups[0]!.name).toBe('Recommended');
    expect(groups.map((g) => g.id)).toEqual(
      TEMPLATE_STARTS.diagram.groups
        .filter((g) => g.kinds.some((k) => !isBlankTemplate(k)))
        .map((g) => g.id)
        .filter((id) => groups.some((g) => g.id === id)),
    );
  });

  it('lists each template once, under its first group, never a blank', () => {
    for (const b of NEW_DOCUMENT_BLANKS) {
      if (!b.templates) continue;
      const kinds = paneGroupsFor(b).flatMap((g) => g.kinds);
      expect(new Set(kinds).size, b.id).toBe(kinds.length);
      expect(kinds.some(isBlankTemplate), b.id).toBe(false);
      expect(kinds.length, b.id).toBeGreaterThan(0);
      for (const k of kinds)
        expect(templateOpening(k), `${b.id} ${k}`).toBe(newDocumentTemplateMode(b.templates));
    }
  });

  // new-document-menu.md "The blanks": a kind lists no templates until its gallery has them.
  it('lists nothing for a document kind whose gallery has none', () => {
    for (const id of ['text-document', 'pdf-document']) expect(groupsOf(id)).toEqual([]);
  });

  // docs/specs/029-sheets/templates.md "The templates": the fifteen, under their sheet templates' groups (D521).
  it('lists the spreadsheet templates under Money, Work, and People and Life', () => {
    expect(groupsOf('spreadsheet')).toEqual([
      {
        id: 'Money',
        name: 'Money',
        kinds: ['budget-planner', 'invoice', 'expense-report', 'loan-calculator'],
      },
      {
        id: 'Work',
        name: 'Work',
        kinds: [
          'task-tracker',
          'timesheet',
          'sales-pipeline',
          'inventory',
          'threat-register',
          'driver-model',
          'value-stream',
        ],
      },
      {
        id: 'People and Life',
        name: 'People and Life',
        kinds: ['contact-list', 'guest-list', 'grade-book', 'habit-tracker'],
      },
    ]);
  });

  it('lists the mind maps and Event Storming for Brainstorm, and leaves them out of Diagram', () => {
    expect(groupsOf('brainstorm').map((g) => g.name)).toEqual(['Brainstorm']);
    expect(groupsOf('brainstorm')[0]!.kinds).toEqual([
      'mindmap',
      'mindmap-tree',
      'mindmap-bubble',
      'event-storming',
    ]);
    const diagram = groupsOf('diagram').flatMap((g) => g.kinds);
    expect(diagram).not.toContain('mindmap');
    expect(diagram).not.toContain('mindmap-tree');
    expect(diagram).not.toContain('event-storming');
    expect(groupsOf('diagram').map((g) => g.id)).not.toContain('mindmaps');
    expect(diagram).toContain('flowchart');
  });

  it('lists a Plan family for Board and Form', () => {
    expect(groupsOf('board')[0]!.kinds).toContain('kanban');
    expect(groupsOf('board')[0]!.kinds).not.toContain('invoice');
    expect(groupsOf('form')[0]!.kinds).toContain('feedback-form');
  });
});
