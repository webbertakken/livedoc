// The triggers that count what a person keeps (docs/specs/016-platform/kept-bytes.md "Counted by the database"),
// written from the one list in kept-tables.ts. A migration holds their text; `kept-tables.test.ts` fails when the two
// differ, as they do after a table is rebuilt (which drops its triggers) or gets a new column.
//
// Each trigger puts a line into the view `kept_changes`, whose own triggers refuse it or count it:
//   asked  counted, and refused past a ceiling   told  counted, never refused
//   moved  the person's own total alone: it adds nothing to a day, for the bytes were here already
import {
  KEPT_TABLES,
  ROW_OVERHEAD_BYTES,
  type ChildTable,
  type FileBytes,
  type KeptStore,
  type OwnedTable,
} from './kept-tables';

type Counted = OwnedTable | ChildTable;

const countedTables = Object.entries(KEPT_TABLES).filter(
  (entry): entry is [string, Counted] => entry[1].by !== 'bound',
);
const childrenOf = (parent: string): [string, ChildTable][] =>
  countedTables.filter(
    (entry): entry is [string, ChildTable] =>
      entry[1].by === 'parent' && entry[1].parent === parent,
  );

/** A condition of kept-tables.ts, on the row called `row`. */
const on = (condition: string, row: string): string => condition.split('$').join(row);

const lengths = (columns: readonly string[], row: string): string[] =>
  columns.map((column) => `COALESCE(octet_length(${row}.${column}), 0)`);

const growth = (columns: readonly string[]): string =>
  `(${lengths(columns, 'NEW').join(' + ')}) - (${lengths(columns, 'OLD').join(' + ')})`;

/** What a row costs, as SQL on the row called `row`. */
function rowBytes(table: Counted, row: string): string {
  if (table.by === 'parent' && table.bytes) return `${row}.${table.bytes}`;
  return [
    String(ROW_OVERHEAD_BYTES),
    ...lengths([...table.text, ...(table.derived ?? [])], row),
  ].join(' + ');
}

/** What the rows that go with a row cost: they pass to another owner with it, and are deleted with it. */
function childBytes(name: string, row: string): string {
  return childrenOf(name)
    .map(
      ([child, of]) =>
        ` + COALESCE((SELECT SUM(${rowBytes(of, 'c')}) FROM ${child} c WHERE c.${of.key} = ${row}.id), 0)`,
    )
    .join('');
}

const howOf = (table: Counted, row: string): string =>
  table.told ? `CASE WHEN ${on(table.told, row)} THEN 'told' ELSE 'asked' END` : `'asked'`;

const change = (store: KeptStore, owner: string, bytes: string, how: string): string =>
  `INSERT INTO kept_changes (owner_id, store, bytes, how)
  SELECT ${owner}, '${store}', ${bytes}, ${how} WHERE ${owner} IS NOT NULL;`;

const trigger = (
  name: string,
  event: string,
  when: string | null,
  ...body: readonly string[]
): string =>
  `CREATE TRIGGER ${name} ${event}${when ? `\n  WHEN ${when}` : ''}\nBEGIN\n  ${body.join('\n  ')}\nEND;`;

function ownedTriggers(name: string, table: OwnedTable): string[] {
  const { owner, text, derived = [], persons } = table;
  const personsOnly = (row: string) => (persons ? on(persons, row) : null);
  const both = (...conditions: (string | null)[]) => conditions.filter(Boolean).join(' AND ');
  const updated = (columns: readonly string[], suffix: string, how: string) =>
    columns.length === 0
      ? []
      : [
          trigger(
            `kept_${name}_${suffix}`,
            `AFTER UPDATE OF ${columns.join(', ')} ON ${name}`,
            both(personsOnly('NEW'), `NEW.${owner} IS OLD.${owner}`, `${growth(columns)} <> 0`),
            change('database', `NEW.${owner}`, growth(columns), how),
          ),
        ];
  const children = childBytes(name, 'NEW');
  return [
    trigger(
      `kept_${name}_added`,
      `AFTER INSERT ON ${name}`,
      personsOnly('NEW'),
      change('database', `NEW.${owner}`, rowBytes(table, 'NEW'), howOf(table, 'NEW')),
    ),
    // Before, for the rows that go with it are still there to be counted.
    trigger(
      `kept_${name}_gone`,
      `BEFORE DELETE ON ${name}`,
      personsOnly('OLD'),
      change(
        'database',
        `OLD.${owner}`,
        `-(${rowBytes(table, 'OLD')}${childBytes(name, 'OLD')})`,
        `'told'`,
      ),
    ),
    ...updated(text, 'changed', `'asked'`),
    ...updated(derived, 'told', `'told'`),
    trigger(
      `kept_${name}_moved`,
      `AFTER UPDATE OF ${owner} ON ${name}`,
      both(personsOnly('NEW'), `NEW.${owner} IS NOT OLD.${owner}`),
      change('database', `OLD.${owner}`, `-(${rowBytes(table, 'OLD')}${children})`, `'moved'`),
      change('database', `NEW.${owner}`, `${rowBytes(table, 'NEW')}${children}`, `'moved'`),
    ),
  ];
}

// The bytes a row names outside D1. A row given with a copy names bytes that are there already, and what goes
// from storage makes no room in the day: only a claim whose bytes never came does.
function fileTriggers(
  name: string,
  owner: string,
  { store, size, claimed, grows }: FileBytes,
): string[] {
  const how = (row: string, claim: string, otherwise: string) =>
    claimed
      ? `CASE WHEN ${on(claimed, row)} THEN '${claim}' ELSE '${otherwise}' END`
      : `'${row === 'NEW' ? claim : otherwise}'`;
  const line = (row: string, bytes: string, kind: string) =>
    change(store, `${row}.${owner}`, bytes, kind);
  return [
    trigger(
      `kept_${name}_file_added`,
      `AFTER INSERT ON ${name}`,
      null,
      line('NEW', `NEW.${size}`, how('NEW', 'asked', 'moved')),
    ),
    trigger(
      `kept_${name}_file_changed`,
      `AFTER UPDATE OF ${size} ON ${name}`,
      `NEW.${owner} IS OLD.${owner} AND NEW.${size} <> OLD.${size}`,
      line('NEW', `NEW.${size} - OLD.${size}`, grows ? `'told'` : `'asked'`),
    ),
    trigger(
      `kept_${name}_file_gone`,
      `AFTER DELETE ON ${name}`,
      null,
      line('OLD', `-OLD.${size}`, grows ? `'told'` : how('OLD', 'told', 'moved')),
    ),
    trigger(
      `kept_${name}_file_moved`,
      `AFTER UPDATE OF ${owner} ON ${name}`,
      `NEW.${owner} IS NOT OLD.${owner}`,
      line('OLD', `-OLD.${size}`, `'moved'`),
      line('NEW', `NEW.${size}`, `'moved'`),
    ),
  ];
}

// A child's row while its parent stands. Once the parent has gone, the parent's trigger has counted it already.
function childTriggers(name: string, table: ChildTable): string[] {
  const line = (row: string, bytes: string, how: string) =>
    `INSERT INTO kept_changes (owner_id, store, bytes, how)
  SELECT p.owner_id, 'database', ${bytes}, ${how} FROM ${table.parent} p WHERE p.id = ${row}.${table.key};`;
  const updated = (columns: readonly string[], suffix: string, bytes: string, how: string) =>
    columns.length === 0
      ? []
      : [
          trigger(
            `kept_${name}_${suffix}`,
            `AFTER UPDATE OF ${columns.join(', ')} ON ${name}`,
            `${bytes} <> 0`,
            line('NEW', bytes, how),
          ),
        ];
  const own = table.bytes ? [table.bytes] : table.text;
  const grown = table.bytes ? `NEW.${table.bytes} - OLD.${table.bytes}` : growth(own);
  const { derived = [] } = table;
  return [
    trigger(
      `kept_${name}_added`,
      `AFTER INSERT ON ${name}`,
      null,
      line('NEW', rowBytes(table, 'NEW'), howOf(table, 'NEW')),
    ),
    trigger(
      `kept_${name}_gone`,
      `AFTER DELETE ON ${name}`,
      null,
      line('OLD', `-(${rowBytes(table, 'OLD')})`, `'told'`),
    ),
    ...updated(own, 'changed', grown, howOf(table, 'NEW')),
    ...updated(derived, 'told', growth(derived), `'told'`),
  ];
}

const triggersOf = (name: string, table: Counted): string[] =>
  table.by === 'parent'
    ? childTriggers(name, table)
    : [
        ...ownedTriggers(name, table),
        ...(table.file ? fileTriggers(name, table.owner, table.file) : []),
      ];

/** Every trigger's text, by its name. */
export function keptTriggers(): ReadonlyMap<string, string> {
  const texts = countedTables.flatMap(([name, table]) => triggersOf(name, table));
  return new Map(texts.map((text) => [/^CREATE TRIGGER (\S+)/.exec(text)![1]!, text]));
}

/** What each person keeps now, counted from the rows, as SELECTs of `owner_id`, `store` and `bytes`. */
export function keptCountSelects(): string[] {
  const select = (store: KeptStore, owner: string, bytes: string, from: string, persons?: string) =>
    `SELECT ${owner} AS owner_id, '${store}' AS store, SUM(${bytes}) AS bytes FROM ${from} WHERE ${owner} IS NOT NULL${persons ? ` AND ${on(persons, 'r')}` : ''} GROUP BY ${owner}`;
  return countedTables.flatMap(([name, table]) => {
    const bytes = rowBytes(table, 'r');
    if (table.by === 'parent')
      return [
        select(
          'database',
          'p.owner_id',
          bytes,
          `${name} r JOIN ${table.parent} p ON p.id = r.${table.key}`,
        ),
      ];
    const owner = `r.${table.owner}`;
    return [
      select('database', owner, bytes, `${name} r`, table.persons),
      ...(table.file ? [select(table.file.store, owner, `r.${table.file.size}`, `${name} r`)] : []),
    ];
  });
}
