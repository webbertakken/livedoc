// What the CLI's bundle holds in place of applying redactions and removing hidden information (docs/specs/015-api/cli.md
// CLI54): both are a person's acts, which no agent runs (redaction-and-protection.md), so nothing in the CLI calls them.
// Each throws if anything ever reaches it, naming why. `build.test.ts` fails if either returns to the bundle.

const refused = (name) => () => {
  throw new Error(`${name} is not in the LiveDoc CLI: only a person redacts a PDF, in the editor`);
};

export const applyRedactions = refused('applyRedactions');
export const findHidden = refused('findHidden');
export const removeHidden = refused('removeHidden');
