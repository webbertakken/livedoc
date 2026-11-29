import { describe, expect, it } from 'vitest';
import { readTextDocumentFile, writeTextDocumentFile } from './files';
import { TextDocument } from './model/text-document';
import { TextDocumentState } from './text-document-state';

// docs/specs/034-text-documents/tools.md "Language": one BCP 47 tag, or none, kept as the metadata's language.
describe('the document language', () => {
  it('reads none, then the tag set, kept in the metadata', () => {
    const document = TextDocument.blank({ format: 'odf', title: 'Plan' });
    const live = TextDocumentState.load([TextDocumentState.fromDocument(document)]);
    expect(TextDocumentState.language(live)).toBeNull();
    expect(TextDocumentState.setLanguage(live, 'nl-NL')).toBe(true);
    expect(TextDocumentState.language(live)).toBe('nl-NL');
    expect(TextDocumentState.document(live, 'odf').metadata).toEqual({
      title: 'Plan',
      language: 'nl-NL',
    });
  });

  it('removes it for none, and writes nothing when unchanged', () => {
    const doc = TextDocumentState.load();
    TextDocumentState.setLanguage(doc, 'fr');
    let writes = 0;
    doc.on('update', () => (writes += 1));
    expect(TextDocumentState.setLanguage(doc, 'fr')).toBe(false);
    expect(writes).toBe(0);
    expect(TextDocumentState.setLanguage(doc, null)).toBe(true);
    expect(TextDocumentState.language(doc)).toBeNull();
    expect('language' in TextDocumentState.document(doc, 'odf').metadata).toBe(false);
  });

  it('reads a blank tag as none', () => {
    const doc = TextDocumentState.load();
    TextDocumentState.setLanguage(doc, '  ');
    expect(TextDocumentState.language(doc)).toBeNull();
  });

  it.each(['odt', 'docx'] as const)(
    'leaves and arrives as the %s file’s language',
    async (type) => {
      const doc = TextDocumentState.load();
      TextDocumentState.setLanguage(doc, 'de-DE');
      const format = type === 'odt' ? 'odf' : 'ooxml';
      const written = writeTextDocumentFile(TextDocumentState.document(doc, format), type);
      const read = await readTextDocumentFile(written.bytes);
      if (!read.ok) throw new Error(read.rejection);
      const back = TextDocumentState.load([TextDocumentState.fromDocument(read.document)]);
      expect(TextDocumentState.language(back)).toBe('de-DE');
    },
  );
});
