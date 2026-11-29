import { describe, expect, it, vi } from 'vitest';
import type { OfficeActions } from '@/lib/office/office-catalogue';
import { withAliasActions } from './text-document-alias-actions';

// docs/specs/034-text-documents/editing-surface.md "Context menus", text-and-paragraphs.md "Borders and shading":
// Format > Borders & lines opens Borders and shading; Format options opens Image options on a picture, else Indentation
// options; each is bound only where what it opens is.
const action = (disabled = false) => ({ run: vi.fn(), disabled });

describe('withAliasActions', () => {
  it('opens Borders and shading from Borders & lines', () => {
    const borders = action();

    const out = withAliasActions({ 'borders-and-shading': borders });

    out['borders-and-lines']!.run();
    expect(borders.run).toHaveBeenCalledOnce();
  });

  it('opens Image options from Format options while a picture is selected', () => {
    const image = action();
    const indent = action();

    withAliasActions({ 'image-options': image, 'indentation-options': indent })[
      'format-options'
    ]!.run();

    expect(image.run).toHaveBeenCalledOnce();
    expect(indent.run).not.toHaveBeenCalled();
  });

  it('opens Indentation options from Format options on text', () => {
    const image = action(true);
    const indent = action();

    withAliasActions({ 'image-options': image, 'indentation-options': indent })[
      'format-options'
    ]!.run();

    expect(indent.run).toHaveBeenCalledOnce();
    expect(image.run).not.toHaveBeenCalled();
  });

  it('binds neither where nothing they open is bound, and keeps every other action', () => {
    const other = action();
    const actions: OfficeActions = { bold: other };

    expect(withAliasActions(actions)).toEqual(actions);
  });

  it('binds Format options to Image options alone where text has no indentation here', () => {
    const image = action();

    const out = withAliasActions({ 'image-options': image });

    out['format-options']!.run();
    expect(image.run).toHaveBeenCalledOnce();
  });

  it('does nothing from Format options on text where text has no indentation here', () => {
    const image = action(true);

    withAliasActions({ 'image-options': image })['format-options']!.run();

    expect(image.run).not.toHaveBeenCalled();
  });
});
