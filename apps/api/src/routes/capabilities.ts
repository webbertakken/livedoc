import { DOCUMENT_FORMAT } from '@livedoc/api-schema';
import { identityConfigOf } from '../auth/identity-config';
import { aiConfigured, aiProviderNames } from '../ai-provider';
import { emailEnabled } from '../email/client';
import { emailTransportKind } from '../email/transport';
import { driveMode } from '../drive/config';
import { json, methodNotAllowed, notFound } from '../responses';
import { hasImageStore } from '../gallery-store';
import type { RouteContext } from './context';
import { pdfTimeStampAuthorityOf } from './pdf-time-stamp';
import { takesAbuseReports } from '../reports/report-kinds';

const VERSION = /^\d+\.\d+\.\d+$/;

// What the CLI learns about a host (docs/specs/015-api/cli.md, CLI9 to CLI13): where
// the api answers, whether sign-in exists, the OAuth server when it is an https origin, the document format
// stored, and the version floor when one is set.
function cliCapabilities({ env, url }: RouteContext) {
  const issuer = (() => {
    try {
      const parsed = env.OAUTH_ISSUER ? new URL(env.OAUTH_ISSUER) : null;
      return parsed?.protocol === 'https:' ? parsed.origin : undefined;
    } catch {
      return undefined;
    }
  })();
  const minVersion = env.CLI_MIN_VERSION?.trim();
  const identity = identityConfigOf(env);
  return {
    apiBase: `${url.origin}/api`,
    // Sign-in (docs/specs/014-identity/auth-and-guest-access.md "Deployment modes"): on with better-auth's
    // secret and a method.
    authEnabled: identity.enabled,
    signInMethods: identity.methods,
    googleClientId: identity.googleClientId,
    // Codes land in the outbox, not a mailbox (previews and the e2e stack): the code step links to it
    // (docs/specs/014-identity/auth-and-guest-access.md "Previews").
    emailOutbox: emailTransportKind(env) === 'outbox',
    ...(issuer ? { oauthIssuer: issuer } : {}),
    documentFormat: DOCUMENT_FORMAT,
    ...(minVersion && VERSION.test(minVersion) ? { cli: { minVersion } } : {}),
  };
}

// GET /api/capabilities — no auth required.
// Returns which optional server-side features are configured so the
// live app can hide UI surfaces for features the operator hasn't
// provisioned. Fail-closed by design: an absent / misconfigured
// binding returns false, never true.
export function handleCapabilities(ctx: RouteContext): Response {
  const { env, request, segments } = ctx;
  if (segments.length !== 2) return notFound();
  if (request.method !== 'GET') {
    return methodNotAllowed();
  }
  const timeStamps = pdfTimeStampAuthorityOf(env);
  const aiEnabled = aiConfigured(env);
  return json({
    // A usable provider for the AI features (docs/specs/007-editor/ai-assistance.md); both features
    // resolve from the same keys, so one flag answers for both.
    // Reports whether a provider is CONFIGURED, and deliberately says nothing
    // about whether THIS caller may use the endpoint. That asymmetry matters if
    // `AI_REQUIRE_ACCOUNT` is ever turned on: the editor shows the AI panel on
    // `aiEnabled` alone (useEditorState -> EditorCanvasHost), so a guest would
    // get a panel that 401s on first use rather than no panel. Whoever flips
    // that flag has to make this line auth-aware in the same change — which is
    // also why production locks the endpoint down with `AI_ALLOWED_ORIGINS`
    // instead (see apps/api/wrangler.toml).
    aiEnabled,
    // Who answers each feature, so the editor says where a person's work goes before it goes.
    ...(aiEnabled ? { aiProviders: aiProviderNames(env) } : {}),
    // Insert > Image > By URL (docs/specs/009-elements/images.md "A picture by its address"): turned on, with somewhere
    // to keep the picture.
    imagesByUrl: env.IMAGES_BY_URL === 'on' && hasImageStore(env),
    // Help > Report abuse (docs/specs/016-platform/abuse-reports.md "Where"): the Abuse Reports board configured.
    abuseReports: takesAbuseReports(env),
    // docs/specs/014-identity/profile-and-email-notifications.md: the live app hides the email-notification toggles when
    // Resend isn't configured (they'd do nothing). Same gate docs/specs/014-identity/transactional-email.md uses.
    emailEnabled: emailEnabled(env),
    // docs/specs/022-drive-mirror/drive-mirror.md: which Drive token path the app takes;
    // 'off' hides the Drive entry.
    driveMode: driveMode(env),
    // docs/specs/006-document/blob-store.md "Without object storage": no bucket, no PDF documents and no file tabs,
    // and the app offers none.
    filesEnabled: Boolean(env.FILES),
    // docs/specs/035-pdf-documents/signing.md "The time stamp authority": its name where the host names one.
    ...(timeStamps ? { pdfTimeStampAuthority: timeStamps.name } : {}),
    ...cliCapabilities(ctx),
  });
}
