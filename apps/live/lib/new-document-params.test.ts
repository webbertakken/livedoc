import { describe, expect, it } from 'vitest';
import { templateCreateHref } from '@livedoc/templates';
import {
  choosePlacementAgainUrl,
  placementParamsFromSearch,
  wizardBypassKind,
  wizardBypassTabKind,
  wizardTextTemplate,
  wizardGallery,
  galleryChoiceHref,
  SEARCH_PRESET_MAX,
  wizardPresetMode,
  wizardPresetQuery,
  wizardStartsBlank,
} from './new-document-params';

describe('wizardBypassKind (docs/specs/007-editor/new-document-route.md)', () => {
  it('reads ?blank as the blank template, whatever its value', () => {
    expect(wizardBypassKind('?blank=1')).toBe('blank');
    expect(wizardBypassKind('?blank')).toBe('blank');
    expect(wizardBypassKind('?folder=f1&blank=true')).toBe('blank');
  });

  it('reads ?template=<kind> for a catalogue kind', () => {
    expect(wizardBypassKind('?template=kanban')).toBe('kanban');
    expect(wizardBypassKind('?team=t1&template=er-diagram')).toBe('er-diagram');
  });

  it('opens nothing for a retired template (a stale link): the wizard shows', () => {
    expect(wizardBypassKind('?template=browser-wireframe')).toBeNull();
    expect(wizardBypassKind('?template=wireframe-website')).toBeNull();
  });

  it('falls back to the wizard for an unknown kind or no bypass', () => {
    expect(wizardBypassKind('?template=not-a-template')).toBeNull();
    expect(wizardBypassKind('?template=')).toBeNull();
    expect(wizardBypassKind('?folder=f1')).toBeNull();
    expect(wizardBypassKind('')).toBeNull();
  });

  it('lets blank win when both are present', () => {
    expect(wizardBypassKind('?template=kanban&blank=1')).toBe('blank');
  });

  it('reads back the link the templates package builds for the gallery', () => {
    expect(wizardBypassKind(templateCreateHref('swot').slice('/new'.length))).toBe('swot');
  });
});

describe('choosePlacementAgainUrl (docs/specs/007-editor/new-document-route.md)', () => {
  it('drops the refused placement and the bypass, so the wizard starts from the root of My Documents', () => {
    expect(choosePlacementAgainUrl('?blank=1&team=t1&folder=f1')).toBe('/new');
  });

  it('keeps every other param', () => {
    expect(choosePlacementAgainUrl('?template=flowchart&folder=f1&mode=draw&cta=hero')).toBe(
      '/new?mode=draw&cta=hero',
    );
  });

  it('is plain /new for a plain visit', () => {
    expect(choosePlacementAgainUrl('')).toBe('/new');
  });
});

// docs/specs/007-editor/new-document-route.md "?mode= and ?q=": the template step's presets.
describe('wizardPresetMode / wizardPresetQuery', () => {
  it('reads a known mode, and ignores an unknown one', () => {
    expect(wizardPresetMode('?mode=draw')).toBe('draw');
    expect(wizardPresetMode('?folder=f1&mode=plan&via=Home.HeroBuild')).toBe('plan');
    // Pages is gone: a link naming it, by any of its names, preselects nothing.
    expect(wizardPresetMode('?mode=pages')).toBeNull();
    expect(wizardPresetMode('?mode=illustrate')).toBeNull();
    expect(wizardPresetMode('?mode=sideways')).toBeNull();
    expect(wizardPresetMode('')).toBeNull();
  });

  it('reads the words, trimmed and capped, and ignores none', () => {
    expect(wizardPresetQuery('?q=mind%20map')).toBe('mind map');
    expect(wizardPresetQuery('?q=%20%20article%20')).toBe('article');
    expect(wizardPresetQuery(`?q=${'x'.repeat(80)}`)).toHaveLength(SEARCH_PRESET_MAX);
    expect(wizardPresetQuery('?q=%20')).toBeNull();
    expect(wizardPresetQuery('?mode=draw')).toBeNull();
  });
});

describe('placementParamsFromSearch', () => {
  it('reads a folder, a team, or a team folder', () => {
    expect(placementParamsFromSearch('?folder=f1')).toEqual({ folderId: 'f1' });
    expect(placementParamsFromSearch('?team=t1')).toEqual({ teamId: 't1' });
    expect(placementParamsFromSearch('?team=t1&folder=f1')).toEqual({
      folderId: 'f1',
      teamId: 't1',
    });
  });

  it('is no placement without either, an empty param included', () => {
    expect(placementParamsFromSearch('')).toEqual({});
    expect(placementParamsFromSearch('?blank=1')).toEqual({});
    expect(placementParamsFromSearch('?folder=&team=')).toEqual({});
  });
});

describe('wizardStartsBlank (docs/specs/007-editor/new-document-route.md "Start Blank after a mode")', () => {
  it('reads ?start=blank, beside any other param', () => {
    expect(wizardStartsBlank('?start=blank')).toBe(true);
    expect(wizardStartsBlank('?start=blank&via=Home.HeaderBlank')).toBe(true);
  });

  it('is off without it or for any other value', () => {
    expect(wizardStartsBlank('')).toBe(false);
    expect(wizardStartsBlank('?start')).toBe(false);
    expect(wizardStartsBlank('?start=templates')).toBe(false);
  });

  it('is not a bypass: the wizard still asks for a mode', () => {
    expect(wizardBypassKind('?start=blank')).toBeNull();
  });
});

describe('wizardTextTemplate (docs/specs/034-text-documents/starting-and-finding.md "Where the gallery shows")', () => {
  it('reads ?template=<id> naming a text document template', () => {
    expect(wizardTextTemplate('?template=text-letter')).toBe('text-letter');
    expect(wizardTextTemplate('?template=text-project-brief&folder=f1')).toBe('text-project-brief');
  });

  it('is nothing for a canvas template, an unknown text id or none', () => {
    expect(wizardTextTemplate('?template=kanban')).toBeNull();
    expect(wizardTextTemplate('?template=text-nothing')).toBeNull();
    expect(wizardTextTemplate('')).toBeNull();
  });

  it('skips the wizard as a text document blank does', () => {
    expect(wizardBypassKind('?template=text-essay')).toBe('blank');
    expect(wizardBypassTabKind('?template=text-essay')).toBe('text-document');
  });
});

describe('the text document gallery page (docs/specs/034-text-documents/starting-and-finding.md "Where the gallery shows")', () => {
  it('reads ?gallery=text-document, and nothing else as a gallery', () => {
    expect(wizardGallery('?gallery=text-document')).toBe('text-document');
    expect(wizardGallery('?gallery=pdf-document')).toBeNull();
    expect(wizardGallery('')).toBeNull();
  });

  it('is not a bypass: the gallery page asks', () => {
    expect(wizardBypassKind('?gallery=text-document')).toBeNull();
  });

  // docs/specs/029-sheets/templates.md "Where they show": the spreadsheet's gallery the same way.
  it('reads ?gallery=spreadsheet as the spreadsheet gallery, not a bypass', () => {
    expect(wizardGallery('?gallery=spreadsheet')).toBe('spreadsheet');
    expect(wizardBypassKind('?gallery=spreadsheet')).toBeNull();
  });

  it('leads a spreadsheet gallery choice to the address that makes it, its blank a spreadsheet', () => {
    expect(galleryChoiceHref('?gallery=spreadsheet&folder=f1', 'budget-planner')).toBe(
      '/new?folder=f1&template=budget-planner',
    );
    expect(galleryChoiceHref('?gallery=spreadsheet', 'blank')).toBe('/new?kind=spreadsheet');
  });

  it('leads a choice to the address that makes it, keeping the place', () => {
    expect(galleryChoiceHref('?gallery=text-document&folder=f1', 'text-letter')).toBe(
      '/new?folder=f1&template=text-letter',
    );
    expect(galleryChoiceHref('?gallery=text-document&team=t1', 'blank')).toBe(
      '/new?team=t1&kind=text-document',
    );
  });
});
