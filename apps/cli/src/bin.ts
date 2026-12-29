#!/usr/bin/env node
// The livedoc command (docs/specs/015-api/cli.md).
import { run } from './main';
import { nodeIo } from './node-io';
import { tellOfRun } from './reflex';

// Once the command is done, nothing it opened may keep the process alive: a room socket's close waits for the
// server's answer for up to ten seconds, and a process manager gives far less before it gives up on the process.
const EXIT_GRACE_MS = 250;

const argv = process.argv.slice(2);
const io = nodeIo();
const told = await tellOfRun(argv, io);
const code = await run(argv, io, told.fault);
told.ended(code);
process.exitCode = code;
// The grace starts once stdout and stderr have flushed: exiting sooner drops what a slow pipe reader has not read yet.
process.stdout.write('', () =>
  process.stderr.write('', () => setTimeout(() => process.exit(), EXIT_GRACE_MS).unref()),
);
