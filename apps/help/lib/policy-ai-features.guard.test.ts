import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

// docs/specs/007-editor/ai-assistance.md "Said where it goes": whatever hands a person's work to a model is named in
// the privacy policy, with what is sent and to whom. A new route, or a new caller of the reader, fails here first.
type PolicyModule = {
  AI_USES: { use: string; feature: string; route: string; leavesBrowser: string | null }[];
  policyDrift: (
    policy: string,
    vars: Record<string, string>,
  ) => { use: string; expected: string; actual: string }[];
  policyProviders: (policy: string) => Map<string, string>;
  readPolicy: () => string;
};
// By its address, so the api's Worker types stay out of this app's typecheck.
const script = new URL('../../api/scripts/policy-ai-providers.mjs', import.meta.url).href;
const { AI_USES, policyDrift, policyProviders, readPolicy } = (await import(
  /* @vite-ignore */ script
)) as PolicyModule;

const root = fileURLToPath(new URL('../../../', import.meta.url));
const read = (path: string) => readFileSync(`${root}${path}`, 'utf8');
const policy = readPolicy();

/** The product's own source files below a folder, tests left out. */
const sources = (folder: string): string[] =>
  execFileSync('git', ['ls-files', '--cached', '--others', '--exclude-standard', '--', folder], {
    cwd: root,
    encoding: 'utf8',
  })
    .split('\n')
    .filter(
      (file) =>
        /\.tsx?$/.test(file) && !/\.test\.|\/e2e\//.test(file) && existsSync(`${root}${file}`),
    );

describe('what the privacy policy says of the AI features', () => {
  it('knows every route that calls a model, by the feature it resolves', () => {
    const gated = sources('apps/api/src').flatMap((file) =>
      [...read(file).matchAll(/\baiGate\(ctx, '(\w+)'\)/g)].map(
        ([, feature]) => `${file.replace('apps/api/src/routes/', '')} ${feature}`,
      ),
    );
    const known = new Set(AI_USES.map(({ route, feature }) => `${route} ${feature}`));
    expect(gated.toSorted()).toEqual([...known].toSorted());
  });

  it('knows every module that reaches a model at all', () => {
    const callers = sources('apps/api/src').filter((file) =>
      /\bchatCompletions\(/.test(read(file).replace(/^export async function.*$/gm, '')),
    );
    // Each is a route above, or the ask's own model call, which only storm-ask-route.ts makes.
    const routes = [...new Set(AI_USES.map(({ route }) => `apps/api/src/routes/${route}`))];
    const own = routes.filter((route) => !route.endsWith('storm-ask-route.ts'));
    expect(callers.toSorted()).toEqual([...own, 'apps/api/src/storm-ask-model.ts'].toSorted());
  });

  it('knows what the editor hands the reader: photos of sticky notes, and pen strokes', () => {
    const callers = sources('apps/live').filter((file) => /\bselectReader\(\{/.test(read(file)));
    expect(callers.toSorted()).toEqual([
      'apps/live/hooks/canvas/useInkToText.ts',
      'apps/live/hooks/editor/usePhotoDraft.ts',
    ]);
  });

  it('names every use, with the company it goes to', () => {
    expect([...policyProviders(policy).keys()].toSorted()).toEqual(
      AI_USES.map(({ use }) => use).toSorted(),
    );
  });

  it('names every use that takes work out of a document in This Browser', () => {
    const sentence = policy
      .split('\n')
      .find((line) => /never reaches our servers, unless/.test(line));
    for (const { leavesBrowser } of AI_USES)
      if (leavesBrowser) expect(sentence).toContain(leavesBrowser);
  });

  it('lists among the service providers exactly the companies that answer', () => {
    const list = policy.split('## Service providers')[1]!.split('\n## ')[0]!;
    const answering = [...new Set(policyProviders(policy).values())];
    const listed = ['Google', 'OpenAI', 'Anthropic', 'Mistral'].filter((company) =>
      list
        .split('\n')
        .some((line) => line.startsWith(`- **${company}**`) && /AI features/.test(line)),
    );
    expect(listed).toEqual(answering);
  });
});

describe('policyDrift', () => {
  it('passes the keys docs.nu holds', () => {
    expect(policyDrift(policy, { GOOGLE_AI_STUDIO_API_KEY: 'set' })).toEqual([]);
  });

  it('says nothing of a deployment without a model', () => {
    expect(policyDrift(policy, {})).toEqual([]);
  });

  it('tells which uses another key moves to a company the policy does not name', () => {
    const both = { GOOGLE_AI_STUDIO_API_KEY: 'set', OPENAI_API_KEY: 'set' };
    expect(policyDrift(policy, both)).toEqual([
      { use: 'The AI assistant', expected: 'Google', actual: 'OpenAI' },
      { use: 'Exporting a domain model', expected: 'Google', actual: 'OpenAI' },
    ]);
  });

  it('refuses a generic key, whose provider nobody can name', () => {
    const generic = { AI_API_KEY: 'set', AI_BASE_URL: 'https://models.example/v1', AI_MODEL: 'm' };
    expect(policyDrift(policy, generic)).toHaveLength(AI_USES.length);
  });
});
