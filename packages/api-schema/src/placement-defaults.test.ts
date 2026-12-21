import { describe, expect, it } from 'vitest';
import { TAB_OPENINGS, ES_BOARD_LAYER_ID } from '@livedoc/document';
import {
  PLACEMENT_DEFAULT_KEYS,
  SPECIFIC_TAB_KINDS,
  TEMPLATE_FAMILIES,
  candidateKeysFor,
  creationIntentOf,
  defaultKeysFor,
  isPlacementDefaultKey,
  legacyPlacementDefaultKeys,
  parsePlacementDefaultKey,
  placementDefaultTelemetryType,
  readCreationIntent,
} from './placement-defaults';

// Default folders (docs/specs/013-workspace/default-folders.md): the keys, generated from three closed
// lists, the creation intent a create carries, and the order a create's keys are tried in.

describe('PLACEMENT_DEFAULT_KEYS', () => {
  it('holds the ten keys in the order the list shows them', () => {
    expect(PLACEMENT_DEFAULT_KEYS).toEqual([
      'mode:draw',
      'mode:diagram',
      'mode:workshop',
      'mode:plan',
      'kind:event-storming',
      'kind:text-document',
      'kind:sheet',
      'kind:pdf',
      'template:retrospective',
      'template:kanban',
    ]);
  });

  it('has one mode key per editor mode, in their order', () => {
    expect(PLACEMENT_DEFAULT_KEYS.filter((k) => k.startsWith('mode:'))).toEqual(
      TAB_OPENINGS.map((mode) => `mode:${mode}`),
    );
  });

  it('has one kind key per specific tab kind, the general tab having none', () => {
    expect(SPECIFIC_TAB_KINDS).toEqual(['event-storming', 'text-document', 'sheet', 'pdf']);
  });

  it('has one template key per template family', () => {
    expect(TEMPLATE_FAMILIES).toEqual(['retrospective', 'kanban']);
  });
});

describe('isPlacementDefaultKey', () => {
  it.each([['mode:draw'], ['kind:event-storming'], ['template:kanban']])('accepts %s', (key) => {
    expect(isPlacementDefaultKey(key)).toBe(true);
  });

  it.each([
    ['board:kanban'],
    ['kind:diagram'],
    ['kind:whiteboard'],
    ['template:mindmap'],
    ['mode:'],
    ['draw'],
    [''],
    [3],
    [null],
  ])('refuses %j', (value) => {
    expect(isPlacementDefaultKey(value)).toBe(false);
  });
});

describe('creationIntentOf', () => {
  it('reads a general tab as a diagram tab opening in Diagram mode', () => {
    expect(creationIntentOf({ kind: 'diagram' })).toEqual({ mode: 'diagram', tabKind: 'diagram' });
  });

  it('reads a tab with no kind as the general tab', () => {
    expect(creationIntentOf({})).toEqual({ mode: 'diagram', tabKind: 'diagram' });
  });

  it('reads a general tab opening in Draw mode', () => {
    expect(creationIntentOf({ kind: 'diagram', opensIn: 'draw' })).toEqual({
      mode: 'draw',
      tabKind: 'diagram',
    });
  });

  it('reads a legacy whiteboard tab as a general tab opening in Draw mode', () => {
    expect(creationIntentOf({ kind: 'whiteboard' })).toEqual({ mode: 'draw', tabKind: 'diagram' });
  });

  it('reads an event-storming tab as its kind, opening in Diagram mode', () => {
    expect(creationIntentOf({ kind: 'event-storming' })).toEqual({
      mode: 'diagram',
      tabKind: 'event-storming',
    });
  });

  it('reads a text document tab as its kind, however it was made', () => {
    expect(creationIntentOf({ kind: 'text-document' })).toEqual({
      mode: 'diagram',
      tabKind: 'text-document',
    });
    expect(readCreationIntent({ mode: 'diagram', tabKind: 'text-document' })).toEqual({
      ok: true,
      intent: { mode: 'diagram', tabKind: 'text-document' },
    });
  });

  it('reads a spreadsheet by its first tab, a sheet tab, however it was made', () => {
    expect(creationIntentOf({ kind: 'sheet' })).toEqual({ mode: 'plan', tabKind: 'sheet' });
    expect(readCreationIntent({ mode: 'plan', tabKind: 'sheet' })).toEqual({
      ok: true,
      intent: { mode: 'plan', tabKind: 'sheet' },
    });
  });

  // docs/specs/035-pdf-documents/starting-and-finding.md "Finding it": Kind `pdf`, the first tab's kind.
  it('reads a PDF document by its first tab, a PDF tab, however it arrived', () => {
    expect(creationIntentOf({ kind: 'pdf' })).toEqual({ mode: 'diagram', tabKind: 'pdf' });
    expect(readCreationIntent({ mode: 'diagram', tabKind: 'pdf' })).toEqual({
      ok: true,
      intent: { mode: 'diagram', tabKind: 'pdf' },
    });
  });

  it('reads a legacy event-storming board by its layer, as the document model does', () => {
    const layers = [{ id: ES_BOARD_LAYER_ID, name: 'Event Storming' }];
    expect(creationIntentOf({ layers }).tabKind).toBe('event-storming');
  });

  it('carries the template family it was made from', () => {
    expect(creationIntentOf({ kind: 'diagram' }, 'retrospective')).toEqual({
      mode: 'diagram',
      tabKind: 'diagram',
      templateFamily: 'retrospective',
    });
  });

  it('reads a document with no tab as a diagram', () => {
    expect(creationIntentOf(undefined)).toEqual({ mode: 'diagram', tabKind: 'diagram' });
  });
});

describe('readCreationIntent', () => {
  it.each([[undefined], [null]])('reads %j as no intent', (value) => {
    expect(readCreationIntent(value)).toEqual({ ok: true, intent: null });
  });

  it('reads a mode alone as the general tab', () => {
    expect(readCreationIntent({ mode: 'draw' })).toEqual({
      ok: true,
      intent: { mode: 'draw', tabKind: 'diagram' },
    });
  });

  it('reads null tab kind and template family as absent', () => {
    expect(readCreationIntent({ mode: 'draw', tabKind: null, templateFamily: null })).toEqual({
      ok: true,
      intent: { mode: 'draw', tabKind: 'diagram' },
    });
  });

  it('reads Pages mode, by any of its names, as Structured: the mode is gone', () => {
    for (const mode of ['pages', 'illustrate', 'infographic'])
      expect(readCreationIntent({ mode })).toEqual({
        ok: true,
        intent: { mode: 'diagram', tabKind: 'diagram' },
      });
  });

  it("reads a mode by Workshop mode's old name as Workshop", () => {
    expect(readCreationIntent({ mode: 'facilitate' })).toEqual({
      ok: true,
      intent: { mode: 'workshop', tabKind: 'diagram' },
    });
  });

  it('reads every field', () => {
    expect(
      readCreationIntent({ mode: 'diagram', tabKind: 'event-storming', templateFamily: 'kanban' }),
    ).toEqual({
      ok: true,
      intent: { mode: 'diagram', tabKind: 'event-storming', templateFamily: 'kanban' },
    });
  });

  it('ignores fields beyond its three', () => {
    expect(readCreationIntent({ mode: 'diagram', boardType: 'kanban', extra: 1 })).toEqual({
      ok: true,
      intent: { mode: 'diagram', tabKind: 'diagram' },
    });
  });

  it.each([
    ['a string', 'mode:draw'],
    ['an array', ['diagram']],
    ['a missing mode', { templateFamily: 'kanban' }],
    ['an unknown mode', { mode: 'pixel' }],
    ['the legacy whiteboard kind', { mode: 'draw', tabKind: 'whiteboard' }],
    ['an unknown template family', { mode: 'diagram', templateFamily: 'mindmap' }],
    ['a template family that is not a string', { mode: 'diagram', templateFamily: 3 }],
  ])('refuses %s', (_label, value) => {
    expect(readCreationIntent(value)).toEqual({ ok: false });
  });
});

describe('parsePlacementDefaultKey', () => {
  it("reads Pages mode's keys, by any of its names, as no key: the mode is gone", () => {
    expect(parsePlacementDefaultKey('mode:pages')).toBeNull();
    expect(parsePlacementDefaultKey('mode:illustrate')).toBeNull();
    expect(parsePlacementDefaultKey('mode:infographic')).toBeNull();
    expect(parsePlacementDefaultKey('mode:pixel')).toBeNull();
  });

  it("reads a key stored under Workshop mode's old name as today's", () => {
    expect(parsePlacementDefaultKey('mode:facilitate')).toBe('mode:workshop');
    expect(parsePlacementDefaultKey('mode:workshop')).toBe('mode:workshop');
    expect(legacyPlacementDefaultKeys('mode:workshop')).toEqual(['mode:facilitate']);
  });

  it('names no old names for a key never renamed', () => {
    expect(legacyPlacementDefaultKeys('mode:diagram')).toEqual([]);
  });
});

describe('candidateKeysFor', () => {
  it('names the kind, then the template, then the mode', () => {
    expect(
      candidateKeysFor({ mode: 'diagram', tabKind: 'event-storming', templateFamily: 'kanban' }),
    ).toEqual(['kind:event-storming', 'template:kanban', 'mode:diagram']);
  });

  it('names no kind key for the general tab', () => {
    expect(candidateKeysFor({ mode: 'draw', tabKind: 'diagram' })).toEqual(['mode:draw']);
  });
});

describe('defaultKeysFor', () => {
  it('tries the mode key of a diagram', () => {
    expect(defaultKeysFor({ mode: 'diagram', tabKind: 'diagram' })).toEqual(['mode:diagram']);
  });

  it('tries the template key, then the mode key, of a retrospective', () => {
    expect(
      defaultKeysFor({ mode: 'diagram', tabKind: 'diagram', templateFamily: 'retrospective' }),
    ).toEqual(['template:retrospective', 'mode:diagram']);
  });

  it('tries the kind key, then the mode key, of an event-storming board', () => {
    expect(defaultKeysFor({ mode: 'diagram', tabKind: 'event-storming' })).toEqual([
      'kind:event-storming',
      'mode:diagram',
    ]);
  });
});

describe('placementDefaultTelemetryType', () => {
  it('names one closed value per key', () => {
    expect(PLACEMENT_DEFAULT_KEYS.map(placementDefaultTelemetryType)).toEqual([
      'DefaultModeDraw',
      'DefaultModeDiagram',
      'DefaultModeWorkshop',
      'DefaultModePlan',
      'DefaultKindEventStorming',
      'DefaultKindTextDocument',
      'DefaultKindSheet',
      'DefaultKindPdf',
      'DefaultTemplateRetrospective',
      'DefaultTemplateKanban',
    ]);
  });
});
