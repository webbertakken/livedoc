// What stops one person from filling the database everybody shares (docs/specs/016-platform/kept-bytes.md "Every table
// has an answer"). Each D1 table says here how it is bounded, and `kept-tables.test.ts` fails for a table that does
// not, so a new one is answered for before it is written.
//
// `counted` tables are counted by triggers (kept-triggers.ts), in the statement that writes the row, whichever route or
// room wrote it.

/** What a row is taken to cost beside its text: its ids, its numbers and its entries in the indexes. */
export const ROW_OVERHEAD_BYTES = 256;

/** Where bytes are kept: D1 itself, the object storage behind blobs and images, or the documents' rooms. */
export type KeptStore = 'database' | 'files' | 'rooms';

type Sized = {
  /** The columns whose length a person decides, counted by their bytes. */
  readonly text: readonly string[];
  /** Columns the server derives and must always be able to write: counted, and never a reason to refuse. */
  readonly derived?: readonly string[];
};

/** The bytes a row names outside D1: a file's in object storage, a document's in its room. */
export type FileBytes = {
  readonly store: Exclude<KeptStore, 'database'>;
  /** The column with their number. */
  readonly size: string;
  /** A SQL condition on `$` that holds until the bytes have come: the row claims room for them. */
  readonly claimed?: string;
  /** What is there may grow by itself, which is counted and never refused; what goes makes room in the day. */
  readonly grows?: true;
};

export type OwnedTable = Sized & {
  readonly by: 'owner';
  /** The column that holds whose the row is; a row where it is NULL is the server's own, and not counted. */
  readonly owner: string;
  /** A SQL condition on `$` for a row that is counted and never refused. */
  readonly told?: string;
  /** A SQL condition on `$` for the rows that are a person's, where others are a team's. */
  readonly persons?: string;
  readonly file?: FileBytes;
};

export type ChildTable = Sized & {
  readonly by: 'parent';
  readonly parent: 'documents' | 'tags';
  /** The column that names the parent's `id`. */
  readonly key: string;
  readonly told?: string;
  /** The row says its own size in this column, in place of its text. */
  readonly bytes?: string;
};

export type BoundedTable = {
  readonly by: 'bound';
  /** What bounds it, in words: the ceiling on rows, or who may write it and how long a row lasts. */
  readonly bound: string;
};

export type KeptTable = OwnedTable | ChildTable | BoundedTable;

const bound = (words: string): BoundedTable => ({ by: 'bound', bound: words });

export const KEPT_TABLES: Readonly<Record<string, KeptTable>> = {
  // ---------- A person's own rows ----------
  documents: {
    by: 'owner',
    owner: 'owner_id',
    text: ['name', 'source', 'share_password', 'notebook_origin', 'notebook_notes'],
    derived: ['content_summary'],
    file: { store: 'rooms', size: 'room_bytes', grows: true },
  },
  folders: { by: 'owner', owner: 'owner_id', text: ['name'] },
  custom_themes: { by: 'owner', owner: 'owner_id', text: ['name', 'definition'] },
  shape_libraries: { by: 'owner', owner: 'owner_id', text: ['name', 'items'] },
  custom_stamps: { by: 'owner', owner: 'owner_id', text: ['name', 'dynamic'] },
  header_footer_presets: { by: 'owner', owner: 'owner_id', text: ['name', 'settings'] },
  redaction_code_sets: { by: 'owner', owner: 'owner_id', text: ['name', 'codes'] },
  tags: { by: 'owner', owner: 'owner_id', text: ['name'] },
  favourites: { by: 'owner', owner: 'owner_id', text: [] },
  placement_defaults: { by: 'owner', owner: 'owner_id', text: ['default_key'] },
  user_preferences: { by: 'owner', owner: 'owner_id', text: ['prefs'] },
  participants: { by: 'owner', owner: 'id', text: ['name', 'color', 'picture_url'] },
  shared_with: { by: 'owner', owner: 'owner_id', text: [] },
  document_opens: { by: 'owner', owner: 'owner_id', text: [] },
  images: {
    by: 'owner',
    owner: 'owner_id',
    text: ['original_name'],
    file: { store: 'files', size: 'byte_size' },
  },
  // A row given with a copy or a change of owner is stored already and never refused: the change it comes with is.
  blobs: {
    by: 'owner',
    owner: 'owner_id',
    text: ['object'],
    told: '$.stored_at IS NOT NULL',
    file: { store: 'files', size: 'size', claimed: '$.stored_at IS NULL' },
  },
  blob_uploads: { by: 'owner', owner: 'owner_id', text: ['r2_upload'], derived: ['parts'] },
  form_reads: { by: 'owner', owner: 'owner_id', text: [] },
  sheet_notification_rules: { by: 'owner', owner: 'owner_id', text: ['changes', 'form'] },
  text_document_notice_settings: { by: 'owner', owner: 'owner_id', text: [] },
  timeline_events: {
    by: 'owner',
    owner: 'actor_id',
    text: ['title', 'description', 'snapshot'],
  },

  timeline_scope_state: {
    by: 'owner',
    owner: 'scope_id',
    text: [],
    persons: "$.scope_type = 'user'",
  },
  // Joining a team, one's own first of all; a row that waits for an answer is behind the ceilings on mails.
  team_members: { by: 'owner', owner: 'user_id', text: ['email'] },
  // A guest who wrote something in the last two days, counted for the network it names.
  guest_networks: { by: 'owner', owner: 'owner_id', text: ['network'] },

  // ---------- Rows of a document or a tag, on its owner's account ----------
  share_links: { by: 'parent', parent: 'documents', key: 'document_id', text: [] },
  form_links: {
    by: 'parent',
    parent: 'documents',
    key: 'document_id',
    text: [],
    derived: ['tab_name', 'heading'],
  },
  image_grants: { by: 'parent', parent: 'documents', key: 'document_id', text: [], told: '1' },
  // What the document's room told D1, a row for each unit of its outbox (kept-units.ts).
  kept_units: {
    by: 'parent',
    parent: 'documents',
    key: 'document_id',
    text: [],
    bytes: 'bytes',
    told: '1',
  },
  document_tags: { by: 'parent', parent: 'tags', key: 'tag_id', text: [] },

  // ---------- Told by a document's room, counted by their unit in `kept_units` ----------
  content_search: bound('counted in kept_units; past the ceiling a document is found by its name'),
  collab_actions: bound('counted in kept_units'),
  collab_threads: bound('counted in kept_units'),
  inbox_cards: bound('counted in kept_units'),
  document_images: bound(
    'counted in kept_units; never refused, for an image in use would be swept',
  ),
  document_blobs: bound('counted in kept_units; never refused, for a file in use would be swept'),

  // ---------- Bounded another way ----------
  timeline_event_scopes: bound(
    'a few rows for each timeline event, which is counted, and gone with it',
  ),
  redaction_code_owners: bound('one row for each person who has code sets, which are counted'),
  guest_voters: bound('GUEST_VOTERS_PER_NETWORK and GUEST_VOTERS_PER_DOCUMENT rows for a document'),
  form_reports: bound('FORM_REPORTS_PER_FORM rows for a form'),
  api_tokens: bound('accounts only, MAX_API_TOKENS_PER_OWNER live ones'),
  owner_aliases: bound('one row for each guest id an account took over'),
  teams: bound('one row for each team, whose first member is counted; a name of MAX_NAME_LEN'),
  drive_connections: bound('accounts only, one row each'),
  drive_items: bound('accounts only, one row for each document and folder, which are counted'),
  email_lifecycle: bound('one row for each account'),
  workbench_pairing_requests: bound('accounts only, by an API token; swept when they expire'),
  workbench_pairings: bound('accounts only, one for each API token and origin'),
  workbench_sessions: bound('accounts only, by a pairing; swept when they expire'),
  workbench_session_rooms: bound('accounts only, gone with the session'),
  workbench_tickets: bound('accounts only, by a pairing; swept when they expire'),
  ws_tickets: bound('a row of ids that lasts a minute, WRITE_RATE_LIMITER for a network'),
  text_document_notice_sends: bound('written by the server, swept after an hour'),
  notify_email_claims: bound('written by the server for a verified account, swept'),
  bug_reports: bound('BUG_REPORT_RATE_LIMITER and a window for a network; gone once filed'),
  bug_report_windows: bound('one row for a network and window, swept'),
  abuse_reports: bound('ABUSE_REPORT_RATE_LIMITER for a network; gone once filed'),
  pdf_reader_tries: bound(
    'PDF_READER_TRIES_MAX failed tries for each file, which is counted, beside those that run; swept',
  ),
  email_outbox: bound('previews only, swept after a day'),
  room_purges: bound('one row for a deleted document until its room is emptied'),
  event_counts: bound('EVENT_COUNTS_PER_DAY rows a day, swept after 60 days'),
  mail_allowance: bound('one row for each limit and window, swept when it ends'),
  ai_daily_usage: bound(
    'one row for each network and account a day, behind AI_DAILY_REQUESTS_TOTAL',
  ),
  identity_users: bound(
    'one row for each mailbox that proved itself; a name and picture of a fixed length',
  ),
  identity_accounts: bound('one row for each account and provider, written by the server'),
  identity_sessions: bound('one row for each sign-in; its user agent is cut to a fixed length'),
  identity_verifications: bound('one row for each code sent, behind the ceilings on mails; swept'),
  identity_jwks: bound('written by the server'),

  // ---------- The counting itself ----------
  kept_owners: bound('two rows for each person who holds anything'),
  kept_limits: bound('one row for each store, written by the server'),
  kept_transfers: bound('empty outside the batch that uses it'),
  database_sizes: bound('one row a day, swept after 90 days'),
};
