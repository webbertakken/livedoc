// docs/specs/034-text-documents/standard-mapping.md "Kept content": a part left out goes with whatever names it.
import { describe, expect, it } from 'vitest';
import { SourceParts } from './source-parts';
import type { KeptEntry, OdfSource, OoxmlSource } from './text-document';

const part = (name: string): KeptEntry => ({
  name,
  mediaType: 'application/xml',
  data: new Uint8Array([1]),
});
const link = (id: string, target: string) => ({ id, type: 'x', target, external: false });
const without = (gone: string) => (kept: KeptEntry) => (kept.name === gone ? null : kept);

describe('SourceParts.map', () => {
  it('leaves a part of a Word file out with its relationships and what is said of it as the file’s own', () => {
    const source = {
      format: 'ooxml',
      parts: [part('word/people.xml'), part('word/peoples.xml')],
      relationships: new Map([
        ['word/document.xml', [link('r1', 'people.xml'), link('r2', 'peoples.xml')]],
        ['word/people.xml', [link('r1', 'peoples.xml')]],
      ]),
      own: {
        parts: ['word/people.xml', 'word/peoples.xml'],
        relationships: ['word/document.xml#r1', 'word/document.xml#r2', 'word/people.xml#r1'],
        entries: ['word/people.xml#Ada', 'word/peoples.xml#7'],
      },
    } as unknown as OoxmlSource;

    expect(SourceParts.map(source, without('word/people.xml'))).toEqual({
      format: 'ooxml',
      parts: [part('word/peoples.xml')],
      relationships: new Map([['word/document.xml', [link('r2', 'peoples.xml')]]]),
      own: {
        parts: ['word/peoples.xml'],
        relationships: ['word/document.xml#r2'],
        entries: ['word/peoples.xml#7'],
      },
    });
  });

  it('leaves an entry of an OpenDocument file out of what is the file’s own too', () => {
    const source = {
      format: 'odf',
      entries: [part('a.xml'), part('b.xml')],
      own: { parts: ['a.xml', 'b.xml'] },
    } as unknown as OdfSource;

    expect(SourceParts.map(source, without('a.xml'))).toEqual({
      format: 'odf',
      entries: [part('b.xml')],
      own: { parts: ['b.xml'] },
    });
  });

  it('makes nothing the file’s own in a document opened before that was read', () => {
    const source = { format: 'odf', entries: [part('a.xml')] } as unknown as OdfSource;
    expect(SourceParts.map(source, without('a.xml'))).toEqual({ format: 'odf', entries: [] });
  });
});
