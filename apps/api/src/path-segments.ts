// A request's path as the dispatch reads it: `/api/documents/abc/copy` is `['api', 'documents', 'abc', 'copy']`. Every
// route takes its path from here, so the drift test can see which parts of it an answer hangs on
// (docs/specs/015-api/api-documentation.md "Drift test").
export function pathSegments(url: URL): string[] {
  return url.pathname.replace(/^\//, '').split('/');
}
