// building-fields.md "The field tools": a press places a field of its type's size, its top left at the press, kept
// on the page; the toolbar's Field holds the nine tools, Text field until another is taken.
import { beforeEach, describe, expect, it } from 'vitest';
import { BUILT_FIELD_SIZES_PT, BUILT_FIELD_TYPES } from '@livedoc/pdf-documents';
import { FIELD_CONTROL, FIELD_TOOL_LABELS, pressedBox, resetFieldPick } from './pdf-field-tools';
import { INSERT_FIELD } from './pdf-menus';

const PAGE = { left: 0, top: 0, right: 612, bottom: 792 };

beforeEach(() => resetFieldPick());

describe('a field placed by a press', () => {
  it('is its type’s size, its top left at the press', () => {
    expect(pressedBox('text', { x: 100, y: 50 }, PAGE)).toEqual({
      left: 100,
      top: 50,
      right: 100 + BUILT_FIELD_SIZES_PT.text.width,
      bottom: 50 + BUILT_FIELD_SIZES_PT.text.height,
    });
  });

  it('is moved back onto the page where it would cross an edge', () => {
    expect(pressedBox('picture', { x: 600, y: -5 }, PAGE)).toEqual({
      left: 612 - 96,
      top: 0,
      right: 612,
      bottom: 96,
    });
  });

  it('is cut to a page smaller than it', () => {
    expect(pressedBox('signature', { x: 10, y: 10 }, { ...PAGE, right: 100, bottom: 30 })).toEqual({
      left: 0,
      top: 0,
      right: 100,
      bottom: 30,
    });
  });
});

describe('the toolbar’s Field', () => {
  it('holds every type, each with its Insert > Field ▸ item and words, Text field first', () => {
    expect(FIELD_CONTROL.tools).toEqual(BUILT_FIELD_TYPES);
    expect(FIELD_CONTROL.items).toBe(INSERT_FIELD);
    expect(FIELD_CONTROL.pick.read()).toBe('text');
    for (const type of BUILT_FIELD_TYPES) expect(FIELD_TOOL_LABELS[type]).not.toBe('');
  });
});
