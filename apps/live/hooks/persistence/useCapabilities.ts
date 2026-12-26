'use client';

import { useEffect, useState } from 'react';
import type { AiProviderNames } from '@livedoc/api-schema';
import { apiGetCapabilities } from '@/lib/api-client';

// Fetches GET /api/capabilities once at mount and returns which
// optional server features are available. Fails closed on any network
// error — a missing or mis-configured api worker means no features.
// The result is stable for the lifetime of the page; no polling needed
// because capabilities are determined by deployment config, not runtime
// state.
export function useCapabilities(enabled = true): {
  aiEnabled: boolean;
  // The company each AI feature sends a person's work to (docs/specs/007-editor/ai-assistance.md "Said where it goes").
  aiProviders: AiProviderNames;
  emailEnabled: boolean;
  // The host stores files (docs/specs/006-document/blob-store.md "Without object storage"); false until it says so.
  filesEnabled: boolean;
  // Insert > Image > By URL fetches here (docs/specs/009-elements/images.md "A picture by its address").
  imagesByUrl: boolean;
  // Help > Report abuse files here (docs/specs/016-platform/abuse-reports.md "Where").
  abuseReports: boolean;
} {
  const [aiEnabled, setAiEnabled] = useState(false);
  const [aiProviders, setAiProviders] = useState<AiProviderNames>({});
  const [emailEnabled, setEmailEnabled] = useState(false);
  const [filesEnabled, setFilesEnabled] = useState(false);
  const [imagesByUrl, setImagesByUrl] = useState(false);
  const [abuseReports, setAbuseReports] = useState(false);

  useEffect(() => {
    if (!enabled) return;
    void apiGetCapabilities().then((caps) => {
      setAiEnabled(caps.aiEnabled);
      setAiProviders(caps.aiProviders ?? {});
      setEmailEnabled(caps.emailEnabled ?? false);
      setFilesEnabled(caps.filesEnabled ?? false);
      setImagesByUrl(caps.imagesByUrl ?? false);
      setAbuseReports(caps.abuseReports ?? false);
    });
  }, [enabled]);

  return { aiEnabled, aiProviders, emailEnabled, filesEnabled, imagesByUrl, abuseReports };
}
