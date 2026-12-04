import type { WorkerIssue } from '@livedoc/api-schema';
import { describe, expect, it } from 'vitest';
import { probeAnswerDays, scanDigestKey, scanVerdictOf } from './scan-alert';

// docs/specs/016-platform/worker-issues.md "Vulnerability scans".

const scan = (over: Partial<WorkerIssue> = {}): WorkerIssue => ({
  trigger: 'first_sight',
  issueType: 'security',
  title: 'Potential vulnerability scan · source-control · high risk',
  worker: 'docs-nu-api',
  ...over,
});

const kindOf = (issue: WorkerIssue) => scanVerdictOf(issue).kind;

describe('scanVerdictOf', () => {
  it('reads an issue that is not a scan as no scan', () => {
    expect(kindOf(scan({ issueType: 'exception' }))).toBe('not_scan');
    expect(kindOf(scan({ title: 'Some other security finding' }))).toBe('not_scan');
    expect(kindOf(scan({ title: undefined }))).toBe('not_scan');
  });

  // worker-issues.md "Vulnerability scans": Cloudflare sends some scan alerts with no usable type.
  it.each(['invalid', undefined])('tells a scan with type %s by its title', (issueType) => {
    expect(kindOf(scan({ issueType, worker: 'docs-nu-router' }))).toBe('not_answered');
    expect(kindOf(scan({ issueType, status: 200 }))).toBe('answered');
  });

  it.each(['invalid', undefined, 'exception', 'log'])(
    'reads type %s with any other title as no scan, so it is filed',
    (issueType) => {
      expect(kindOf(scan({ issueType, title: 'TypeError: x is undefined' }))).toBe('not_scan');
    },
  );

  // The debug-endpoints family comes untyped too (seen 2026-11-22 to 12-03): logged on the router, never filed.
  it('logs an untyped debug-endpoints scan on the router', () => {
    const debug = {
      title: 'Potential vulnerability scan · debug-endpoints · high risk',
      worker: 'docs-nu-router',
    };
    expect(scanVerdictOf(scan({ ...debug, issueType: 'invalid' }))).toEqual({
      kind: 'not_answered',
      why: 'static_site',
    });
    expect(kindOf(scan({ ...debug, issueType: undefined }))).toBe('not_answered');
  });

  it('reads another type with a scan title as no scan', () => {
    expect(kindOf(scan({ issueType: 'exception', worker: 'docs-nu-router' }))).toBe('not_scan');
  });

  it('tells a scan by its title, case apart', () => {
    expect(kindOf(scan({ title: 'potential VULNERABILITY scan · x', status: 404 }))).toBe(
      'not_answered',
    );
  });

  it.each(['docs-nu-router', 'docs-nu-live'])(
    'never counts a scan on %s, which serves only the built site, as answered',
    (worker) => {
      expect(scanVerdictOf(scan({ worker }))).toEqual({ kind: 'not_answered', why: 'static_site' });
      expect(kindOf(scan({ worker, status: 200 }))).toBe('not_answered');
    },
  );

  it.each([301, 400, 403, 404, 500])('reads a %i on any worker as not answered', (status) => {
    expect(scanVerdictOf(scan({ status }))).toEqual({ kind: 'not_answered', why: 'status' });
    expect(kindOf(scan({ status, worker: 'docs-nu-help' }))).toBe('not_answered');
  });

  it.each([200, 204, 299])('reads a %i on the api or the mcp as answered', (status) => {
    expect(kindOf(scan({ status }))).toBe('answered');
    expect(kindOf(scan({ worker: 'docs-nu-mcp', status }))).toBe('answered');
  });

  // worker-issues.md "Probe answers": the api and the mcp record what they answer, so their scans are told by it.
  it.each(['docs-nu-api', 'docs-nu-mcp'])(
    'tells a scan on %s that names no status by its probe answers',
    (worker) => {
      expect(kindOf(scan({ worker }))).toBe('by_probe_answers');
    },
  );

  // Card 77's shape: an api secret-files scan of low risk, sent with type invalid and no status.
  it('tells an untyped low-risk secret-files scan on the api by its probe answers', () => {
    const alert = scan({
      trigger: 'recurrence',
      issueType: 'invalid',
      title: 'Potential vulnerability scan · secret-files · low risk',
      count: 249,
    });
    expect(kindOf(alert)).toBe('by_probe_answers');
  });

  it('counts a scan with no status on a worker that records nothing, or no worker, as answered', () => {
    expect(kindOf(scan({ worker: 'docs-nu-help' }))).toBe('answered');
    expect(kindOf(scan({ worker: undefined }))).toBe('answered');
  });
});

describe('probeAnswerDays', () => {
  it('reads the UTC day of the alert and the day before', () => {
    expect(probeAnswerDays(Date.parse('2026-12-05T00:00:30Z'))).toEqual([
      '2026-12-05',
      '2026-12-04',
    ]);
  });
});

describe('scanDigestKey', () => {
  it('keys a digest by its UTC day', () => {
    expect(scanDigestKey(Date.parse('2026-11-28T23:59:00Z'))).toBe('scan-digest:2026-11-28');
  });
});
