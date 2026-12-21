import { describe, expect, it } from 'vitest';
import { LinkLook } from './link-look';
import { PDF_LINK_LINE_WIDTHS_PT } from './limits';

// objects.md "Links": Look, Link properties, Its look as read; live-editing-and-storage.md "The layout": An added link.
describe('LinkLook', () => {
  it('reads the look an entry holds, and none where it holds no line', () => {
    expect(LinkLook.parse({ line: '#1a2b3c', lineWidth: 'medium', lineStyle: 'dashed' })).toEqual({
      line: '#1a2b3c',
      lineWidth: 'medium',
      lineStyle: 'dashed',
    });
    expect(LinkLook.parse({})).toBeNull();
  });

  it('reads as no look a line malformed, or a width or a style it does not offer', () => {
    const good = { line: '#1a2b3c', lineWidth: 'thin', lineStyle: 'solid' };
    expect(LinkLook.parse({ ...good, line: 'red' })).toBeNull();
    expect(LinkLook.parse({ ...good, line: '#1A2B3C' })).toBeNull();
    expect(LinkLook.parse({ ...good, lineWidth: 'huge' })).toBeNull();
    expect(LinkLook.parse({ ...good, lineStyle: 'dotted' })).toBeNull();
    expect(LinkLook.parse({ line: '#1a2b3c' })).toBeNull();
  });

  it('starts a visible link black, thin and solid', () => {
    expect(LinkLook.VISIBLE).toEqual({ line: '#000000', lineWidth: 'thin', lineStyle: 'solid' });
  });

  it('names each width by its points, Acrobat’s thin, medium and thick', () => {
    expect(PDF_LINK_LINE_WIDTHS_PT).toEqual({ thin: 1, medium: 2, thick: 3 });
    expect(LinkLook.widthPt('thick')).toBe(3);
  });

  it('reads a link of the file: invisible at no width, else its nearest width, its style and its colour', () => {
    expect(LinkLook.ofBorder({ width: 0, style: 'solid', colour: '#ff0000' })).toBeNull();
    expect(LinkLook.ofBorder({ width: 1, style: 'solid', colour: '#ff0000' })).toEqual({
      line: '#ff0000',
      lineWidth: 'thin',
      lineStyle: 'solid',
    });
    expect(LinkLook.ofBorder({ width: 2.4, style: 'dashed', colour: null })?.lineWidth).toBe(
      'medium',
    );
    expect(LinkLook.ofBorder({ width: 2.4, style: 'dashed', colour: null })?.line).toBe('#000000');
    expect(LinkLook.ofBorder({ width: 9, style: 'underline', colour: null })).toEqual({
      line: '#000000',
      lineWidth: 'thick',
      lineStyle: 'underline',
    });
    expect(LinkLook.ofBorder({ width: Number.NaN, style: 'solid', colour: null })).toBeNull();
  });
});
