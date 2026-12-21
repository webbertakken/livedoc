// document-tools.md "A watermark in the file": a watermark shown only when printing or only on screen is drawn in
// marked content `/OC` around its artifact, the artifact's own nesting and strings read as content, never as words.
import { describe, expect, it } from 'vitest';
import { closingOf, layered } from './watermark-layers-file';

const ARTIFACT = '/Artifact <</Type /Pagination/Subtype /Watermark/LiveDocSet (w1)>> BDC';

describe('closingOf', () => {
  it('finds the end of the marked content opened, past nesting and strings', () => {
    const body = ' q (EMC \\) BDC) Tj <454D43> Tj /Span BMC Q EMC EMC tail';
    const end = closingOf(body, 0);
    expect(body.slice(0, end).endsWith('EMC EMC')).toBe(true);
    expect(body.slice(end)).toBe(' tail');
    expect(closingOf(' q Q', 0)).toBe(-1);
  });
});

describe('layered', () => {
  it('wraps each artifact of a layered set in its group, and leaves others as they are', () => {
    const other = '/Artifact <</Type /Pagination/Subtype /Header/LiveDocSet (s1)>> BDC BT ET EMC';
    const text = `q ${ARTIFACT} BT <44> Tj ET EMC ${other} ${ARTIFACT} /F1 Do EMC Q`;
    expect(layered(text, new Map([['w1', 'LdWm0']]))).toBe(
      `q /OC /LdWm0 BDC ${ARTIFACT} BT <44> Tj ET EMC EMC ${other} /OC /LdWm0 BDC ${ARTIFACT} /F1 Do EMC EMC Q`,
    );
    expect(layered(text, new Map())).toBe(text);
  });
});
