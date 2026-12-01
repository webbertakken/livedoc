// A stored tab still holding pages or articles (docs/specs/034-text-documents/migration.md "Pages mode removed"): the
// editor reads them as nothing, so a host that never ran the migration would lose them for good once it upgrades past
// the last release that carries it. Its document is named once per room, with the way to migrate.

const PAGES_HELD = /"pages"\s*:\s*\[\s*[{"]|"articles"\s*:\s*\{\s*"/;
const named = new Set<string>();

/** Logs `[migrate-pages] unmigrated <documentId>` once for a stored tab body holding pages or articles. */
export function noteUnmigratedPages(documentId: string, data: string): void {
  if (named.has(documentId) || !PAGES_HELD.test(data)) return;
  named.add(documentId);
  console.warn(
    `[migrate-pages] unmigrated ${documentId} (a tab holds pages or articles the editor no longer reads): set ` +
      'PAGES_MIGRATION=run and let it run before upgrading past the last release that carries the migration ' +
      '(docs/operations/self-hosting.md)',
  );
}
