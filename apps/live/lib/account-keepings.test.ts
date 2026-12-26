import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  FORGOTTEN_KEYS,
  FORGOTTEN_PER_PERSON_PREFIXES,
  FORGOTTEN_PREFIXES,
  FORGOTTEN_TAB_KEYS,
  keptForReturn,
} from './account-keepings';

// docs/specs/014-identity/what-a-browser-keeps.md: every name this app stores something under is decided about. A new
// one fails here until it is listed: in account-keepings.ts when it says anything of an account or its documents
// (words, names, codes that open something), or below when it may stay for whoever sits here next.

const DECIDED_ELSEWHERE = [
  // Forgotten by their own modules (forget-account.ts).
  'livedoc:user-preferences:v1',
  'livedoc:user-preferences:unsynced',
  'livedoc-recent-thumbs-v1',
  'livedoc-recent-thumbs-v2',
  'livedoc-blobs',
  // Kept for the account's return (live-tab-copies.ts).
  'livedoc-text-documents',
  'livedoc-pdf-documents',
  'livedoc-sheet-writes',
];

const STAYS = [
  // Whose browser this is, its guest, and the per-browser keys that answers and votes are matched against.
  'livedoc:v2:browser-account',
  'livedoc:v2:signed-in',
  'livedoc:v2:sign-in-offered',
  'livedoc:v2:self-id',
  'livedoc:v2:self-sig',
  'livedoc:v2:guest-cookie-kept-at',
  'livedoc:v2:name-confirmed',
  'livedoc:v2:last-active-day',
  'livedoc:v2:collab-key',
  'livedoc:v2:collab-secret',
  // Documents in This Browser, which belong to the browser whoever signs in.
  'livedoc-offline',
  'livedoc:v2:live-tab-parting:',
  'livedoc:v2:local-move-dismissed:',
  'livedoc:v2:kept-stamps',
  // How the app looks and which tools are in hand.
  'livedoc:explorer-details-sort',
  'livedoc:explorer-inbox-filter',
  'livedoc:explorer-panel-section:v1',
  'livedoc:explorer-view',
  'livedoc:panel-layout:v1',
  'livedoc:settings-view:v1',
  'livedoc:sheet-comments-view',
  'livedoc:sheet-formula-bar',
  'livedoc:sheet-formula-preview',
  'livedoc:sheet-function-help',
  'livedoc:sheet-function-help-size',
  'livedoc:sheet-status-stats',
  'livedoc:spreadsheet-summary',
  'livedoc:v2:avatar-config',
  'livedoc:v2:eraser-config',
  'livedoc:v2:es-ask-hand',
  'livedoc:v2:explorer-design',
  'livedoc:v2:explorer-wall',
  'livedoc:v2:format-config',
  'livedoc:v2:hide-cursors',
  'livedoc:v2:laser-config',
  'livedoc:v2:office-emoji-tone',
  'livedoc:v2:office-my-fonts',
  'livedoc:v2:office-panel-width',
  'livedoc:v2:office-panels',
  'livedoc:v2:office-recent-emoji',
  'livedoc:v2:office-recent-fonts',
  'livedoc:v2:pdf-compare-options',
  'livedoc:v2:pdf-drawing-tool',
  'livedoc:v2:pdf-field-tool',
  'livedoc:v2:pdf-fill-tool',
  'livedoc:v2:pdf-mark-lines',
  'livedoc:v2:pdf-mark-looks',
  'livedoc:v2:pdf-mark-parts',
  'livedoc:v2:pdf-shape-tool',
  'livedoc:v2:pdf-text-mark-tool',
  'livedoc:v2:pdf-typed-tool',
  'livedoc:v2:presentation-config',
  'livedoc:v2:shortcuts-enabled',
  'livedoc:v2:split-view-fraction',
  'livedoc:v2:spotlight-config',
  'livedoc:v2:spreadsheet-compact',
  'livedoc:v2:storm-export-language:',
  'livedoc:v2:style-memory:',
  'livedoc:v2:text-document-',
  'livedoc:v2:ui-mode',
  'livedoc:v2:whiteboard-pens',
  // Marks by a random id, which name nothing and open nothing.
  'livedoc:drawing-pending:v1',
  'livedoc:facilitator:',
  'livedoc:form-browser',
  'livedoc:form-responses-opened',
  'livedoc:list-places',
  'livedoc:pdf-edit-anyway:',
  'livedoc:room-sender',
  'livedoc:v2:drive-device',
  'livedoc:v2:drive-diagnostics',
  'livedoc:v2:drive-first-mirror',
  'livedoc:v2:editor-mode:',
  'livedoc:v2:empty-card-dismissed',
  'livedoc:v2:explorer-expanded',
  'livedoc:v2:last-new-document-blank',
  'livedoc:v2:pdf-no-fields-noticed',
  'livedoc:v2:pdf-reading',
  'livedoc:v2:pdf-sign',
  'livedoc:v2:pdf-stamp',
  'livedoc:v2:review-tab',
  'livedoc:v2:split-view-pair:',
  'livedoc:v2:surface-views',
  'livedoc:v2:text-documents-made',
  // Seen, dismissed or counted.
  'livedoc:load-auto-reloads',
  'livedoc:pages-retired-seen',
  'livedoc:power-user-offer:v1',
  'livedoc:stale-chunk-reloads',
  'livedoc:v1:start-shown',
  'livedoc:v2:drive-banner-dismissed',
  'livedoc:v2:plan-tour-content',
  'livedoc:v2:signin-prompt-dismissed',
  'livedoc:v2:storage-asked-at',
  'livedoc:debug',
  'livedoc:truth',
  // Handed from one page of a tab to its next, taken once or gone with the tab; a form's answers are its
  // respondent's, who has no account.
  'livedoc:access-ended:v1',
  'livedoc:form:',
  'livedoc:import-report:',
  'livedoc:v2:drive-connect-outcome',
  'livedoc:v2:drive-return',
  'livedoc:v2:drive-state',
  'livedoc:v2:start-query',
  'livedoc:v2:template-pick-handoff',
];

// Names that hold nothing: events, channels between tabs, policies, messages of the workbench frame, a file, and the
// bare beginnings that local-identity.ts and pending-tab-start.ts put the names above together from.
const NOT_STORED =
  /-relaunch$|-changed$|^livedoc:(open-settings|self-colour|panel-presence|drive-mirror|pdf-pages-held)$|^livedoc:(ended|hello|hello-ack|open|place|ready|renew|reveal|selection|tab|theme|ticket)$|^livedoc:(v2:)?$|^livedoc-tab\.json$|^livedoc-(pdf|text)-document$|^livedoc-(probe|webfonts|account|build|markup)$/;

const SOURCE = ['app', 'components', 'hooks', 'lib'];
const NAME = /['"`](livedoc[:-][\w:.-]*)/g;

function storedNames(): Map<string, string> {
  const names = new Map<string, string>();
  for (const dir of SOURCE)
    for (const file of readdirSync(join(__dirname, '..', dir), {
      recursive: true,
      encoding: 'utf8',
    })) {
      if (!/\.tsx?$/.test(file) || /\.test\.tsx?$/.test(file)) continue;
      const source = readFileSync(join(__dirname, '..', dir, file), 'utf8');
      for (const [, name] of source.matchAll(NAME)) names.set(name!, `${dir}/${file}`);
    }
  return names;
}

describe('what this browser keeps', () => {
  it('has a decision for every name the app stores something under', () => {
    const decided = [
      ...FORGOTTEN_KEYS,
      ...FORGOTTEN_PREFIXES,
      ...FORGOTTEN_PER_PERSON_PREFIXES,
      ...FORGOTTEN_TAB_KEYS,
      ...keptForReturn('').flatMap((key) => [key, key.replace(/:$/, '')]),
      ...DECIDED_ELSEWHERE,
      ...STAYS,
    ];
    const covers = (name: string) => (listed: string) =>
      name === listed || (/[:-]$/.test(listed) && name.startsWith(listed));
    const names = storedNames();

    const undecided = [...names].filter(
      ([name]) => !NOT_STORED.test(name) && !decided.some(covers(name)),
    );

    expect(names.size).toBeGreaterThan(80);
    expect(undecided).toEqual([]);
  });
});
