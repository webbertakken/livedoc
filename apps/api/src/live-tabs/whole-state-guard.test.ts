// docs/specs/006-document/kinds-outside-the-canvas.md "What a reader receives of the past": a live tab's state holds
// every deleted word, so whoever answers a reader with one reads it by their level (live-tab-past.ts). Only the files
// named here read it whole, and none of them hands it out.
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const SRC = join(import.meta.dirname, '..');
const WHOLE = /\b(?:readLiveTabState|readLiveTabStateAt|storedUpdates|keptPdfChanges)\(/;

const MAY_READ_WHOLE: Readonly<Record<string, string>> = {
  'document-room/content-recount.ts':
    'the empty clean-up’s count, and whether anything was written',
  'document-room/document-content.ts': 'a copy between rooms, stored by startingState',
  'document-room/document-outbox.ts': 'a PDF drawn for its thumbnail and its text',
  'document-room/document-room.ts': 'hands the store to the room’s own keepers',
  'document-room/room-content.ts': 'the writing’s digest',
  'live-tabs/live-tab-digest.ts': 'the digest',
  'live-tabs/live-tab-past.ts': 'the rule itself',
  'live-tabs/live-tab-store.ts': 'the store itself',
  'live-tabs/live-tab-writers.ts':
    'whose id a change is under, and whether the state holds it just so',
  'live-tabs/room-live-tabs.ts': 'the judge of an update or a replacement',
  'live-versions/room-live-tab-versions.ts': 'taking and restoring versions',
  'pdf-changesets/routes.ts': 'undoing an agent’s changeset',
  'pdf-documents/pdf-agent-views.ts': 'an agent’s view of what stands',
  'pdf-documents/pdf-document-store.ts': 'what stands, as the tab’s own row says it',
  'pdf-documents/pdf-replacement.ts': 'restoring an earlier term’s version',
  'pdf-documents/pdf-terms.ts': 'the earlier terms’ store itself',
  'pdf-documents/pdf-version-holds.ts': 'which files its versions name',
  'pdf-documents/pdf-version-restore.ts': 'restoring an earlier term’s version',
  'routes/live-tab-version-routes.ts': 'an earlier term’s version, by versionStateForLevel',
  'routes/text-document-views-route.ts': 'an agent’s view of what stands',
  'text-changesets/file-route.ts': 'a file sent into the document',
  'text-changesets/merge-route.ts': 'a file merged into the document',
  'text-changesets/routes.ts': 'an agent’s changeset, applied or undone',
  'text-documents/room-text-document-notices.ts': 'what a notification’s window changed',
  'text-documents/room-viewer-copies.ts': 'the Viewer’s copy',
  'text-documents/text-document-versions.ts': 'which images its versions show',
  'thumbnail.ts': 'a page’s picture',
};

describe('a live tab’s whole state', () => {
  it('is read by the files named here alone', () => {
    const files = readdirSync(SRC, { recursive: true, encoding: 'utf8' }).filter(
      (file) => file.endsWith('.ts') && !file.endsWith('.test.ts') && !file.endsWith('-kit.ts'),
    );

    const whole = files.filter((file) => WHOLE.test(readFileSync(join(SRC, file), 'utf8')));

    expect(whole.sort()).toEqual(Object.keys(MAY_READ_WHOLE).sort());
  });
});
