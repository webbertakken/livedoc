import { describe, expect, it } from 'vitest';
import { resolveTemplate } from './template-tab';
import { isTemplateKind, templateKindOf, TEMPLATES } from './templates';

// docs/specs/007-editor/templates-by-mode.md "Retired templates": a retired kind (the device wireframes, then the Pages
// templates that replaced them) names no template, so a link or an agent naming one makes none.
describe('retired templates', () => {
  it.each([
    'mobile-wireframe',
    'laptop-wireframe',
    'browser-wireframe',
    'wireframe-mobile-app',
    'slide-deck',
    'article',
  ])('%s names none', (old) => {
    expect(isTemplateKind(old)).toBe(false);
    expect(TEMPLATES.some((t) => (t.kind as string) === old)).toBe(false);
    expect(templateKindOf(old)).toBeNull();
    expect(resolveTemplate(old)).toBeNull();
  });

  it('passes a live kind through and refuses anything else', () => {
    expect(templateKindOf('kanban')).toBe('kanban');
    expect(templateKindOf('not-a-template')).toBeNull();
    expect(templateKindOf(42)).toBeNull();
    expect(templateKindOf('hasOwnProperty')).toBeNull();
  });
});
