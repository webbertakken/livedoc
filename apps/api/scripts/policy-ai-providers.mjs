// What docs.nu's privacy policy says of its AI features, held against what runs
// (docs/specs/007-editor/ai-assistance.md "Said where it goes"): which provider answers follows from
// the worker's keys, which no file in the repository knows. `hosted-vars.mjs verify` therefore reads the
// deployed keys' names and fails the deploy when the policy names another company.

import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { resolveAiProvider, aiProviderNames } from '../src/ai-provider.ts';

export const POLICY_PATH = fileURLToPath(
  new URL('../../help/app/policies/privacy-policy/page.mdx', import.meta.url),
);

export const readPolicy = () => readFileSync(POLICY_PATH, 'utf8');

/**
 * Every use of a model, by the name its bullet carries under the policy's "AI features": the provider it
 * resolves as (`AiFeature`), the route that calls the model, and what a person reads of it where the policy says
 * what leaves a document in This Browser (null: it never can, the document has to be on the server).
 * @type {{ use: string, feature: import('../src/ai-provider').AiFeature, route: string, leavesBrowser: string | null }[]}
 */
export const AI_USES = [
  {
    use: 'The AI assistant',
    feature: 'assistant',
    route: 'ai.ts',
    leavesBrowser: 'ask the AI assistant about it',
  },
  {
    use: 'Suggestions on an event storming board',
    feature: 'storm',
    route: 'storm-ask-route.ts',
    leavesBrowser: 'ask the built-in model for suggestions',
  },
  {
    use: 'Exporting a domain model',
    feature: 'assistant',
    route: 'storm-export-route.ts',
    leavesBrowser: null,
  },
  {
    use: 'Convert to Text',
    feature: 'reader',
    route: 'ai-read-notes.ts',
    leavesBrowser: 'use Convert to Text',
  },
  {
    use: 'Reading sticky notes from a photo',
    feature: 'reader',
    route: 'ai-read-notes.ts',
    leavesBrowser: 'read sticky notes from a photo',
  },
];

/** The company each use's bullet says its words are sent to, by the use's name. */
export function policyProviders(policy) {
  const named = new Map();
  for (const line of policy.split('\n')) {
    const bullet = /^- \*\*(.+?)\.\*\* .*? sent through our API to \*\*(.+?)\*\*/.exec(line);
    if (bullet) named.set(bullet[1], bullet[2]);
  }
  return named;
}

/**
 * Every use a deployment answers with a company its policy does not name. `vars` holds the worker's plain vars
 * and its secrets' names (any value that is set).
 */
export function policyDrift(policy, vars) {
  const named = policyProviders(policy);
  const runs = aiProviderNames(vars);
  return AI_USES.filter(({ feature }) => resolveAiProvider(vars, feature) !== null)
    .map(({ use, feature }) => ({
      use,
      expected: named.get(use) ?? 'nobody',
      actual: runs[feature] ?? 'a provider without a name (AI_API_KEY)',
    }))
    .filter(({ expected, actual }) => expected !== actual);
}
