import { describe, expect, it } from 'vitest';
import { templateTabs } from '@livedoc/templates';
import { compileSeededTabs, seededTabName } from './document-seed';

// A seeded template's first tab name (docs/specs/026-plan/plan-templates.md "How a template with tabs is made").

describe('seededTabName', () => {
  const names = templateTabs('hiring-pipeline').map((d) => d.name);

  it('takes the name given', () => {
    expect(seededTabName('Hiring', 'hiring-pipeline')).toBe('Hiring');
    expect(seededTabName('Anything', 'not-a-template')).toBe('Anything');
    expect(seededTabName('Anything', undefined)).toBe('Anything');
  });

  it('keeps the template’s own first name when the name given is a later tab’s', () => {
    expect(names.length).toBeGreaterThan(1);
    expect(seededTabName(` ${names[1]!.toUpperCase()} `, 'hiring-pipeline')).toBe(names[0]);
  });

  it('so a seeded create never makes two tabs of one name', () => {
    const compiled = compileSeededTabs(
      [{ id: 't1', name: names[1], template: 'hiring-pipeline' }],
      'd1',
    );
    if ('refusal' in compiled) throw new Error('refused');
    const made = (compiled.tabs as { name: string }[]).map((t) => t.name);
    expect(new Set(made).size).toBe(made.length);
    expect(made).toEqual(names);
  });
});

// docs/specs/013-workspace/default-folders.md "Creation intent": a PDF document is Kind `pdf` however it arrives, so a
// create that names no intent (the editor's arriving PDF, an agent's import, a repository sync) is read by its file.
describe('compileSeededTabs, a PDF document', () => {
  const pdfTab = {
    id: 'p1',
    name: 'Contract',
    kind: 'pdf',
    elements: [],
    blob: 'a'.repeat(64),
    size: 9,
  };

  it('reads the intent of a create whose first tab is a PDF tab', () => {
    const compiled = compileSeededTabs([pdfTab], 'd1');
    if ('refusal' in compiled) throw new Error('refused');
    expect(compiled.intent).toEqual({ mode: 'diagram', tabKind: 'pdf' });
    expect(compiled.tabs).toEqual([pdfTab]);
  });

  it('reads none when a PDF tab is not the first', () => {
    const compiled = compileSeededTabs([{ id: 't1', name: 'Notes', elements: [] }, pdfTab], 'd1');
    if ('refusal' in compiled) throw new Error('refused');
    expect(compiled.intent).toBeNull();
  });
});
