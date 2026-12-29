// Cloudflare's JavaScript Detections snippet, injected by the edge into every page, is refused by Trusted Types by
// design and is not counted as ours (docs/specs/016-platform/trusted-types.md). Its throw is recognisable without
// reading a message out: it comes from an inline script (the event's file is the page itself, where every script of
// ours is a file under `/_next/`) and its refusal names TrustedHTML.
export function isEdgeSnippetRefusal(
  event: Pick<ErrorEvent, 'message' | 'filename'> | undefined,
  pageUrl: string,
): boolean {
  if (!event || typeof event.message !== 'string' || typeof event.filename !== 'string')
    return false;
  const page = (url: string) => url.split('#')[0];
  return event.message.includes('TrustedHTML') && page(event.filename) === page(pageUrl);
}
