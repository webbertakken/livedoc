// livedoc.toml (docs/specs/027-repositories/repository-link.md "The link file"):
// read with smol-toml (RL1), then checked key by key. Unknown keys are refused by name at every level the spec
// names, so a typo never silently does nothing; `[hooks]` and `[[sources]]` are checked and left unread (RL2).

import { posix } from 'node:path';
import { MIRROR_LEVELS } from '@livedoc/agent-verbs';
import { parse, type TomlError } from 'smol-toml';
import { didYouMean } from '../dispatch/did-you-mean';
import { CliError } from '../output/cli-error';
import { EXIT, type ExitCode } from '../output/exit-codes';
import {
  LINK_ID_MAX,
  MIRROR_DEFAULT_DIR,
  MIRROR_DEFAULT_LEVEL,
  NATIVE_DEFAULT_FORM,
  NATIVE_FORMS,
  GIT_COMMIT_MODES,
} from './constants';
import { isBranchName } from './sync-record';

export type MirrorLevel = (typeof MIRROR_LEVELS)[number];
export type GitCommitMode = (typeof GIT_COMMIT_MODES)[number];
export type NativeForm = (typeof NATIVE_FORMS)[number];

export type LinkFile = {
  // The real path of livedoc.toml.
  path: string;
  // Its directory.
  root: string;
  // An origin; null: the active profile's.
  host: string | null;
  covers: { folder: string | null; documents: string[] };
  // dir: normalised, POSIX separators, relative to root.
  // ignore: globs relative to dir (native-files.md "`ignore` globs").
  mirror: { level: MirrorLevel; dir: string; ignore: string[] };
  // Validated; read by the git slice.
  hooks: { block: boolean };
  // How ODF text documents are written at `files` (native-files.md "A text document's form").
  textDocuments: { form: NativeForm };
  // How ODF spreadsheets are written at `files` (native-files.md "A spreadsheet's form").
  spreadsheets: { form: NativeForm };
  // The main git branch (branch-binding.md "The binding"); null: the remote's default branch. Whether a sync commits
  // and pushes what it wrote (native-files.md "Git").
  git: { branch: string | null; commit: GitCommitMode };
  // [[sources]], owned by diagram-sources; unread in this slice.
  sources: Record<string, unknown>[];
};

const KEYS: Record<string, readonly string[]> = {
  '': ['host', 'covers', 'mirror', 'hooks', 'text-documents', 'spreadsheets', 'git', 'sources'],
  covers: ['folder', 'documents'],
  mirror: ['level', 'dir', 'ignore'],
  hooks: ['block'],
  'text-documents': ['form'],
  spreadsheets: ['form'],
  // Only what is built: `binding` is refused as unknown until it is.
  git: ['branch', 'commit'],
};

type Table = Record<string, unknown>;

const isTable = (value: unknown): value is Table =>
  typeof value === 'object' && value !== null && !Array.isArray(value) && !(value instanceof Date);

const refuse = (exit: ExitCode, code: string, message: string, hint?: string) =>
  new CliError({ exit, code, message, ...(hint ? { hint } : {}) });

// smol-toml throws a TomlError for every text it cannot read.
function syntaxError(err: TomlError, path: string): CliError {
  const reason = err.message.split('\n')[0]!.replace(/^Invalid TOML document: /, '');
  return refuse(
    EXIT.usage,
    'link_syntax',
    `${path} line ${err.line}, column ${err.column}: ${reason}`,
    'fix the line; livedoc.toml is TOML',
  );
}

function checkKeys(table: Table, name: string, path: string): void {
  const known = KEYS[name]!;
  const unknown = Object.keys(table).find((key) => !known.includes(key));
  if (unknown === undefined) return;
  const near = didYouMean(unknown, known);
  throw new CliError({
    exit: EXIT.usage,
    code: 'unknown_key',
    message: `${path}: unknown key "${name ? `${name}.` : ''}${unknown}"`,
    ...(near ? { lines: [`did you mean: ${near}`] } : {}),
    hint: name
      ? `the keys of [${name}]: ${known.join(', ')}`
      : `the top-level keys: ${known.join(', ')}`,
  });
}

const wrongType = (path: string, key: string, type: string) =>
  refuse(EXIT.usage, 'wrong_type', `${path}: ${key} must be ${type}`, 'livedoc link init --help');

// A table that may be absent: its keys checked, or an empty one.
function tableAt(root: Table, name: string, path: string): Table {
  const value = root[name];
  if (value === undefined) return {};
  if (!isTable(value)) throw wrongType(path, name, 'a table');
  checkKeys(value, name, path);
  return value;
}

// `name` is the key as the refusal names it: `host`, `covers.folder`.
function stringAt(table: Table, key: string, name: string, path: string): string | null {
  const value = table[key];
  if (value === undefined) return null;
  if (typeof value !== 'string') throw wrongType(path, name, 'a string');
  return value;
}

function originOf(value: string, path: string): string {
  const invalid = () =>
    refuse(
      EXIT.rejected,
      'invalid_host',
      `${path}: host must be an origin such as https://docs.nu, not ${value}`,
    );
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw invalid();
  }
  if (
    (url.protocol !== 'https:' && url.protocol !== 'http:') ||
    url.pathname !== '/' ||
    url.search !== '' ||
    url.hash !== '' ||
    value.includes('?') ||
    value.includes('#')
  )
    throw invalid();
  return url.origin;
}

function checkId(id: string, key: string, path: string): string {
  if (id === '' || /\s/.test(id) || id.length > LINK_ID_MAX)
    throw refuse(
      EXIT.rejected,
      'empty_id',
      `${path}: ${key} holds an empty or spaced id`,
      'livedoc link ls',
    );
  return id;
}

function coversOf(table: Table, path: string): LinkFile['covers'] {
  const folder = stringAt(table, 'folder', 'covers.folder', path);
  const listed = table.documents;
  if (
    listed !== undefined &&
    (!Array.isArray(listed) || !listed.every((d) => typeof d === 'string'))
  )
    throw wrongType(path, 'covers.documents', 'an array of strings');
  const documents = listed ?? [];
  if (folder === null && documents.length === 0)
    throw refuse(
      EXIT.rejected,
      'no_coverage',
      `${path}: [covers] needs a folder, documents, or both`,
      'livedoc link init --folder <folder>',
    );
  if (folder !== null) checkId(folder, 'covers.folder', path);
  const seen = new Set<string>();
  for (const id of documents) {
    checkId(id, 'covers.documents', path);
    if (seen.has(id))
      throw refuse(
        EXIT.rejected,
        'duplicate_document',
        `${path}: covers.documents lists ${id} twice`,
      );
    seen.add(id);
  }
  return { folder, documents };
}

// `dir` normalised to POSIX segments; `.` is the link root itself; `..`, absolute and empty are refused (RL3).
function dirOf(value: string, root: string, path: string): string {
  const slashed = value.replace(/\\/g, '/');
  const normalised = posix.normalize(slashed).replace(/(.)\/+$/, '$1');
  if (slashed.trim() === '' || posix.isAbsolute(normalised) || slashed.split('/').includes('..'))
    throw refuse(
      EXIT.rejected,
      'invalid_dir',
      `${path}: mirror.dir must stay inside ${root}, not "${value}"`,
    );
  return normalised;
}

function mirrorOf(table: Table, root: string, path: string): LinkFile['mirror'] {
  const level = table.level;
  const dir = table.dir;
  if (level !== undefined && typeof level !== 'string')
    throw wrongType(path, 'mirror.level', 'a string');
  if (dir !== undefined && typeof dir !== 'string') throw wrongType(path, 'mirror.dir', 'a string');
  const ignore = table.ignore;
  if (
    ignore !== undefined &&
    (!Array.isArray(ignore) || !ignore.every((g) => typeof g === 'string' && g !== ''))
  )
    throw wrongType(path, 'mirror.ignore', 'an array of globs');
  if (level !== undefined && !MIRROR_LEVELS.some((l) => l === level))
    throw refuse(
      EXIT.rejected,
      'invalid_level',
      `${path}: mirror.level must be none, index or files, not "${level}"`,
    );
  return {
    level: (level ?? MIRROR_DEFAULT_LEVEL) as MirrorLevel,
    dir: dir === undefined ? MIRROR_DEFAULT_DIR : dirOf(dir, root, path),
    ignore: (ignore as string[] | undefined) ?? [],
  };
}

// A kind's native form, from its table (`text-documents`, `spreadsheets`).
function formOf(table: Table, section: string, path: string): { form: NativeForm } {
  const form = stringAt(table, 'form', `${section}.form`, path);
  if (form !== null && !NATIVE_FORMS.some((f) => f === form))
    throw refuse(
      EXIT.rejected,
      'invalid_form',
      `${path}: ${section}.form must be flat or package, not "${form}"`,
    );
  return { form: (form ?? NATIVE_DEFAULT_FORM) as NativeForm };
}

function gitOf(table: Table, path: string): LinkFile['git'] {
  const branch = table.branch;
  if (branch !== undefined && (typeof branch !== 'string' || !isBranchName(branch)))
    throw wrongType(path, 'git.branch', 'a branch name');
  const commit = table.commit;
  if (commit !== undefined && !GIT_COMMIT_MODES.some((m) => m === commit))
    throw wrongType(path, 'git.commit', 'none, commit or push');
  return { branch: branch ?? null, commit: (commit as GitCommitMode | undefined) ?? 'none' };
}

export function parseLinkFile(text: string, path: string): LinkFile {
  let raw: Table;
  try {
    raw = parse(text);
  } catch (err) {
    throw syntaxError(err as TomlError, path);
  }
  checkKeys(raw, '', path);
  const root = posix.dirname(path);
  const host = stringAt(raw, 'host', 'host', path);
  const covers = tableAt(raw, 'covers', path);
  const mirror = tableAt(raw, 'mirror', path);
  const hooks = tableAt(raw, 'hooks', path);
  const textDocuments = tableAt(raw, 'text-documents', path);
  const spreadsheets = tableAt(raw, 'spreadsheets', path);
  const git = tableAt(raw, 'git', path);
  const sources = raw.sources;
  if (sources !== undefined && (!Array.isArray(sources) || !sources.every(isTable)))
    throw wrongType(path, 'sources', 'an array of tables');
  const block = hooks.block;
  if (block !== undefined && typeof block !== 'boolean')
    throw wrongType(path, 'hooks.block', 'a boolean');
  return {
    path,
    root,
    host: host === null ? null : originOf(host, path),
    covers: coversOf(covers, path),
    mirror: mirrorOf(mirror, root, path),
    hooks: { block: block ?? false },
    textDocuments: formOf(textDocuments, 'text-documents', path),
    spreadsheets: formOf(spreadsheets, 'spreadsheets', path),
    git: gitOf(git, path),
    sources: sources ?? [],
  };
}

const tomlString = (value: string) => JSON.stringify(value);

// What `link init` writes (final copy): keys in this order, LF endings; `host` always
// (RL28), `folder`, `documents` and `[mirror]` only when given.
export function linkFileText(link: {
  host: string;
  folder?: string | null;
  documents: readonly string[];
  level?: MirrorLevel;
}): string {
  return [
    `# This repository's diagrams live in LiveDoc; see ${link.host}/help/developers/repositories/`,
    `host = ${tomlString(link.host)}`,
    '',
    '[covers]',
    ...(link.folder ? [`folder = ${tomlString(link.folder)}`] : []),
    ...(link.documents.length > 0
      ? [`documents = [${link.documents.map(tomlString).join(', ')}]`]
      : []),
    ...(link.level ? ['', '[mirror]', `level = ${tomlString(link.level)}`] : []),
    '',
  ].join('\n');
}

// Two hosts as one site: their origins, a leading `www.` ignored, as `parseDocumentUrl` compares (RL5).
export const sameHost = (a: string, b: string) =>
  new URL(a).origin.replace('://www.', '://') === new URL(b).origin.replace('://www.', '://');
