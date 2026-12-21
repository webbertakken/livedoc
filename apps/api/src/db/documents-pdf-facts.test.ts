// docs/specs/035-pdf-documents/starting-and-finding.md "Finding it": the lists carry a PDF document's facts as its room
// last summarised them, and none for any other document or a summary that does not hold them.
import { describe, expect, it } from 'vitest';
import { sqliteD1 } from '../test-sqlite-d1';
import { listDocumentsByOwner } from './documents';

describe("a document list's PDF facts", () => {
  it('reads them from the content summary, and nothing that is not them', async () => {
    const { env, sql } = sqliteD1({}, { keepD1Content: true });
    const add = (id: string, summary: object | string | null) =>
      sql
        .prepare(
          'INSERT INTO documents (id, owner_id, name, saved_at, created_at, content_summary) VALUES (?, ?, ?, 1, 1, ?)',
        )
        .run(
          id,
          'me',
          id,
          summary === null ? null : typeof summary === 'string' ? summary : JSON.stringify(summary),
        );
    add('signed', { v: 1, tabs: 1, pdf: { pages: 4, signed: true } });
    add('locked', {
      v: 1,
      tabs: 1,
      pdf: { pages: 0, protected: true, unreadable: true, extra: 1 },
    });
    add('canvas', { v: 1, tabs: 1 });
    add('odd', { v: 1, tabs: 1, pdf: { pages: 'many' } });
    add('none', null);
    const list = Object.fromEntries(
      (await listDocumentsByOwner(env, 'me')).map((d) => [d.id, d.pdf]),
    );
    expect(list).toEqual({
      signed: { pages: 4, signed: true },
      locked: { pages: 0, protected: true, unreadable: true },
      canvas: undefined,
      odd: undefined,
      none: undefined,
    });
  });
});
