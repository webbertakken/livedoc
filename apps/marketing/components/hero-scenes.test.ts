import { TEMPLATES, templateOpening } from '@livedoc/templates';
import { describe, expect, it } from 'vitest';
import { HERO_SCENES } from './hero-scenes';

// Each hero scene's window shows the editor mode its "build yours" link opens, and a scene that
// searches for a template shows the mode that template opens in (a town hall opens in Workshop,
// docs/specs/012-collaboration/workshop-mode.md), so the mock never wears a mode the editor
// would not show.

/** The office kinds, whose windows show no mode. */
const KINDS: readonly string[] = ['text-document', 'pdf-document'];

describe('hero scenes', () => {
  it.each(HERO_SCENES.filter((s) => !KINDS.includes(s.mode)).map((s) => [s.key, s] as const))(
    '%s links to the mode its window shows',
    (_, scene) => {
      const url = new URL(scene.build, 'https://docs.nu');
      expect(url.pathname).toBe('/new');
      expect(url.searchParams.get('mode')).toBe(scene.mode);
    },
  );

  // "Starting one" of docs/specs/034-text-documents/starting-and-finding.md and its PDF twin: neither has a mode.
  it.each([
    ['document', 'text-document'],
    ['pdf', 'pdf-document'],
  ])('links the %s scene to a new document of its kind', (key, kind) => {
    const scenes = HERO_SCENES.filter((s) => s.mode === kind);
    expect(scenes.map((s) => s.key)).toEqual([key]);
    for (const scene of scenes) expect(scene.build).toBe(`/new?kind=${kind}`);
  });

  it.each(
    HERO_SCENES.filter((s) => new URL(s.build, 'https://docs.nu').searchParams.has('q')).map(
      (s) => [s.key, s] as const,
    ),
  )('%s searches for a template that opens in its mode', (_, scene) => {
    const q = new URL(scene.build, 'https://docs.nu').searchParams.get('q')!.toLowerCase();
    const match = TEMPLATES.filter(
      (t) =>
        !t.hidden && t.title.toLowerCase().includes(q) && templateOpening(t.kind) === scene.mode,
    );
    expect(match.length, `a "${q}" template in ${scene.mode}`).toBeGreaterThan(0);
  });
});
