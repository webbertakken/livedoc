import { describe, expect, it } from 'vitest';
import { ROUTE_MANIFEST } from '../openapi/manifest';
import { writeModeOf } from './going-on';

// docs/specs/016-platform/written-rows.md "What goes on".

const pathOf = (path: string) => path.replace(/^(\/api)?\//, '').replace(/\{[^}]+\}/g, 'x');

describe('what a paused payer may still do', () => {
  it('answers every read, and never refuses the visit counter', () => {
    expect(writeModeOf('GET', 'documents/x')).toBe('read');
    expect(writeModeOf('HEAD', 'documents/x')).toBe('read');
    expect(writeModeOf('POST', 'events')).toBe('read');
  });

  it('lets every deletion go on', () => {
    for (const route of ROUTE_MANIFEST.filter((r) => r.method.toUpperCase() === 'DELETE'))
      expect(writeModeOf('DELETE', pathOf(route.path)), route.path).toBe('goes-on');
  });

  it('holds back every other write but the ones named here', () => {
    const goingOn = ROUTE_MANIFEST.filter(
      (r) => !['GET', 'DELETE'].includes(r.method.toUpperCase()),
    )
      .filter((r) => writeModeOf(r.method.toUpperCase(), pathOf(r.path)) !== 'change')
      .map((r) => `${r.method.toUpperCase()} ${r.path}`);
    expect(goingOn).toMatchInlineSnapshot(`
      [
        "POST /documents/{id}/items/tally",
        "POST /documents/{id}/tabs/{tabId}/form-preview",
        "POST /documents/{id}/room-ticket",
        "POST /pdf/time-stamp",
        "POST /pdf/revocation",
        "POST /bug-reports",
        "POST /abuse-reports",
        "POST /worker-issues",
        "POST /timeline/refresh",
        "POST /guest-id",
        "POST /teams/invite-decline/{token}",
        "PUT /notification-links/{token}",
        "POST /notification-links/{token}",
        "POST /oauth/exchange",
        "POST /drive/state",
        "POST /drive/token",
        "POST /events",
        "POST /workbench/tickets",
        "POST /workbench/sessions",
        "POST /workbench/pairing-requests",
        "POST /workbench/pairing-requests/{code}/approve",
        "POST /workbench/pairing-requests/{code}/decline",
      ]
    `);
  });

  it('holds back a route nobody thought of', () => {
    expect(writeModeOf('POST', 'documents/x/something-new')).toBe('change');
    expect(writeModeOf('PROPFIND', 'documents/x')).toBe('change');
  });

  it('lets signing in go on', () => {
    expect(writeModeOf('POST', 'auth/sign-in/email-otp')).toBe('goes-on');
  });
});
