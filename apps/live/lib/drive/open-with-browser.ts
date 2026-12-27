// "Open with" in a browser tab: Google's files over the person's token, LiveDoc over its api. Loaded by /drive/open
// while it waits for that token (docs/specs/022-drive-mirror/drive-mirror.md, "Open with"), since it carries the document model.
import { createDriveRestClient } from './drive-rest-client';
import { createApiLivedocPort } from './livedoc-port';
import { importOpenWithCopy, resolveOpenWith } from './open-with';
import type { OpenWithImportReason, OpenWithOutcome, OpenWithState } from './open-with-state';

export type BrowserOpenWith = {
  resolve(state: OpenWithState): Promise<OpenWithOutcome>;
  /** Makes the copy; answers the new document's id. */
  importCopy(state: OpenWithState, reason: OpenWithImportReason): Promise<string>;
};

export function openWithInBrowser(accountId: string, accessToken: string): BrowserOpenWith {
  const deps = {
    drive: createDriveRestClient({
      fetch: (input, init) => fetch(input, init),
      getAccessToken: async () => accessToken,
    }),
    port: createApiLivedocPort(accountId),
    host: window.location.host,
  };
  return {
    resolve: (state) => resolveOpenWith(deps, state),
    importCopy: (state, reason) => importOpenWithCopy(deps, state, reason),
  };
}
