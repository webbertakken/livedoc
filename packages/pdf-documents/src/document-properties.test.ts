// document-tools.md "Description": the standard properties and the custom ones, the file's with the live changes over
// them, a custom property's name, what Apply sets, and the live changes' `document` root as every reader reads it.
import { describe, expect, it } from 'vitest';
import * as Y from 'yjs';
import { DocumentProperties, type PropertiesRead } from './document-properties';
import { PDF_CUSTOM_PROPERTIES_MAX, PDF_PROPERTY_MAX_CHARS } from './limits';
import { PdfChange, PdfChangeset } from './pdf-change';
import { PdfLiveChanges } from './live-changes';
import { PdfCertifiedChanges } from './certified-changes';

const READ: PropertiesRead = {
  standard: { title: 'Contract', author: 'Ada', subject: '', keywords: 'law' },
  custom: [
    { name: 'Client', value: 'Acme' },
    { name: 'Matter', value: '42' },
  ],
};

describe('a custom property’s name', () => {
  it('takes a letter, then letters or digits, at most 64', () => {
    expect(DocumentProperties.isCustomName('Client2')).toBe(true);
    expect(DocumentProperties.isCustomName(`A${'b'.repeat(63)}`)).toBe(true);
    expect(DocumentProperties.isCustomName(`A${'b'.repeat(64)}`)).toBe(false);
    expect(DocumentProperties.isCustomName('2nd')).toBe(false);
    expect(DocumentProperties.isCustomName('Has space')).toBe(false);
  });

  it('is never one the standard names', () => {
    expect(DocumentProperties.isCustomName('Producer')).toBe(false);
    expect(DocumentProperties.isCustomName('Title')).toBe(false);
  });

  it('says why one typed is refused', () => {
    expect(DocumentProperties.customNameRefusal('', [])).toBe('empty');
    expect(DocumentProperties.customNameRefusal('a b', [])).toBe('form');
    expect(DocumentProperties.customNameRefusal('Trapped', [])).toBe('standard');
    expect(DocumentProperties.customNameRefusal('Client', ['Client'])).toBe('taken');
    expect(DocumentProperties.customNameRefusal('Office', ['Client'])).toBeNull();
  });

  it('keys its entry, and reads one back only from a custom key', () => {
    expect(DocumentProperties.customKey('Client')).toBe('custom:Client');
    expect(DocumentProperties.customName('custom:Client')).toBe('Client');
    expect(DocumentProperties.customName('custom:Title')).toBeNull();
    expect(DocumentProperties.customName('properties')).toBeNull();
  });
});

describe('the properties shown', () => {
  it('are the file’s, the live changes over them, custom ones by name', () => {
    const shown = DocumentProperties.shown(READ, {
      standard: { title: 'Lease', subject: 'Rent' },
      custom: new Map([
        ['Matter', null],
        ['Office', 'Leeds'],
      ]),
    });
    expect(shown.standard).toEqual({
      title: 'Lease',
      author: 'Ada',
      subject: 'Rent',
      keywords: 'law',
    });
    expect(shown.custom).toEqual([
      { name: 'Client', value: 'Acme' },
      { name: 'Office', value: 'Leeds' },
    ]);
  });

  it('list at most PDF_CUSTOM_PROPERTIES_MAX custom ones', () => {
    const many = Array.from({ length: PDF_CUSTOM_PROPERTIES_MAX + 5 }, (_, at) => ({
      name: `P${String(at).padStart(4, '0')}`,
      value: '',
    }));
    const shown = DocumentProperties.shown({ ...READ, custom: many }, DocumentProperties.none());
    expect(shown.custom).toHaveLength(PDF_CUSTOM_PROPERTIES_MAX);
  });
});

describe('what Apply sets', () => {
  const before = DocumentProperties.shown(READ, DocumentProperties.none());

  it('is the standard ones changed and the custom ones added, changed and removed', () => {
    const delta = DocumentProperties.delta(READ, before, {
      standard: { ...before.standard, title: 'Lease', keywords: '' },
      custom: [
        { name: 'Client', value: 'Acme Ltd' },
        { name: 'Office', value: 'Leeds' },
      ],
    });
    expect(delta.standard).toEqual({ title: 'Lease', keywords: '' });
    expect([...delta.custom]).toEqual([
      ['Client', 'Acme Ltd'],
      ['Office', 'Leeds'],
      ['Matter', null],
    ]);
    expect(delta.drop).toEqual([]);
  });

  it('takes away the entry of one added here and removed again', () => {
    const added = DocumentProperties.shown(READ, {
      standard: {},
      custom: new Map([['Office', 'Leeds']]),
    });
    const delta = DocumentProperties.delta(READ, added, {
      ...added,
      custom: added.custom.filter(({ name }) => name !== 'Office'),
    });
    expect(delta.custom.size).toBe(0);
    expect(delta.drop).toEqual(['Office']);
  });

  it('is nothing where nothing changed', () => {
    const delta = DocumentProperties.delta(READ, before, before);
    expect(delta).toEqual({ standard: {}, custom: new Map(), drop: [] });
  });
});

describe('properties in the live changes', () => {
  it('are set as one step, read back, and taken back whole', () => {
    const doc = PdfLiveChanges.load();
    const before = DocumentProperties.shown(READ, DocumentProperties.none());
    const delta = DocumentProperties.delta(READ, before, {
      standard: { ...before.standard, title: 'Lease' },
      custom: [{ name: 'Client', value: 'Acme' }],
    });
    const result = PdfChangeset.apply(doc, PdfChange.setProperties(false, delta));
    expect(PdfLiveChanges.properties(doc)).toEqual({
      standard: { title: 'Lease' },
      custom: new Map([['Matter', null]]),
    });
    expect(PdfLiveChanges.isEmpty(doc)).toBe(false);
    if (!result.ok) throw new Error('refused');
    PdfChangeset.apply(doc, result.back);
    expect(DocumentProperties.isNone(PdfLiveChanges.properties(doc))).toBe(true);
  });

  it('merge two people’s properties, the later winning one set twice', () => {
    const one = PdfLiveChanges.load();
    PdfChangeset.apply(one, [{ root: 'document', id: 'properties', put: { title: 'A' } }]);
    const two = PdfLiveChanges.load([Y.encodeStateAsUpdate(one)]);
    PdfChangeset.apply(one, [
      { root: 'document', id: 'properties', set: { author: 'Ada' }, unset: [] },
    ]);
    PdfChangeset.apply(two, [
      { root: 'document', id: 'properties', set: { subject: 'Rent' }, unset: [] },
    ]);
    Y.applyUpdate(one, Y.encodeStateAsUpdate(two));
    expect(PdfLiveChanges.properties(one).standard).toEqual({
      title: 'A',
      author: 'Ada',
      subject: 'Rent',
    });
  });

  it('reads a value too long, of another type, or under no custom key as none', () => {
    const doc = PdfLiveChanges.load();
    PdfChangeset.apply(doc, [
      {
        root: 'document',
        id: 'properties',
        put: { title: 'x'.repeat(PDF_PROPERTY_MAX_CHARS + 1), author: 3, subject: 'Fine' },
      },
      { root: 'document', id: 'custom:2bad', put: { value: 'x' } },
      { root: 'document', id: 'custom:Title', put: { value: 'x' } },
      { root: 'document', id: 'custom:Odd', put: { value: 5 } },
      { root: 'document', id: 'custom:Gone', put: { value: null } },
    ]);
    expect(PdfLiveChanges.properties(doc)).toEqual({
      standard: { subject: 'Fine' },
      custom: new Map([['Gone', null]]),
    });
  });

  it('are refused on a certified file, as a change to its pages is', () => {
    const doc = PdfLiveChanges.load();
    PdfCertifiedChanges.hold(doc, 'fields');
    const refusal = PdfChange.apply(doc, {
      root: 'document',
      id: 'properties',
      put: { title: 'Lease' },
    });
    expect(refusal).toBe('pdf_certified');
  });
});
