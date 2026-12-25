import { describe, expect, it } from 'vitest';
import { MarkupTooLargeError, markup, markupWithin } from './markup-tag';
import { xmlEscape } from './xml';

const malformed = (value: unknown) => value as number;

describe('markup', () => {
  it('writes numbers and plain text as they are', () => {
    expect(markup`<line x1="${1.5}" stroke="${'red'}"/>`).toBe('<line x1="1.5" stroke="red"/>');
  });

  it('keeps a value inside its attribute', () => {
    expect(markup`<line stroke-width="${malformed('2"/><b a="')}"/>`).toBe(
      '<line stroke-width="2&quot;/&gt;&lt;b a=&quot;"/>',
    );
    expect(markup`<line title='${"it's"}'/>`).toBe("<line title='it&#39;s'/>");
  });

  it('escapes every value of an attribute that holds several', () => {
    expect(markup`<path d="M${malformed('"')} ${malformed('<')}" fill="none"/>`).toBe(
      '<path d="M&quot; &lt;" fill="none"/>',
    );
  });

  it('leaves text that was escaped before as it is', () => {
    const name = 'R&D "x"';

    expect(markup`<g aria-label="${xmlEscape(name)}"/>`).toBe(markup`<g aria-label="${name}"/>`);
  });

  it('writes built markup between tags', () => {
    const line = markup`<line x1="${1}"/>`;

    expect(markup`<g fill="${'none'}">${line}${'<circle/>'}</g>`).toBe(
      '<g fill="none"><line x1="1"/><circle/></g>',
    );
  });

  it('writes a run of attributes inside a tag', () => {
    const stroke = markup` stroke="${'red'}"`;

    expect(markup`<line x1="${1}"${stroke}/>`).toBe('<line x1="1" stroke="red"/>');
  });

  it('writes nothing for a list or an object', () => {
    expect(markup`<g a="${malformed(['<b>'])}">${malformed([['<b>']])}</g>`).toBe('<g a=""></g>');
    expect(markup`<g a="${malformed({ toString: 'x' })}"/>`).toBe('<g a=""/>');
  });

  it('shows a number that is none, so a test can catch it', () => {
    expect(markup`<line x1="${Number.NaN}"/>`).toBe('<line x1="NaN"/>');
  });
});

describe('markupWithin', () => {
  const row = (label: string) => markup`<text x="${label}">${'word'}</text>`;

  it('gives back what is written while it stays inside', () => {
    expect(markupWithin(100, () => row('1') + row('2'))).toBe(row('1') + row('2'));
  });

  it('stops where the templates have written more, and counts afresh after', () => {
    expect(() => markupWithin(20, () => row('1') + row('2'))).toThrow(MarkupTooLargeError);
    expect(row('3').length).toBeGreaterThan(20);
    expect(markupWithin(40, () => row('4'))).toBe(row('4'));
  });

  it('counts attributes, and never what a template holds twice', () => {
    expect(() => markupWithin(50, () => row('x'.repeat(100)))).toThrow(MarkupTooLargeError);
    const held = 'y'.repeat(100);
    expect(markupWithin(50, () => markup`<g>${held}</g>`)).toContain(held);
  });

  it('lets an outer count hold inside it', () => {
    expect(() => markupWithin(20, () => markupWithin(1000, () => row('1') + row('2')))).toThrow(
      MarkupTooLargeError,
    );
  });
});
