// `pnpm typecheck`: every type in the repository, checked as one build
// (docs/development/contributing.md, "TypeScript"). `tsrs` is the Rust port of
// TypeScript 7; `pnpm typecheck:reference` asks TypeScript itself the same.
import { execFileSync, spawnSync } from 'node:child_process';

const projects = execFileSync('git', ['ls-files', '*tsconfig.json'], { encoding: 'utf8' })
  .split('\n')
  .filter(Boolean);
const compiler = process.argv.includes('--reference') ? 'tsc' : 'tsrs';
// Forced: left to itself a build goes by the time of a file, not by what is in it.
const { status, error } = spawnSync(
  `node_modules/.bin/${compiler}`,
  ['-b', '--noEmit', '--force', ...projects],
  { stdio: 'inherit' },
);
if (error) console.error(`[typecheck] ${compiler} did not start: ${error.message}`);
process.exitCode = status ?? 1;
