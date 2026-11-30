import { describe, expect, it } from 'vitest';
import router, { type Env } from './index';
import { legacyEditorRedirect, legacyHelpRedirect } from './legacy-editor-route';

function envWithLive() {
  const urls: string[] = [];
  const fetcher = {
    fetch: (req: Request) => {
      urls.push(req.url);
      return Promise.resolve(new Response('ok'));
    },
  } as unknown as Fetcher;
  const env: Env = {
    MARKETING: fetcher,
    LIVE: fetcher,
    API: fetcher,
    TELEMETRY: fetcher,
    HELP: fetcher,
  };
  return { env, urls };
}
const dispatch = (path: string, env: Env) =>
  router.fetch(new Request(`https://docs.nu${path}`), env);

describe('legacyEditorRedirect', () => {
  it('permanently redirects /diagram/<id> to /document/<id>, keeping the query', () => {
    const res = legacyEditorRedirect(new URL('https://docs.nu/diagram/abc-123?t=tab1'))!;
    expect(res.status).toBe(308);
    expect(res.headers.get('location')).toBe('https://docs.nu/document/abc-123?t=tab1');
  });

  it('redirects a share link and the bare segment', () => {
    expect(
      legacyEditorRedirect(new URL('https://docs.nu/diagram/shared?s=CODE1234'))!.headers.get(
        'location',
      ),
    ).toBe('https://docs.nu/document/shared?s=CODE1234');
    expect(legacyEditorRedirect(new URL('https://docs.nu/diagram'))!.headers.get('location')).toBe(
      'https://docs.nu/document',
    );
  });

  it('leaves look-alike and current paths alone', () => {
    for (const path of ['/diagrams', '/diagramx/1', '/document/abc', '/help/diagram']) {
      expect(legacyEditorRedirect(new URL(`https://docs.nu${path}`)), path).toBeNull();
    }
  });
});

describe('router dispatch of the legacy editor route', () => {
  it('redirects before any worker sees the request', async () => {
    const { env, urls } = envWithLive();
    const res = await dispatch('/diagram/abc-123', env);
    expect(res.status).toBe(308);
    expect(urls).toEqual([]);
  });

  it('still serves the current editor route from the live worker', async () => {
    const { env, urls } = envWithLive();
    await dispatch('/document/abc-123', env);
    expect(urls).toEqual(['https://docs.nu/document/abc-123']);
  });
});

describe('legacyHelpRedirect', () => {
  it('sends every renamed help article to its new address, for good', () => {
    const cases: [string, string][] = [
      ['/help/tabs/add-to-diagram/', '/help/tabs/add-to-document/'],
      ['/help/troubleshooting/diagram-not-loading/', '/help/troubleshooting/document-not-loading/'],
      [
        '/help/collaboration/teams/team-shared-diagrams/',
        '/help/collaboration/teams/team-shared-documents/',
      ],
      [
        '/help/search-panel/the-search-panel/search-diagrams/',
        '/help/search-panel/the-search-panel/search-documents/',
      ],
      [
        '/help/getting-started/sharing-your-diagram/',
        '/help/getting-started/sharing-your-document/',
      ],
      ['/help/developers/working-with-diagrams', '/help/developers/working-with-documents'],
      // Whiteboarding became Draw mode, then Sketch mode (docs/specs/007-editor/editor-modes.md "Naming in the interface").
      ['/help/canvas/whiteboards/', '/help/canvas/sketch-mode/'],
      ['/help/canvas/draw-mode/', '/help/canvas/sketch-mode/'],
      ['/help/canvas/draw-mode/draw-tour/', '/help/canvas/sketch-mode/sketch-tour/'],
      // Pages mode is gone, and Illustrate and Infographics before it (docs/specs/007-editor/editor-modes.md "Naming in
      // the interface"): its articles lead to Text documents, Tab Windows to the palette.
      ['/help/canvas/pages-mode/', '/help/tabs/text-documents/'],
      ['/help/canvas/pages-mode/logo-pages/', '/help/tabs/text-documents/'],
      ['/help/canvas/pages-mode/tab-windows/', '/help/palette/tab-windows/'],
      ['/help/canvas/illustrate/', '/help/tabs/text-documents/'],
      ['/help/canvas/illustrate/illustrate-tour/', '/help/tabs/text-documents/'],
      ['/help/canvas/illustrate/slide-pages', '/help/tabs/text-documents'],
      ['/help/canvas/illustrate/tab-windows/', '/help/palette/tab-windows/'],
      ['/help/canvas/infographics/', '/help/tabs/text-documents/'],
      // Facilitate mode became Workshop mode, then the Workshop control (docs/specs/007-editor/editor-modes.md
      // "Naming in the interface").
      ['/help/canvas/facilitate-mode/', '/help/canvas/workshop/'],
      ['/help/canvas/facilitate-mode/facilitate-tour/', '/help/canvas/workshop/workshop-tour/'],
      ['/help/canvas/workshop-mode/', '/help/canvas/workshop/'],
      ['/help/canvas/workshop-mode/workshop-tour/', '/help/canvas/workshop/workshop-tour/'],
      // Plan mode became Plan tabs (docs/specs/007-editor/editor-modes.md "Naming in the interface").
      ['/help/canvas/plan-mode/', '/help/canvas/plan-tabs/'],
      ['/help/canvas/plan-mode/boards/', '/help/canvas/plan-tabs/boards/'],
      ['/help/canvas/plan-mode/sheets', '/help/canvas/plan-tabs/sheets'],
      ['/help/canvas/plan-mode/plan-tour/', '/help/canvas/plan-tabs/plan-tour/'],
      // The Highlighter became a Draw tile again (docs/specs/008-canvas/highlighter.md "History").
      ['/help/selection-modes/highlighter/', '/help/palette/tools/highlighter/'],
      // The Activity Panel was removed (docs/specs/012-collaboration/README.md); Undo / Redo moved to Canvas.
      ['/help/activity-panel/', '/help/canvas/undo/'],
      ['/help/activity-panel/undo/', '/help/canvas/undo/'],
      ['/help/activity-panel/redo/', '/help/canvas/redo/'],
      ['/help/activity-panel/what-it-is/', '/help/canvas/undo/'],
      ['/help/activity-panel/how-it-works/', '/help/canvas/undo/'],
      ['/help/activity-panel/reverting-changes/', '/help/canvas/undo/'],
      // The Welcome Tour became the Diagram Tour (docs/specs/007-editor/editor-tour.md).
      ['/help/getting-started/welcome-tour/', '/help/getting-started/diagram-tour/'],
    ];
    for (const [from, to] of cases) {
      const res = legacyHelpRedirect(new URL(`https://docs.nu${from}`))!;
      expect(res?.status, from).toBe(308);
      expect(res.headers.get('location')).toBe(`https://docs.nu${to}`);
    }
  });

  it('leaves articles that kept their address alone', () => {
    for (const path of [
      '/help/getting-started/your-first-diagram/',
      '/help/account-and-data/exporting-diagrams/',
      '/help/tabs/add-to-document/',
      '/help/canvas/sketch-mode/',
      '/help/canvas/workshop/',
      '/help/canvas/plan-tabs/',
    ]) {
      expect(legacyHelpRedirect(new URL(`https://docs.nu${path}`)), path).toBeNull();
    }
  });

  it('redirects through the router before the help worker sees it', async () => {
    const { env, urls } = envWithLive();
    const res = await dispatch('/help/tabs/add-to-diagram/', env);
    expect(res.status).toBe(308);
    expect(urls).toEqual([]);
  });
});
