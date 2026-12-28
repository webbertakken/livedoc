import { existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

const PAGE_FILE = /^page\.(?:tsx?|jsx?|mdx?)$/;
// A folder in brackets groups routes, and one that begins with an underscore or an @ is none.
const NOT_IN_THE_ADDRESS = /^\(.*\)$/;
const NO_ROUTE = /^[_@]/;

/**
 * The pages of a Next app, read off the folders of its `app`: `/document/[id]`, never a real document's address.
 * None where there is no such folder: an app's own test (pages.test.js) holds that each app has some.
 *
 * @param {string} appFolder
 * @param {string} [basePath]
 * @returns {string[]}
 */
export function pagesOf(appFolder, basePath = '') {
  /** @param {string} folder @param {string} path @returns {string[]} */
  const within = (folder, path) =>
    readdirSync(folder, { withFileTypes: true }).flatMap((entry) => {
      if (PAGE_FILE.test(entry.name)) return [path || '/'];
      if (!entry.isDirectory() || NO_ROUTE.test(entry.name)) return [];
      const next = NOT_IN_THE_ADDRESS.test(entry.name) ? path : `${path}/${entry.name}`;
      return within(join(folder, entry.name), next);
    });
  return existsSync(appFolder) ? within(appFolder, basePath).sort() : [];
}
