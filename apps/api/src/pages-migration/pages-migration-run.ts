// A document's run of the Pages migration inside its room (docs/specs/034-text-documents/migration.md "The run"),
// asked twice. First, writing nothing: each article as the text document it becomes (its name, its ODF file and the
// writing it must read back as), and the room's count of writes from outside. Then, once the worker has made those
// text documents and read each back: one transaction keeps the way back (pages-migration-backup.ts), lands each tab
// without its pages and articles, a Link card where each article's first page was, and reads back what it wrote. A
// document without pages answers `none`: the run is idempotent. A refusal or a failed check changes nothing.
import type { Tab } from '@livedoc/document';
import {
  articleTextDocument,
  articleWritingDigest,
  writeTextDocumentFile,
  type ArticleWritingDigest,
} from '@livedoc/text-documents';
import { tabBodiesInOrder } from '../db';
import { tabWriteStatements } from '../db/tabs';
import type { DocumentDb } from '../document-room/document-db';
import type { RoomEdits } from '../document-room/room-edits';
import {
  checkedRun,
  SheetMigrationCheckError as MigrationCheckError,
} from '../sheets-migration/sheet-migration-check';
import type { Run } from '../sheets-migration/sheet-migration-reads';
import type { DocumentEnv, TabDTO } from '../types';
import { pagesBackupStatements } from './pages-migration-backup';
import { PAGES_DRY_TABS_MAX } from './pages-migration-count';
import {
  landedPagesTab,
  planPagesRun,
  type PagesRunCounts,
  type PagesRunMade,
} from './pages-migration-plan';

/**
 * How long a room has had no write from outside before a run plans (as the Sheets migration's D538): a person at work
 * writes within a minute or two. Safe from about 5 to 60 minutes.
 */
export const PAGES_RUN_QUIET_MS = 10 * 60_000;

/** One article as the worker makes it: the text document's name, its file, and the writing it must read back as. */
export type PagesSeedArticle = {
  readonly articleId: string;
  readonly name: string;
  readonly file: Uint8Array;
  readonly writing: ArticleWritingDigest;
};

/** The first ask's answer: every article to make, and the room's count of writes from outside then. */
export type PagesRunSeed = {
  readonly articles: readonly PagesSeedArticle[];
  readonly edits: number;
};

/** The second ask: the text documents made, and the seed's count of writes. */
export type PagesRunLanding = { readonly made: readonly PagesRunMade[]; readonly edits: number };

export type PagesMigrationRun =
  | { readonly outcome: 'none' }
  | { readonly outcome: 'seed'; readonly seed: PagesRunSeed }
  | { readonly outcome: 'migrated'; readonly counts: PagesRunCounts }
  | { readonly outcome: 'failed'; readonly reason: string };

/** A room's answer: its outcome and the room's own Durable Object id. */
export type PagesRoomRun = PagesMigrationRun & { readonly room: string };

export type PagesMigrationRunInput = {
  readonly env: DocumentEnv;
  readonly db: DocumentDb;
  readonly documentId: string;
  readonly documentName: string;
  readonly now: number;
  readonly newId: () => string;
  // The room's writes from outside (room-edits.ts), read when the run plans and again just before it writes.
  readonly edits: () => RoomEdits;
  readonly landing?: PagesRunLanding | undefined;
};

// A tab as stored: the read's own fields taken off.
function bodyOf(dto: TabDTO): Tab {
  const { documentId: _d, orderIndex: _o, updatedAt: _u, rev: _r, folder: _f, ...tab } = dto;
  void _d;
  void _o;
  void _u;
  void _r;
  void _f;
  return tab as Tab;
}

// What a landed tab holds once written: no pages, no articles, the notice's record.
function landedProblem(env: DocumentEnv, run: Run, documentId: string, tabIds: readonly string[]) {
  for (const tabId of tabIds) {
    const row = run(
      env.DOCUMENT_DB.prepare(
        `SELECT json_type(t.data, '$.pages') AS pages, json_type(t.data, '$.articles') AS articles,
                json_type(t.data, '$.pagesRetired') AS retired
           FROM document_tabs dt JOIN tabs t ON t.id = dt.tab_id
          WHERE dt.document_id = ? AND t.id = ?`,
      ).bind(documentId, tabId),
    ).results[0];
    if (!row || row.pages !== null || row.articles !== null || row.retired !== 'object')
      return 'tabs';
  }
  return null;
}

/** Run the Pages migration of the room's document (migration.md "The run"); a failure writes nothing, named. */
export async function pagesMigrationRun(input: PagesMigrationRunInput): Promise<PagesMigrationRun> {
  const { env, db, documentId, now } = input;
  const dtos = await tabBodiesInOrder(env, documentId, 0, PAGES_DRY_TABS_MAX);
  const plan = planPagesRun(dtos.map(bodyOf), input.documentName);
  if (plan.kind === 'none') return { outcome: 'none' };
  if (plan.kind === 'refused') return { outcome: 'failed', reason: `check=${plan.check}` };
  const { landing } = input;
  if (!landing) {
    // Only a quiet room is planned: one written to lately is tried again after the hour.
    const edits = input.edits();
    if (edits.at !== null && now - edits.at < PAGES_RUN_QUIET_MS)
      return { outcome: 'failed', reason: 'busy' };
    const articles = plan.articles.map((a): PagesSeedArticle => {
      const made = articleTextDocument(a.flow, { title: a.name, accent: a.accent });
      // planPagesRun refused every article the map refuses.
      if (!made.ok) throw new Error(`article ${a.articleId} refused after planning`);
      return {
        articleId: a.articleId,
        name: a.name,
        file: writeTextDocumentFile(made.document, 'odt').bytes,
        writing: articleWritingDigest(a.flow),
      };
    });
    return { outcome: 'seed', seed: { articles, edits: edits.count } };
  }
  const made = new Map(landing.made.map((m) => [m.articleId, m]));
  if (made.size !== plan.articles.length || plan.articles.some((a) => !made.has(a.articleId)))
    return { outcome: 'failed', reason: 'check=plan' };
  const byId = new Map(dtos.map((d) => [d.id, d]));
  const writes: D1PreparedStatement[] = [
    ...pagesBackupStatements(env, documentId, plan.tabIds, now),
    ...plan.tabIds.flatMap((tabId) => {
      const dto = byId.get(tabId)!;
      const landed = landedPagesTab(bodyOf(dto), plan.articles, made, input.newId);
      return tabWriteStatements(
        env,
        documentId,
        landed as Tab,
        dto.orderIndex,
        { advance: true },
        now,
      );
    }),
  ];
  const landed = checkedRun(() =>
    db.transaction((run) => {
      if (input.edits().count !== landing.edits) throw new MigrationCheckError('edited');
      for (const statement of writes) run(statement);
      const problem = landedProblem(env, run, documentId, plan.tabIds);
      if (problem) throw new MigrationCheckError(problem);
    }),
  );
  if (!landed.ok) return { outcome: 'failed', reason: landed.reason };
  return { outcome: 'migrated', counts: plan.counts };
}
