// What a run of the `livedoc` command may tell Reflex (docs/specs/017-telemetry/reflex.md "The CLI"): which of its
// commands ran and how it ended. The CLI and the release that hands the words over (apps/telemetry/scripts/
// reflex-words.ts) both read it here, so the two can never differ.

import { ToolVocabulary } from '@webbertakken/reflex/tool';
import { COMMAND_ALIASES, RESOURCE_ALIASES, VERBS } from './catalogue';

/** Every command as somebody may type it: `document ls`, and `doc ls` as well. */
export function typedCommands(): string[] {
  const commands = VERBS.map((verb) => verb.id.replace('.', ' '));
  const short = Object.entries(RESOURCE_ALIASES).flatMap(([alias, resource]) =>
    commands
      .filter((command) => command.startsWith(`${resource} `))
      .map((command) => command.replace(resource, alias)),
  );
  return [...commands, ...short, ...Object.keys(COMMAND_ALIASES)];
}

export const cliWords = () => ToolVocabulary.of({ commands: typedCommands() });
