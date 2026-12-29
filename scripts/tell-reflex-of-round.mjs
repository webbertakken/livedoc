// Tells Reflex what a run of the canvas probe measured (docs/specs/008-canvas/canvas-performance.md "Over time").
// Reflex adds the commit, its place in the history and the run's link, which its command reads off git and GitHub.
//
//   REFLEX_KEY=... node scripts/tell-reflex-of-round.mjs apps/live/test-results/perf/round.json
import { resolve } from 'node:path';
import { handToReflex, hasReflexKey } from './reflex-command.mjs';

const [file] = process.argv.slice(2);
if (!file) throw new Error('[reflex] say which round: tell-reflex-of-round.mjs <round.json>');

// The history has a hole when Reflex does not take a night, so that night's run is red.
if (!hasReflexKey() || !handToReflex('the measurements', 'measured', resolve(file)))
  process.exitCode = 1;
