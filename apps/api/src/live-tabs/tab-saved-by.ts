// The tab a request saves whole, `PUT /api/documents/<id>/tabs/<tabId>`, or null: the one door that locks a tab. The
// room looks at the tab's lock on either side of it (document-room.ts), so the live tab kinds take what was on its way
// as the lock was stored (docs/specs/006-document/locked-tabs.md "Somebody who is typing").
export function tabSavedBy(request: Pick<Request, 'method' | 'url'>): string | null {
  if (request.method !== 'PUT') return null;
  const [, , documents, , tabs, tabId, more] = new URL(request.url).pathname.split('/');
  return documents === 'documents' && tabs === 'tabs' && tabId && more === undefined ? tabId : null;
}
