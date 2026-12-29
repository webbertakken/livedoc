// The flags every command takes, wherever they stand (docs/specs/015-api/cli.md);
// every other word is the command's.

import { CliError } from '../output/cli-error';
import { EXIT } from '../output/exit-codes';
import type { PrintMode } from '../output/print';

export type Globals = {
  host?: string;
  profile?: string;
  help: boolean;
  version: boolean;
  /** Neither our own count nor Reflex hears of this run (docs/specs/015-api/cli.md "Telemetry"). */
  noTelemetry: boolean;
  mode: PrintMode;
};

const VALUED = ['--host', '--profile'] as const;

// Every flag a command takes beside its own, as the spec's command table may name them.
export const GLOBAL_FLAGS: readonly string[] = [
  ...VALUED,
  '--json',
  '--quiet',
  '--help',
  '--version',
  '--no-telemetry',
];

export function splitGlobals(argv: readonly string[]): { globals: Globals; words: string[] } {
  const globals: Globals = {
    help: false,
    version: false,
    noTelemetry: false,
    mode: { json: false, quiet: false },
  };
  const words: string[] = [];
  for (let i = 0; i < argv.length; i++) {
    const word = argv[i]!;
    // `--` ends the flags, the global ones too: the rest is the verb's as written (cli.md "Ending flags").
    if (word === '--') {
      words.push(...argv.slice(i));
      break;
    }
    const valued = VALUED.find((name) => word === name || word.startsWith(`${name}=`));
    if (valued) {
      const value = word === valued ? argv[++i] : word.slice(valued.length + 1);
      if (!value)
        throw new CliError({ exit: EXIT.usage, code: 'usage', message: `${valued} needs a value` });
      globals[valued === '--host' ? 'host' : 'profile'] = value;
    } else if (word === '--json') globals.mode.json = true;
    else if (word.startsWith('--json=')) {
      globals.mode.json = true;
      globals.mode.fields = word.slice('--json='.length).split(',').filter(Boolean);
    } else if (word === '-q' || word === '--quiet') globals.mode.quiet = true;
    else if (word === '-h' || word === '--help') globals.help = true;
    else if (word === '--version') globals.version = true;
    else if (word === '--no-telemetry') globals.noTelemetry = true;
    else words.push(word);
  }
  return { globals, words };
}
