// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';
import { rem, textPx, textScale } from './text-size';

// docs/specs/013-workspace/explorer-designs.md "Text size": rows grow with the reader's text.
describe('text size', () => {
  afterEach(() => document.documentElement.removeAttribute('style'));

  it('draws a height in the reader’s own text size', () => {
    expect(rem(52)).toBe('3.25rem');
  });

  it('counts in px at that size', () => {
    document.documentElement.style.fontSize = '32px';
    expect(textScale()).toBe(2);
    expect(textPx(52)).toBe(104);
  });

  it('takes the normal size when the browser names none', () => {
    document.documentElement.style.fontSize = '0px';
    expect(textScale()).toBe(1);
  });
});
