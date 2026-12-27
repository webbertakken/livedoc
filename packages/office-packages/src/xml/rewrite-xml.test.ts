import { describe, expect, it } from 'vitest';
import { rewriteXml, type XmlEditOf } from './rewrite-xml';

const edits: XmlEditOf = (element, parent) => {
  if (element.uri !== 'urn:a') return undefined;
  if (element.local === 'gone') return 'remove';
  if (element.local === 'who' && parent?.local === 'info') return { text: 'A & B' };
  return {
    attribute: ({ uri, local }) =>
      uri === 'urn:a' && local === 'by' ? 'x"y' : local === 'when' ? null : undefined,
  };
};

// docs/specs/020-import-export/office-packages.md "Common pieces": what an edit does not name stays as the file wrote it.
describe('rewriteXml', () => {
  it('hands back the same string when nothing is edited', () => {
    const xml =
      '<?xml version="1.0"?>\r\n<b:r  xmlns:b="urn:b" k = \'1\'>t😀&amp;<b:gone/></b:r>\n';
    expect(rewriteXml(xml, edits)).toBe(xml);
  });

  it('takes an element out with all it holds, the rest untouched to the character', () => {
    expect(
      rewriteXml(
        '<r xmlns:a="urn:a">😀\r\n<a:gone k="1>"><a:gone/><x/></a:gone> &amp; <a:gone/><y  /></r>',
        edits,
      ),
    ).toBe('<r xmlns:a="urn:a">😀\r\n &amp; <y  /></r>');
  });

  it('replaces what an element holds by text, an empty one left empty', () => {
    expect(
      rewriteXml(
        '<a:info xmlns:a="urn:a"><a:who k="1">Ada <i>L</i></a:who><a:who/></a:info>',
        edits,
      ),
    ).toBe('<a:info xmlns:a="urn:a"><a:who k="1">A &amp; B</a:who><a:who/></a:info>');
    expect(rewriteXml('<a:who xmlns:a="urn:a">Ada</a:who>', edits)).toBe(
      '<a:who xmlns:a="urn:a">Ada</a:who>',
    );
  });

  it('changes and takes out attributes by their namespace, whatever their prefix or quotes', () => {
    expect(
      rewriteXml(
        '<z:p xmlns:z="urn:a" xmlns:b="urn:b" z:by = \'A>da\' b:by="kept"\n when="1" k="2"/>',
        edits,
      ),
    ).toBe('<z:p xmlns:z="urn:a" xmlns:b="urn:b" z:by="x&quot;y" b:by="kept" k="2"/>');
  });

  it('reads kept XML by the bindings declared above it, its default namespace too', () => {
    expect(rewriteXml('<a:p a:by="Ada"/>', edits, { a: 'urn:a' })).toBe('<a:p a:by="x&quot;y"/>');
    expect(rewriteXml('<gone/><kept/>', edits, { '': 'urn:a' })).toBe('<kept/>');
  });

  it('reads no XML that is not well formed, names an unbound prefix or brings a DOCTYPE', () => {
    expect(rewriteXml('<a:p xmlns:a="urn:a">', edits)).toBeNull();
    expect(rewriteXml('<a:p a:by="Ada"/>', edits, {})).toBeNull();
    expect(rewriteXml('<!DOCTYPE r [<!ENTITY e "x">]><r/>', edits)).toBeNull();
  });
});
