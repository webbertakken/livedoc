import type { DatabaseSync } from 'node:sqlite';
import { afterAll, describe, expect, it, vi } from 'vitest';
import type { BlobKey, OfficeComment } from '@livedoc/document';
import { Mark, PdfLiveChanges, PdfThreads } from '@livedoc/pdf-documents';
import { adderKeyFor } from '../adder-key';
import { appendLiveTabUpdate } from '../live-tabs/live-tab-store';
import { PDF_LIVE_TAB } from '../pdf-documents/pdf-live-tab';
import { drainOutbox } from './document-outbox';
import { harness } from './test-outbox-harness';

// docs/specs/013-workspace/inbox.md §2.7 (D708), docs/specs/035-pdf-documents/comments.md "Notifications": a PDF's
// threads and assigned comments reach the collaboration index from its live changes with anchor `mark`, labelled by
// their marks, their authors' keys turned back into identities.

const D = 'doc-1';
const BLOB = 'a'.repeat(64) as BlobKey;
const sam = { userId: 'u-sam', memberId: 'm-sam', name: 'Sam Lee', handle: 'sam-lee' };

const info = vi.spyOn(console, 'info').mockImplementation(() => {});
const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
afterAll(() => {
  info.mockRestore();
  warn.mockRestore();
});

function pdfTab(room: DatabaseSync): void {
  room
    .prepare('INSERT INTO tabs (id, name, data, updated_at, rev) VALUES (?, ?, ?, 1, 1)')
    .run('tp', 'Report', `{"elements":[],"kind":"pdf","blob":"${BLOB}","size":9}`);
  room
    .prepare(
      'INSERT INTO document_tabs (document_id, tab_id, order_index, added_at) VALUES (?, ?, 0, 1)',
    )
    .run(D, 'tp');
}

// A PDF whose highlight on "Quarterly results" holds one thread, its comment by `key`, with `extra`.
function changesWithThread(key: string, extra: Partial<OfficeComment> = {}): Uint8Array {
  const doc = PdfLiveChanges.load();
  PdfLiveChanges.setStored(doc, { blob: BLOB, pages: 3 });
  PdfLiveChanges.addMark(
    doc,
    Mark.highlight({
      id: 'hl',
      page: 'p:4',
      quads: [[72, 716, 300, 716, 72, 700, 300, 700]],
      text: 'Quarterly results',
      colour: '#fdf1a9',
      opacity: 1,
      author: 'Ada',
      createdAt: 1,
    })!,
  );
  PdfThreads.begin(
    doc,
    'hl',
    {
      id: 'c0',
      text: 'Check the totals',
      at: 10,
      author: { key, name: 'Ada', colour: '#123456' },
      ...extra,
    },
    null,
  );
  return PdfLiveChanges.encode(doc);
}

async function drained(update: Uint8Array) {
  const h = harness(D);
  pdfTab(h.room);
  await appendLiveTabUpdate(h.env, PDF_LIVE_TAB, 'tp', update);
  await drainOutbox(h.env, D);
  return h;
}

describe('a PDF tab’s push to the collaboration index', () => {
  it('writes a thread row anchored to a mark, its label the words it is on', async () => {
    const owner = await adderKeyFor(D, 'o');
    const { d1 } = await drained(changesWithThread(owner, { mentions: [sam] }));
    expect(
      d1
        .prepare(
          'SELECT tab_id, element_id, element_label, anchor, participant_ids, mentioned_ids FROM collab_threads WHERE document_id = ?',
        )
        .all(D),
    ).toEqual([
      {
        tab_id: 'tp',
        element_id: 'hl',
        element_label: 'Quarterly results',
        anchor: 'mark',
        participant_ids: '["o"]',
        mentioned_ids: '["u-sam","m-sam"]',
      },
    ]);
    expect(info).toHaveBeenCalledWith(
      expect.stringMatching(/^\[outbox\] pdf-threads document=doc-1 tab=tp threads=1 /),
    );
  });

  it('writes the assignment as an open action anchored to the mark, the assigner by identity', async () => {
    const owner = await adderKeyFor(D, 'o');
    const { d1 } = await drained(changesWithThread(owner, { mentions: [sam], assignee: sam }));
    expect(
      d1
        .prepare(
          'SELECT element_id, action_id, anchor, status, assignee_user_id, assigner_id FROM collab_actions WHERE document_id = ?',
        )
        .all(D),
    ).toEqual([
      {
        element_id: 'hl',
        action_id: 'c0',
        anchor: 'mark',
        status: 'open',
        assignee_user_id: 'u-sam',
        assigner_id: 'o',
      },
    ]);
  });

  it('logs the keys it could not match as the PDF’s', async () => {
    warn.mockClear();
    await drained(changesWithThread(await adderKeyFor(D, 'stranger')));
    expect(warn).toHaveBeenCalledWith(
      expect.stringMatching(/^\[outbox\] pdf-threads-unmatched document=doc-1 tab=tp count=1 /),
    );
  });
});
