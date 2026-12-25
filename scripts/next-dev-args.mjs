// What `scripts/next-dev.mjs` hands `next` (docs/specs/016-platform/nextjs.md "The dev server").

/**
 * @param {{ port: number, webpack: boolean, network: boolean }} options
 * @returns {string[]}
 */
export function nextDevArgs({ port, webpack, network }) {
  return [
    // First: a flag before the subcommand is parsed as the project directory.
    'dev',
    ...(webpack ? [] : ['--turbopack']),
    '-p',
    String(port),
    // Without a hostname `next dev` listens on every network card.
    ...(network ? [] : ['-H', 'localhost']),
  ];
}
