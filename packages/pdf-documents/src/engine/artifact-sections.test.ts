// docs/specs/035-pdf-documents/document-tools.md "Another program's headers and footers".
import { describe, expect, it } from 'vitest';
import { PDF_ARTIFACT_PROPERTIES_MAX_DEPTH, PDF_ARTIFACT_SECTIONS_MAX } from '../limits';
import {
  artifactKindOf,
  artifactSectionsOf,
  type ArtifactProperties,
  type ArtifactValue,
} from './artifact-sections';

const bytes = (text: string) => Uint8Array.from(text, (character) => character.charCodeAt(0));
const none: ArtifactProperties = () => null;
const sections = (text: string, named: ArtifactProperties = none) =>
  artifactSectionsOf(bytes(text), named);

describe('artifactSectionsOf', () => {
  it('reads an artifact marked with a type and subtype, in place, and whether it draws', () => {
    expect(
      sections(
        '/Artifact <</Subtype /Header /Type /Pagination>> BDC BT (Page 1) Tj ET EMC\n' +
          '/Artifact <</Type /Pagination /Subtype /Footer>> BDC EMC',
      ),
    ).toEqual([
      { type: 'Pagination', subtype: 'Header', paints: true },
      { type: 'Pagination', subtype: 'Footer', paints: false },
    ]);
  });

  it("leaves out LiveDoc's own, marked with its set", () => {
    expect(
      sections(
        '/Artifact <</Type /Pagination /Subtype /Header /LiveDocSet (abc)>> BDC BT (x) Tj ET EMC',
      ),
    ).toEqual([]);
  });

  it('leaves out other tags, untyped artifacts and types written as strings', () => {
    expect(
      sections(
        '/Span <</Type /Pagination /Subtype /Header>> BDC EMC /Artifact BMC EMC ' +
          '/Artifact <</Type /Pagination>> BDC EMC /Artifact <</Type (Pagination) /Subtype (Header)>> BDC EMC',
      ),
    ).toEqual([]);
  });

  it("looks up properties named from the page's /Properties", () => {
    const named = (name: string): ReadonlyMap<string, ArtifactValue> | null =>
      name === 'MC0'
        ? new Map<string, ArtifactValue>([
            ['Type', { kind: 'name', name: 'Pagination' }],
            ['Subtype', { kind: 'name', name: 'Watermark' }],
          ])
        : null;
    expect(sections('/Artifact /MC0 BDC q /Im0 Do Q EMC /Artifact /MC9 BDC EMC', named)).toEqual([
      { type: 'Pagination', subtype: 'Watermark', paints: true },
    ]);
  });

  it('reads #-escaped names and marks an outer section drawn by a nested one', () => {
    expect(
      sections(
        '/Artifact <</Type /Pag#69nation /Subtype /Header>> BDC /Span <</MCID 0>> BDC 0 0 m 1 1 l S EMC EMC',
      ),
    ).toEqual([{ type: 'Pagination', subtype: 'Header', paints: true }]);
  });

  it('steps over strings, hex strings, arrays, comments and inline pictures', () => {
    expect(
      sections(
        '% /Artifact <</Type /Pagination /Subtype /Header>> BDC\n' +
          '(a \\) BDC ( nested ) EMC) Tj <414243> Tj [(x) 10 (y)] TJ ' +
          'BI /W 1 /H 1 /BPC 8 /CS /G ID \x00EMC BDC\x01 EI ' +
          '/Artifact <</Type /Pagination /Subtype /Footer /Extra [1 [2] <</A /B>>]>> BDC EMC',
      ),
    ).toEqual([{ type: 'Pagination', subtype: 'Footer', paints: false }]);
  });

  it('marks a section drawn by an inline picture', () => {
    expect(
      sections('/Artifact <</Type /Pagination /Subtype /Header>> BDC BI /W 1 /H 1 ID \x00 EI EMC'),
    ).toEqual([{ type: 'Pagination', subtype: 'Header', paints: true }]);
  });

  it('reads properties nested past the limit as none', () => {
    const deep = `${'['.repeat(PDF_ARTIFACT_PROPERTIES_MAX_DEPTH + 1)}${']'.repeat(PDF_ARTIFACT_PROPERTIES_MAX_DEPTH + 1)}`;
    expect(sections(`/Artifact <</Type /Pagination /Subtype /Header /X ${deep}>> BDC EMC`)).toEqual(
      [],
    );
  });

  it('reads at most PDF_ARTIFACT_SECTIONS_MAX sections', () => {
    const one = '/Artifact <</Type /Pagination /Subtype /Header>> BDC EMC ';
    expect(sections(one.repeat(PDF_ARTIFACT_SECTIONS_MAX + 2))).toHaveLength(
      PDF_ARTIFACT_SECTIONS_MAX,
    );
  });

  it('reads an unclosed or broken stream without throwing', () => {
    expect(sections('/Artifact <</Type /Pagination /Subtype /Header')).toEqual([]);
    expect(sections('/Artifact <</Type /Pagination /Subtype /Header>> BDC (open')).toEqual([
      { type: 'Pagination', subtype: 'Header', paints: false },
    ]);
    expect(sections('EMC EMC ] >> } ) <ab')).toEqual([]);
  });
});

describe('artifactKindOf', () => {
  it('tells headers and footers, watermarks and the rest apart', () => {
    expect(artifactKindOf({ type: 'Pagination', subtype: 'Header' })).toBe('header');
    expect(artifactKindOf({ type: 'Pagination', subtype: 'Footer' })).toBe('header');
    expect(artifactKindOf({ type: 'Pagination', subtype: 'Watermark' })).toBe('watermark');
    expect(artifactKindOf({ type: 'Pagination', subtype: 'PageNum' })).toBe('other');
    expect(artifactKindOf({ type: 'Layout', subtype: 'Header' })).toBe('other');
  });
});
