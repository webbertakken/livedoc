// Writes the part of a migration that counts what each person keeps (docs/specs/016-platform/kept-bytes.md "Counted by
// the database"): every trigger of kept-triggers.ts, dropped and made again. Run it after a change to kept-tables.ts or
// to a counted table, and put what it prints at the end of the new migration:
//
//   node --import ../../scripts/ts-source-hooks.mjs scripts/kept-migration.ts [--count]
//
// `--count` also prints the statements that count every row there is, for the migration that starts the count.
import { keptCountSelects, keptTriggers } from '../src/kept-bytes/kept-triggers';

const startCount = (select: string): string =>
  `INSERT INTO kept_owners (owner_id, store, bytes)
  ${select}
  ON CONFLICT (owner_id, store) DO UPDATE SET bytes = bytes + excluded.bytes;
`;

const triggers = [...keptTriggers()].map(
  ([name, text]) => `DROP TRIGGER IF EXISTS ${name};\n${text}\n`,
);
const count = process.argv.includes('--count') ? keptCountSelects().map(startCount) : [];
process.stdout.write([...count, ...triggers].join('\n'));
