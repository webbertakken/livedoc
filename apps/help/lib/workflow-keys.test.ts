import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { load as parse } from 'js-yaml';

// docs/specs/002-project-scope/secrets-policy.md "A key belongs to main": a job that uses a key names an environment
// that accepts `main` alone, and nothing that runs for a pull request asks for one.
const github = fileURLToPath(new URL('../../../.github/', import.meta.url));

/** The environments of the repository, each with a branch rule that accepts `main` alone. */
const MAIN_ONLY_ENVIRONMENTS = ['production', 'preview'];

/** The events GitHub runs from `main`, or whose job an environment's branch rule stops on any other branch. */
const KEY_EVENTS = ['push', 'schedule', 'workflow_run', 'workflow_dispatch'];

type Step = { uses?: string; run?: string; with?: Record<string, unknown> };
type Job = {
  environment?: string | { name?: string };
  permissions?: string | Record<string, string>;
  secrets?: unknown;
  steps?: Step[];
};
type Workflow = {
  on?: string | string[] | Record<string, { branches?: string[]; tags?: string[] } | null>;
  permissions?: string | Record<string, string>;
  jobs?: Record<string, Job>;
};

const strings = (value: unknown): string[] => {
  if (typeof value === 'string') return [value];
  if (value && typeof value === 'object') return Object.values(value).flatMap(strings);
  return [];
};

/** Whether any expression in it reads the `secrets` context; the run's own GITHUB_TOKEN is no key. */
const readsSecrets = (value: unknown): boolean =>
  strings(value).some((text) =>
    [...text.matchAll(/\$\{\{([\s\S]*?)\}\}/g)].some(([, expression = '']) =>
      /(?<![\w.-])secrets(?![\w-])/i.test(expression.replace(/\bsecrets\.GITHUB_TOKEN\b/g, '')),
    ),
  );

const mintsIdentity = (permissions: Job['permissions']): boolean =>
  typeof permissions === 'string'
    ? permissions === 'write-all'
    : permissions?.['id-token'] === 'write';

/** A job whose identity only names it to Codecov, which takes a report and gives nothing. */
const reportsCoverage = (job: Job): boolean =>
  (job.steps ?? []).some(
    (step) => step.uses?.startsWith('codecov/codecov-action@') && step.with?.use_oidc === true,
  );

const eventsOf = ({ on }: Workflow): string[] =>
  typeof on === 'string' ? [on] : Array.isArray(on) ? on : Object.keys(on ?? {});

/** Every way a workflow lets a key out of `main`, a line each. */
function keyFaults(source: string): string[] {
  const { jobs = {}, ...workflow } = parse(source) as Workflow;
  const events = eventsOf(workflow);
  const faults: string[] = [];

  if (events.includes('pull_request_target'))
    faults.push('pull_request_target: gives a pull request the rights of main');
  if (readsSecrets(workflow)) faults.push('workflow: gives a key to every job');
  if (mintsIdentity(workflow.permissions)) faults.push('workflow: gives an identity to every job');

  for (const [name, job] of Object.entries(jobs)) {
    const usesKey =
      readsSecrets(job) ||
      job.secrets === 'inherit' ||
      (mintsIdentity(job.permissions) && !reportsCoverage(job));
    if (!usesKey) continue;

    const environment =
      typeof job.environment === 'string' ? job.environment : job.environment?.name;
    if (!environment || !MAIN_ONLY_ENVIRONMENTS.includes(environment))
      faults.push(`${name}: uses a key without an environment that accepts main alone`);
    for (const event of events.filter((e) => !KEY_EVENTS.includes(e)))
      faults.push(`${name}: uses a key and runs for ${event}`);
    const { on } = workflow;
    const push = typeof on === 'object' && !Array.isArray(on) ? on.push : null;
    if (events.includes('push') && (push?.branches?.join() !== 'main' || push.tags))
      faults.push(`${name}: uses a key and runs for a push outside main`);
    if (
      (job.steps ?? []).some((step) => /\$\{\{[^}]*github\.(event\.|head_ref)/.test(step.run ?? ''))
    )
      faults.push(`${name}: uses a key and writes what an event says into a script`);
  }
  return faults;
}

const files = readdirSync(github, { recursive: true, encoding: 'utf8' })
  .filter((file) => /^(workflows|actions)[\\/].*\.ya?ml$/.test(file))
  .map((file) => ({ file, source: readFileSync(`${github}${file}`, 'utf8') }));

describe('the keys of the workflows', () => {
  it('finds the workflows that use one', () => {
    const keyed = files.filter(({ source }) => readsSecrets(parse(source)));

    expect(keyed.map(({ file }) => file.replaceAll('\\', '/')).sort()).toEqual([
      'workflows/canvas-perf.yml',
      'workflows/deploy.yml',
      'workflows/preview-deploy.yml',
    ]);
  });

  it.each(files)('$file keeps them on main', ({ source }) => {
    expect(keyFaults(source)).toEqual([]);
  });
});

describe('keyFaults', () => {
  const job = (body: string, on = 'push: { branches: [main] }') =>
    keyFaults(`on:\n  ${on}\njobs:\n  ship:\n${body.replace(/^/gm, '    ')}`);
  const withKey = 'env: { KEY: "${{ secrets.KEY }}" }';
  const noEnvironment = 'ship: uses a key without an environment that accepts main alone';

  it.each([
    ['named', withKey],
    ['by index', `env: { KEY: "\${{ secrets['KEY'] }}" }`],
    ['whole', 'env: { KEY: "${{ toJSON(secrets) }}" }'],
    ['in a step', 'steps: [{ run: "x ${{ secrets.KEY }}" }]'],
    ['by inheritance', 'secrets: inherit'],
    ['an identity', 'permissions: { id-token: write }'],
    ['every permission', 'permissions: write-all'],
  ])('refuses a key without an environment: %s', (_, body) => {
    expect(job(body)).toEqual([noEnvironment]);
  });

  it.each(['environment: production', 'environment: { name: preview, deployment: false }'])(
    'takes a key with %s',
    (environment) => {
      expect(job(`${environment}\n${withKey}`)).toEqual([]);
    },
  );

  it.each(['environment: staging', 'environment: "${{ inputs.name }}"'])(
    'refuses a key with %s, which may accept any branch',
    (environment) => {
      expect(job(`${environment}\n${withKey}`)).toEqual([noEnvironment]);
    },
  );

  it.each([
    'pull_request:',
    'issue_comment:',
    'workflow_call:',
    'push: { branches: [main, x] }',
    'push:',
  ])('refuses a key in a workflow that runs for %s', (on) => {
    expect(job(`environment: production\n${withKey}`, on)).toHaveLength(1);
  });

  it('refuses a key given to the whole workflow', () => {
    expect(keyFaults(`on: schedule\n${withKey}\njobs: {}`)).toEqual([
      'workflow: gives a key to every job',
    ]);
  });

  it('refuses pull_request_target, with a key or without', () => {
    expect(job('steps: []', 'pull_request_target:')).toHaveLength(1);
  });

  it('refuses the words of an event in the script of a job with a key', () => {
    const steps = 'steps: [{ run: "echo ${{ github.event.workflow_run.head_branch }}" }]';

    expect(job(`environment: preview\n${withKey}\n${steps}`, 'workflow_run:')).toHaveLength(1);
  });

  it('leaves alone a job with the token of its run, or an identity for Codecov alone', () => {
    expect(job('env: { T: "${{ secrets.GITHUB_TOKEN }}" }', 'pull_request:')).toEqual([]);
    expect(
      job(
        'permissions: { id-token: write }\nsteps: [{ uses: codecov/codecov-action@v7, with: { use_oidc: true } }]',
        'pull_request:',
      ),
    ).toEqual([]);
  });
});
