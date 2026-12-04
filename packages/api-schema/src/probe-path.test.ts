import { afterEach, describe, expect, it, vi } from 'vitest';
import { probeFamilyOf, recordProbeAnswer } from './probe-path';

// docs/specs/016-platform/worker-issues.md "Probe answers": the one matcher the api, the mcp and their tests share.

describe('probeFamilyOf', () => {
  it.each([
    '/.env',
    '/api/.env',
    '/api/config.env',
    '/.aws/credentials',
    '/api/config/credentials.json',
    '/config/secrets.yml',
    '/.npmrc',
    '/.docker/config.json',
    '/.ssh/id_rsa',
    '/.htpasswd',
    '/.ftpconfig',
    '/Web.config',
    '/dump.sql',
    '/logs/access.log',
    '/api/../../etc/passwd',
    '/private-key.pem',
  ])('reads %s as a secret files probe', (path) => {
    expect(probeFamilyOf(path)).toBe('secret-files');
  });

  it.each([
    '/phpinfo.php',
    '/actuator/env',
    '/_profiler/latest',
    '/debug/vars',
    '/_ignition/health-check',
    '/telescope/requests',
  ])('reads %s as a debug endpoints probe', (path) => {
    expect(probeFamilyOf(path)).toBe('debug-endpoints');
  });

  it.each(['/.git/config', '/.git/HEAD', '/.svn/entries', '/.hg/store'])(
    'reads %s as a source control probe',
    (path) => {
      expect(probeFamilyOf(path)).toBe('source-control');
    },
  );

  it('reads a path decoded, up to three times, as probes send them', () => {
    expect(probeFamilyOf('/api/%2eenv')).toBe('secret-files');
    expect(probeFamilyOf('/api/%252eenv')).toBe('secret-files');
    expect(probeFamilyOf('/api/%25252egit/config')).toBe('source-control');
  });

  it('reads a path case apart', () => {
    expect(probeFamilyOf('/.GIT/config')).toBe('source-control');
    expect(probeFamilyOf('/API/.ENV')).toBe('secret-files');
  });

  it('reads a path that does not decode as it stands', () => {
    expect(probeFamilyOf('/%E0%A4%A/.env')).toBe('secret-files');
    expect(probeFamilyOf('/%E0%A4%A/home')).toBeNull();
  });

  it.each([
    '/api/home',
    '/api/documents/0b6c1a52-5c1e-4d6f-8d1b-2a9f3e7c4d10',
    '/api/auth/get-session',
    '/api/events',
    '/api/worker-issues',
    '/mcp',
    '/health',
    '/.well-known/oauth-protected-resource',
    '/.well-known/oauth-authorization-server',
    '/authorize',
    '/token',
    '/',
  ])('reads %s, a path LiveDoc serves, as no probe', (path) => {
    expect(probeFamilyOf(path)).toBeNull();
  });
});

describe('recordProbeAnswer', () => {
  const quiet = () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    vi.spyOn(console, 'error').mockImplementation(() => {});
  };
  afterEach(() => vi.restoreAllMocks());

  it('logs and counts a 2xx given to a probe path, naming its host and path, never its query', async () => {
    quiet();
    const count = vi.fn(async () => {});
    const recorded = await recordProbeAnswer({
      worker: 'api',
      method: 'GET',
      url: 'https://docs.nu/api/%252eenv?token=x',
      status: 200,
      count,
    });
    expect(recorded).toBe(true);
    expect(count).toHaveBeenCalledOnce();
    expect(console.warn).toHaveBeenCalledWith('[probe-answers] probe.answered', {
      worker: 'api',
      family: 'secret-files',
      host: 'docs.nu',
      path: '/api/%252eenv',
      status: 200,
    });
  });

  it.each([
    ['a probe path answered 404', 'GET', 'https://docs.nu/api/.env', 404],
    ['a probe path answered 301', 'GET', 'https://docs.nu/.git/config', 301],
    ['a preflight of a probe path', 'OPTIONS', 'https://docs.nu/api/.env', 204],
    ['a path LiveDoc serves', 'GET', 'https://docs.nu/api/home', 200],
  ])('records nothing for %s', async (_, method, url, status) => {
    quiet();
    const count = vi.fn(async () => {});
    expect(await recordProbeAnswer({ worker: 'mcp', method, url, status, count })).toBe(false);
    expect(count).not.toHaveBeenCalled();
    expect(console.warn).not.toHaveBeenCalled();
  });

  it('logs at error when the count cannot be added', async () => {
    quiet();
    const recorded = await recordProbeAnswer({
      worker: 'mcp',
      method: 'GET',
      url: 'https://mcp.docs.nu/.git/HEAD',
      status: 204,
      count: async () => {
        throw new Error('ledger down');
      },
    });
    expect(recorded).toBe(false);
    expect(console.error).toHaveBeenCalledWith('[probe-answers] probe.unrecorded', {
      worker: 'mcp',
      family: 'source-control',
      why: 'Error: ledger down',
    });
  });

  it('cuts a long path in its log line', async () => {
    quiet();
    await recordProbeAnswer({
      worker: 'api',
      method: 'GET',
      url: `https://docs.nu/.env/${'a'.repeat(400)}`,
      status: 200,
      count: async () => {},
    });
    const [, fields] = vi.mocked(console.warn).mock.calls[0] as [string, { path: string }];
    expect(fields.path).toHaveLength(200);
  });
});
