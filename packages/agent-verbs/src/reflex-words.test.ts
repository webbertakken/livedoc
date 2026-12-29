import { describe, expect, it } from 'vitest';
import { VERBS } from './catalogue';
import { cliWords, typedCommands } from './reflex-words';

// docs/specs/017-telemetry/reflex.md "The CLI".

describe('the commands that a run may tell', () => {
  it('are all of them, as they are typed', () => {
    const commands = typedCommands();

    expect(commands.length).toBeGreaterThan(VERBS.length);
    expect(commands).toEqual(expect.arrayContaining(['document ls', 'doc ls', 'sync', 'edit']));
  });

  it('are the whole of what a run says of itself, beside how it ended', () => {
    expect(cliWords().events).toEqual({
      run: { command: typedCommands(), end: ['well', 'badly'] },
    });
  });
});
