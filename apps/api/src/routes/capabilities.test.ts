import { describe, expect, it } from 'vitest';
import { bytesToBase64 } from '@livedoc/api-schema';
import type { Env } from '../types';
import { handleCapabilities } from './capabilities';
import { makeTestRouteContext } from './test-route-context';

// GET /api/capabilities reports the optional features the deployment has
// configured, so the app can hide the rest.

async function capabilities(env: Partial<Env>) {
  const res = handleCapabilities(
    makeTestRouteContext('GET', '/api/capabilities', { env: env as Env }),
  );
  return await res.json<Record<string, unknown>>();
}

describe('driveMode (docs/specs/022-drive-mirror/drive-mirror.md)', () => {
  it('is off, browser or broker by the Google env the worker holds', async () => {
    expect((await capabilities({})).driveMode).toBe('off');
    expect((await capabilities({ GOOGLE_CLIENT_ID: 'c' })).driveMode).toBe('browser');
    expect(
      (
        await capabilities({
          GOOGLE_CLIENT_ID: 'c',
          GOOGLE_CLIENT_SECRET: 's',
          DRIVE_TOKEN_KEY: bytesToBase64(new Uint8Array(32)),
        })
      ).driveMode,
    ).toBe('broker');
  });
});

describe('imagesByUrl (docs/specs/009-elements/images.md "A picture by its address")', () => {
  it('is on only where it is turned on and pictures have storage', async () => {
    const images = {} as R2Bucket;
    expect((await capabilities({})).imagesByUrl).toBe(false);
    expect((await capabilities({ IMAGES_BY_URL: 'on' })).imagesByUrl).toBe(false);
    expect((await capabilities({ IMAGES: images })).imagesByUrl).toBe(false);
    expect((await capabilities({ IMAGES: images, IMAGES_BY_URL: 'yes' })).imagesByUrl).toBe(false);
    expect((await capabilities({ IMAGES: images, IMAGES_BY_URL: 'on' })).imagesByUrl).toBe(true);
  });
});

describe('abuseReports (docs/specs/016-platform/abuse-reports.md "Where")', () => {
  it('is on only where both Abuse Reports ids are set', async () => {
    expect((await capabilities({})).abuseReports).toBe(false);
    expect((await capabilities({ ABUSE_REPORT_DOCUMENT_ID: 'abuse' })).abuseReports).toBe(false);
    expect((await capabilities({ ABUSE_REPORT_TAB_ID: 'board' })).abuseReports).toBe(false);
    expect(
      (await capabilities({ ABUSE_REPORT_DOCUMENT_ID: 'abuse', ABUSE_REPORT_TAB_ID: 'board' }))
        .abuseReports,
    ).toBe(true);
  });
});

describe('filesEnabled (docs/specs/006-document/blob-store.md "Without object storage")', () => {
  it('says whether the deployment has file storage', async () => {
    expect((await capabilities({})).filesEnabled).toBe(false);
    expect((await capabilities({ FILES: {} as R2Bucket })).filesEnabled).toBe(true);
  });
});

describe('aiEnabled (docs/specs/007-editor/ai-assistance.md)', () => {
  it('is off with no model key', async () => {
    expect((await capabilities({})).aiEnabled).toBe(false);
  });

  it('is on with one key', async () => {
    expect((await capabilities({ GOOGLE_AI_STUDIO_API_KEY: 'g' })).aiEnabled).toBe(true);
  });

  it('stays on with both named keys: they split the features, they do not cancel out', async () => {
    const both = { GOOGLE_AI_STUDIO_API_KEY: 'g', OPENAI_API_KEY: 'o' };
    expect((await capabilities(both)).aiEnabled).toBe(true);
  });

  it('names the company that answers each feature ("Said where it goes")', async () => {
    const google = await capabilities({ GOOGLE_AI_STUDIO_API_KEY: 'g' });
    expect(google.aiProviders).toEqual({ assistant: 'Google', reader: 'Google', storm: 'Google' });
    const both = await capabilities({ GOOGLE_AI_STUDIO_API_KEY: 'g', OPENAI_API_KEY: 'o' });
    expect(both.aiProviders).toEqual({ assistant: 'OpenAI', reader: 'Google', storm: 'Google' });
  });

  it('names nobody for a generic key, nor its address, and nothing without a model', async () => {
    const AI_BASE_URL = 'http://ollama.internal:11434/v1';
    const generic = await capabilities({ AI_API_KEY: 'x', AI_BASE_URL, AI_MODEL: 'm' });
    expect(generic.aiProviders).toEqual({});
    expect(JSON.stringify(generic)).not.toContain('ollama');
    expect(await capabilities({})).not.toHaveProperty('aiProviders');
  });
});

describe('the route', () => {
  it('is only GET', () => {
    const res = handleCapabilities(
      makeTestRouteContext('POST', '/api/capabilities', { env: {} as Env }),
    );
    expect(res.status).toBe(405);
  });

  it('has nothing beneath it', () => {
    const res = handleCapabilities(
      makeTestRouteContext('GET', '/api/capabilities/extra', { env: {} as Env }),
    );
    expect(res.status).toBe(404);
  });
});

describe('the CLI fields (docs/specs/015-api/cli.md)', () => {
  it('names the api base, sign-in, the document format, and no issuer or floor by default', async () => {
    const caps = await capabilities({});
    expect(caps).toMatchObject({
      apiBase: expect.stringMatching(/\/api$/),
      authEnabled: false,
      documentFormat: 2,
    });
    expect(caps).not.toHaveProperty('oauthIssuer');
    expect(caps).not.toHaveProperty('cli');
  });

  it('reports sign-in, an https issuer as its origin, and a well-formed version floor', async () => {
    const caps = await capabilities({
      BETTER_AUTH_SECRET: 's'.repeat(40),
      APP_BASE_URL: 'https://docs.test',
      EMAIL_OUTBOX: '1',
      OAUTH_ISSUER: 'https://mcp.docs.nu/',
      CLI_MIN_VERSION: ' 1.2.3 ',
    });
    expect(caps).toMatchObject({
      authEnabled: true,
      oauthIssuer: 'https://mcp.docs.nu',
      cli: { minVersion: '1.2.3' },
    });
  });

  it('reports sign-in off without a sign-in secret', async () => {
    expect(
      (await capabilities({ APP_BASE_URL: 'https://docs.test', EMAIL_OUTBOX: '1' })).authEnabled,
    ).toBe(false);
  });

  it('leaves out an issuer that is not https, or not a URL, and a malformed floor', async () => {
    for (const OAUTH_ISSUER of ['http://mcp.local', 'not a url']) {
      expect(await capabilities({ OAUTH_ISSUER, CLI_MIN_VERSION: '1.2' })).not.toHaveProperty(
        'oauthIssuer',
      );
    }
    expect(await capabilities({ CLI_MIN_VERSION: 'v1' })).not.toHaveProperty('cli');
  });
});

describe('emailOutbox (docs/specs/014-identity/auth-and-guest-access.md "Previews")', () => {
  it('is on only where codes land in the outbox', async () => {
    expect((await capabilities({})).emailOutbox).toBe(false);
    expect((await capabilities({ EMAIL_OUTBOX: '0' })).emailOutbox).toBe(false);
    expect((await capabilities({ EMAIL_OUTBOX: '1' })).emailOutbox).toBe(true);
  });
});

describe('pdfTimeStampAuthority (docs/specs/035-pdf-documents/signing.md "The time stamp authority")', () => {
  it('names the authority only where an https address and a name are both set', async () => {
    const url = 'https://tsa.example/tsr';
    expect((await capabilities({})).pdfTimeStampAuthority).toBeUndefined();
    expect((await capabilities({ PDF_TIME_STAMP_URL: url })).pdfTimeStampAuthority).toBeUndefined();
    expect(
      (await capabilities({ PDF_TIME_STAMP_URL: url, PDF_TIME_STAMP_NAME: ' ' }))
        .pdfTimeStampAuthority,
    ).toBeUndefined();
    for (const refused of ['http://tsa.example/', 'https://user:pass@tsa.example/', 'not a url'])
      expect(
        (await capabilities({ PDF_TIME_STAMP_URL: refused, PDF_TIME_STAMP_NAME: 'DigiCert' }))
          .pdfTimeStampAuthority,
      ).toBeUndefined();
    expect(
      (await capabilities({ PDF_TIME_STAMP_URL: url, PDF_TIME_STAMP_NAME: ' DigiCert ' }))
        .pdfTimeStampAuthority,
    ).toBe('DigiCert');
  });
});
