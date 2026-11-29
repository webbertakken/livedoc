import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { getDocument } from '../db';
import { documentRoom } from '../document-room/document-client';
import { roomNetwork, tabSeed, type RoomNetwork } from '../test-room-network';
import type { Env } from '../types';
import { pagesTextDocumentIds, type PagesHost } from './pages-migration-make';
import { PAGES_RUN_QUIET_MS } from './pages-migration-run';
import {
  PAGES_RUN_RETRY_MS,
  runPagesDocument,
  sweepPagesMigrationRestore,
  sweepPagesMigrationRun,
} from './pages-migration-run-sweep';

// docs/specs/034-text-documents/migration.md "The run", "The way back": end to end over the rooms: each article made a
// text document as the owner, read back from its own room, the source landed; a retry never makes a second; the way
// back puts the source back and sends the text documents to the Trash.

const T0 = 1_700_000_000_000;
// The owner roomNetwork gives the document it makes.
const OWNER = 'o';
const ARTICLE = {
  blocks: [
    { id: 't', type: 'paragraph', style: 'title', runs: [{ text: 'Launch plan' }] },
    { id: 'p', type: 'paragraph', runs: [{ text: 'We ship in March.', b: true }] },
    { id: 'pb', type: 'pageBreak' },
    { id: 'c', type: 'code', text: 'npm run ship' },
  ],
};

let net: RoomNetwork;
let logs: string[];
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(T0);
  net = roomNetwork(['src'], { lazy: true });
  logs = [];
  for (const level of ['info', 'warn', 'error', 'log'] as const)
    vi.spyOn(console, level).mockImplementation(
      (...args: unknown[]) => void logs.push(String(args[0])),
    );
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

const env = (mode?: string) => Object.assign(net.env, { PAGES_MIGRATION: mode }) as Env;

// The source document, made in its room: a Pages tab of an article and an infographic page, and a canvas tab.
async function source(
  pagesTab: Record<string, unknown> = {
    opensIn: 'pages',
    pages: [
      { id: 'a1', orientation: 'portrait', kind: 'article', flow: 'f' },
      { id: 'i1', orientation: 'landscape', kind: 'infographic' },
    ],
    articles: { f: ARTICLE },
  },
): Promise<PagesHost> {
  const made = await net
    .room('src')
    .room.create('src', tabSeed([{ id: 'p', name: 'Brief', extra: pagesTab }, { id: 'c' }]));
  expect(made).toMatchObject({ ok: true });
  // Past the quiet window: the create was the room's last write.
  vi.setSystemTime(T0 + PAGES_RUN_QUIET_MS + 1);
  return { id: 'src', name: 'src', ownerId: OWNER, teamId: null, folderId: null };
}

// The source tab as its room stores it.
const sourceTab = () =>
  JSON.parse(
    String(
      (
        net.room('src').sql.prepare("SELECT data FROM tabs WHERE id = 'p'").get() as {
          data: string;
        }
      ).data,
    ),
  ) as Record<string, unknown>;

describe('runPagesDocument', () => {
  it('makes each article a text document as the owner, reads it back, and lands the source', async () => {
    const host = await source();
    const run = await runPagesDocument(env(), host);
    const { documentId, tabId } = await pagesTextDocumentIds(host, 'f');
    expect(run).toMatchObject({
      outcome: 'migrated',
      counts: { tabs: 1, articles: 1, articlePages: 1, infographicPages: 1 },
      textDocuments: [documentId],
    });
    const made = await getDocument(net.env, documentId);
    expect(made).toMatchObject({ ownerId: OWNER, name: 'Launch plan' });
    expect(await documentRoom(net.env, documentId).textDocumentWriting(tabId)).toEqual({
      paragraphs: ['Launch plan', 'We ship in March.', 'npm run ship'],
      pageBreaks: 1,
    });
    const tab = sourceTab();
    expect(tab).not.toHaveProperty('pages');
    expect(tab.pagesRetired).toEqual({
      articles: [{ title: 'Launch plan', documentId }],
      otherPages: 1,
    });
    expect(logs).toContain(
      `[migrate-pages] article-migrated src article=f text=${documentId} blocks=3`,
    );
  });

  it('answers none once migrated, and a retry finds the text document made before', async () => {
    const host = await source();
    await runPagesDocument(env(), host);
    expect(await runPagesDocument(env(), host)).toMatchObject({ outcome: 'none' });
  });
});

describe('the sweeps', () => {
  const rows = () =>
    net.d1.sql.prepare('SELECT * FROM pages_migration_runs ORDER BY document_id').all() as Record<
      string,
      unknown
    >[];

  it.each([[undefined], ['dry'], ['restore']])(
    'runs nothing while the switch is %s',
    async (mode) => {
      await source();
      expect(await sweepPagesMigrationRun(env(mode), Date.now())).toEqual({
        found: 0,
        migrated: 0,
        failed: 0,
      });
      expect(rows()).toEqual([]);
    },
  );

  it('runs every document, records each outcome, and puts the migrated one back on restore', async () => {
    const host = await source();
    expect(await sweepPagesMigrationRun(env('run'), Date.now())).toEqual({
      found: 1,
      migrated: 1,
      failed: 0,
    });
    const { documentId } = await pagesTextDocumentIds(host, 'f');
    expect(rows()).toEqual([
      expect.objectContaining({
        document_id: 'src',
        outcome: 'migrated',
        articles: 1,
        article_pages: 1,
        infographic_pages: 1,
        text_documents: JSON.stringify([documentId]),
        error: null,
      }),
    ]);
    expect(
      logs.some((l) =>
        l.startsWith('[migrate-pages] migrated src articles=1 pages=1 infographics=1 room='),
      ),
    ).toBe(true);
    // Run once: the next sweep asks only the text document it made, which holds no pages.
    expect(await sweepPagesMigrationRun(env('run'), Date.now())).toEqual({
      found: 1,
      migrated: 0,
      failed: 0,
    });
    expect(rows().map((r) => [r.document_id, r.outcome])).toEqual(
      [
        ['src', 'migrated'],
        [documentId, 'none'],
      ].sort((x, y) => String(x[0]).localeCompare(String(y[0]))),
    );

    expect(await sweepPagesMigrationRestore(env('restore'), Date.now())).toEqual({
      found: 1,
      restored: 1,
      failed: 0,
    });
    const tab = sourceTab();
    expect(tab.pages).toHaveLength(2);
    expect(tab).not.toHaveProperty('pagesRetired');
    expect(await getDocument(net.env, documentId)).toBeNull();
    expect(rows().find((r) => r.document_id === 'src')).toMatchObject({ outcome: 'restored' });
    expect((await sweepPagesMigrationRestore(env('restore'), Date.now())).found).toBe(0);
  });

  it('records a refusal by name and tries it again after the hour', async () => {
    await source({ pages: [{ id: 's', orientation: 'landscape', kind: 'slide' }] });
    expect(await sweepPagesMigrationRun(env('run'), Date.now())).toEqual({
      found: 1,
      migrated: 0,
      failed: 1,
    });
    expect(rows()[0]).toMatchObject({ outcome: 'failed', error: 'check=kind' });
    expect((await sweepPagesMigrationRun(env('run'), Date.now())).found).toBe(0);
    expect(
      (await sweepPagesMigrationRun(env('run'), Date.now() + PAGES_RUN_RETRY_MS + 1)).found,
    ).toBe(1);
  });
});
