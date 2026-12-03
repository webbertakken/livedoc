// What the document page loads on demand (docs/specs/016-platform/web-performance.md; lib/editor-deferred-code.ts).
// Each of these was a static import that put a surface most visits never open, or content most boards never
// draw, in every document's first load: together about 224 KiB gzipped. A static import of any of them again
// passes every other test; this one fails.
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const root = join(__dirname, '..', '..', '..');
const read = (path: string) => readFileSync(join(root, path), 'utf8');
const staticImports = (src: string) =>
  [...src.matchAll(/^import\s+(?!type\b)[^;]*?from\s+'([^']+)'/gms)].map((m) => m[1]!);
const importsOf = (path: string) => staticImports(read(path));

describe('the document page’s first load', () => {
  it.each([
    ['app/document/[id]/EditorView.tsx', '@/components/panels/EditorSearchPanel'],
    ['components/chrome/EditorPhotoImport.tsx', '@/components/chrome/PhotoReviewOverlay'],
    ['components/chrome/EditorPhotoImport.tsx', '@/lib/photo-detect'],
    ['components/tour/EditorTours.tsx', '@/components/tour/PlanTourHost'],
    ['components/tour/EditorTours.tsx', '@/components/tour/ElementTourHost'],
    ['app/document/[id]/editor-page.tsx', '@/components/panels/Explorer'],
    ['components/canvas/useCanvasChromePanels.tsx', '@/components/panels/Explorer'],
    ['components/canvas/useCanvasChromePanels.tsx', '@/components/panels/LayersPanel'],
    ['components/canvas/Canvas.tsx', '@/components/canvas/CanvasPages'],
    ['components/canvas/Canvas.tsx', '@/components/canvas/article/ArticleFlows'],
    ['components/canvas/CanvasChrome.tsx', '@/components/canvas/whiteboard/WhiteboardDock'],
    ['components/canvas/ElementFaceRouter.tsx', '@/components/canvas/TableView'],
    ['components/canvas/ElementFaceRouter.tsx', '@/components/canvas/collab/CollabFaceRouter'],
    ['components/canvas/QuickStyleHost.tsx', '@/components/canvas/QuickStylePanel'],
    ['components/canvas/PresentationHost.tsx', '@/components/canvas/PresentationOverlay'],
    ['components/canvas/SessionTimerFace.tsx', '@/components/canvas/SessionElementSettings'],
    ['components/canvas/SessionSettingsMenu.tsx', '@/components/canvas/SessionElementSettings'],
    ['hooks/editor/usePhotoDraft.ts', '@/lib/photo-detect'],
    ['hooks/editor/usePhotoReread.ts', '@/lib/photo-detect'],
    ['components/canvas/view-readers.tsx', '@/components/canvas/Minimap'],
    ['components/canvas/ElementFaceRouter.tsx', '@/components/canvas/SequenceFace'],
    ['hooks/canvas/useBoardSceneInsert.ts', '@livedoc/board-scene/land'],
    ['hooks/persistence/useBoardSceneImport.ts', '@livedoc/board-scene/land'],
    ['hooks/persistence/useBoardSceneImport.ts', '@/lib/board-scene-import'],
  ])('%s loads %s on demand', (file, module) => {
    expect(importsOf(file)).not.toContain(module);
  });

  it('loads the tool panels on demand', () => {
    const imports = importsOf('components/canvas/useCanvasToolPanels.tsx');
    expect(imports.filter((m) => m.startsWith('@/components/panels/'))).toEqual([]);
  });

  it('takes the template overrides from the builders loaded at the press', () => {
    const src = read('app/document/[id]/useTemplateFlow.ts');
    expect(src).not.toMatch(/^import\s+\{[^}]*\btemplateCanvasOverrides\b/m);
  });

  it('takes the template catalogue from the builders loaded at the press', () => {
    const imports = importsOf('app/document/[id]/useTemplateFlow.ts');
    expect(imports).not.toContain('@livedoc/templates');
    expect(imports).not.toContain('@/lib/template-tab-name');
  });
});

// docs/specs/016-platform/web-performance.md "An element kind's code loads with the board that holds it": no module a
// kind family's entry names is reachable from the document page by static imports. The walk follows the editor's own
// files (`@/` and relative); `scripts/first-load-why.mjs live 'document/[id]' why <module>` names a chain it finds.
const SOURCE_EXTENSIONS = ['.tsx', '.ts', '/index.tsx', '/index.ts'];
const reExports = (src: string) =>
  [...src.matchAll(/^export\s+(?!type\b)[^;]*?from\s+'([^']+)'/gms)].map((m) => m[1]!);

const isPackage = (specifier: string) => !specifier.startsWith('@/') && !specifier.startsWith('.');

// The value names a source takes from packages, by `import { a, b as c, type T } from 'pkg'` (types skipped).
type NamedFromPackage = { from: string; name: string };
const namedFromPackages = (src: string, statement: RegExp): NamedFromPackage[] =>
  [...src.matchAll(statement)]
    .filter((m) => isPackage(m[2]!))
    .flatMap((m) =>
      m[1]!
        .split(',')
        .map((part) => part.trim())
        .filter((part) => part !== '' && !part.startsWith('type '))
        .map((part) => ({ from: m[2]!, name: part.split(/\s+as\s+/)[0]! })),
    );
const packageImports = (src: string) =>
  namedFromPackages(src, /^import\s+\{([^}]*)\}\s*from\s+'([^']+)'/gm);
const packageReExports = (src: string) =>
  namedFromPackages(src, /^export\s+\{([^}]*)\}\s*from\s+'([^']+)'/gm);

function resolveLocal(from: string, specifier: string): string | null {
  const base = specifier.startsWith('@/')
    ? specifier.slice(2)
    : specifier.startsWith('.')
      ? join(from, '..', specifier).slice(root.length + 1)
      : null;
  if (base === null) return null;
  for (const ext of ['', ...SOURCE_EXTENSIONS]) {
    const candidate = `${base}${ext}`;
    if (/\.(ts|tsx)$/.test(candidate) && existsSync(join(root, candidate))) return candidate;
  }
  return null;
}

function reachableFrom(entry: string): Set<string> {
  const seen = new Set<string>([entry]);
  const queue = [entry];
  while (queue.length > 0) {
    const file = queue.pop()!;
    const src = read(file);
    for (const specifier of [...staticImports(src), ...reExports(src)]) {
      const next = resolveLocal(join(root, file), specifier);
      if (next && !seen.has(next)) {
        seen.add(next);
        queue.push(next);
      }
    }
  }
  return seen;
}

// A package's modules as the bundler shakes them: a name taken from the package is its defining module's, and a module
// brings in every module it takes a value from (a name it takes from the package's index, its defining module).
const repoRoot = join(root, '..', '..');
const VALUE_DECLARATION =
  /^export\s+(?:declare\s+)?(?:async\s+)?(?:function\*?|const|let|var|class|enum)\s+(\w+)/gm;
const NAMED_FROM = /^(import|export)\s+(?!type\b)\{([^}]*)\}\s*from\s+'\.\/([^']+)'/gm;
const parts = (list: string) =>
  list
    .split(',')
    .map((part) => part.trim())
    .filter((part) => part !== '' && !part.startsWith('type '))
    .map((part) => {
      const [own, as] = part.split(/\s+as\s+/);
      return { own: own!, as: as ?? own! };
    });

// What one module says about names: those it declares, re-exports or passes on, and the modules it takes values from.
type PackageModule = {
  declared: Set<string>;
  // A name exported from another module of the package, by its name there.
  forwarded: Map<string, { from: string; name: string }>;
  stars: string[];
  dependencies: { from: string; names: string[] | null }[];
};

function readPackageModule(dir: string, mod: string): PackageModule {
  const src = readFileSync(join(dir, `${mod}.ts`), 'utf8');
  const declared = new Set([...src.matchAll(VALUE_DECLARATION)].map((m) => m[1]!));
  const forwarded = new Map<string, { from: string; name: string }>();
  const imported = new Map<string, string>();
  const dependencies: PackageModule['dependencies'] = [];
  for (const m of src.matchAll(NAMED_FROM)) {
    const names = parts(m[2]!);
    if (m[1] === 'import') for (const p of names) imported.set(p.as, m[3]!);
    else for (const p of names) forwarded.set(p.as, { from: m[3]!, name: p.own });
    // The index's re-exports are taken by name, never as a whole.
    if (names.length > 0 && !(mod === 'index' && m[1] === 'export'))
      dependencies.push({ from: m[3]!, names: names.map((p) => p.own) });
  }
  // `import { a } from './x'; export { a };`
  for (const m of src.matchAll(/^export\s+\{([^}]*)\}\s*;/gm))
    for (const p of parts(m[1]!)) {
      const from = imported.get(p.own);
      if (from) forwarded.set(p.as, { from, name: p.own });
    }
  const stars = [...src.matchAll(/^export\s+\*\s+from\s+'\.\/([^']+)'/gm)].map((m) => m[1]!);
  if (mod !== 'index') for (const from of stars) dependencies.push({ from, names: null });
  for (const m of src.matchAll(
    /^import\s+(?!type\b)(?:(?:\*\s+as\s+)?\w+\s+from\s+)?'\.\/([^']+)'/gm,
  ))
    dependencies.push({ from: m[1]!, names: null });
  return { declared, forwarded, stars, dependencies };
}

function packageModules(pkg: string) {
  const name = /^@livedoc\/([\w-]+)$/.exec(pkg)?.[1];
  const dir = name ? join(repoRoot, 'packages', name, 'src') : null;
  if (!dir || !existsSync(join(dir, 'index.ts'))) return null;
  const modules = new Map<string, PackageModule>();
  const moduleOf = (mod: string) => {
    if (!modules.has(mod)) modules.set(mod, readPackageModule(dir, mod));
    return modules.get(mod)!;
  };
  // The module that defines `name` for one taking it from `mod`.
  const definer = (mod: string, name: string, seen = new Set<string>()): string | null => {
    if (seen.has(mod)) return null;
    seen.add(mod);
    const m = moduleOf(mod);
    if (m.declared.has(name)) return mod;
    const next = m.forwarded.get(name);
    if (next) return definer(next.from, next.name, seen);
    for (const from of m.stars) {
      const found = definer(from, name, seen);
      if (found) return found;
    }
    return null;
  };
  // Every module reached from those defining `names`, each module bringing in what it takes values from.
  const reachedBy = (names: readonly string[]) => {
    const seen = new Set(names.map((n) => definer('index', n)).filter((m): m is string => !!m));
    const queue = [...seen];
    while (queue.length > 0) {
      for (const dep of moduleOf(queue.pop()!).dependencies) {
        const targets =
          dep.from === 'index' && dep.names
            ? dep.names.map((n) => definer('index', n)).filter((m): m is string => !!m)
            : [dep.from];
        for (const next of targets) {
          if (seen.has(next)) continue;
          seen.add(next);
          queue.push(next);
        }
      }
    }
    return seen;
  };
  return { definer: (n: string) => definer('index', n), reachedBy };
}

// docs/specs/006-document/kinds-outside-the-canvas.md "The canvas's code": the canvas, its palette and the chrome only
// a canvas uses are one chunk, reached from the document page only through lib/canvas-code's dynamic import, so a
// document whose tabs all have a surface never downloads them.
const CANVAS_CODE_ENTRY = 'components/canvas/canvas-code-entry.ts';

describe('the canvas’s code', () => {
  const page = reachableFrom('app/document/[id]/page.tsx');
  const canvas = reachableFrom(CANVAS_CODE_ENTRY);

  it.each([
    'components/canvas/EditorCanvasHost.tsx',
    'components/canvas/EditorCanvasChrome.tsx',
    'components/canvas/Canvas.tsx',
    'components/canvas/QuickStyleHost.tsx',
    'components/chrome/ModifierHintBanner.tsx',
    'components/start/EditorStartPanels.tsx',
    'components/chrome/EditorPhotoImport.tsx',
    'components/canvas/BoardSceneNotice.tsx',
    'components/palette/EditorContextMenuHost.tsx',
    'components/dialogs/EditorElementDialogs.tsx',
  ])('%s loads with the canvas, never with the page', (module) => {
    expect(canvas.has(module)).toBe(true);
    expect(page.has(module)).toBe(false);
  });

  it('is reached through its loader', () => {
    expect(read('lib/canvas-code/canvas-code.ts')).toContain(
      "import('@/components/canvas/canvas-code-entry')",
    );
  });
});

// docs/specs/006-document/kinds-outside-the-canvas.md "The editor's state": the canvas's state mounts with the canvas's
// code, so only the canvas's code reads it (`useCanvasEditor` throws outside its provider) and no module it holds
// loads with the page. CANVAS_STATE_MODULES grows as the canvas's state leaves the document core: each module that
// left the page's first load with it (plans/0027 Slice 2: the canvas's upkeep, collaboration, board acts and edits;
// Slice 3: the keys, the tool's upkeep, search's entries, drawing, the selection's acts, the clipboard, editing, notes,
// styling, the elements' acts and the view, the board's acts, style memory and Add from Photo's entry points).
const CANVAS_STATE_MODULES: readonly string[] = [
  'app/document/[id]/useArrowConnect.ts',
  'app/document/[id]/useElementCreation.ts',
  'app/document/[id]/useLoneRootLanding.ts',
  'app/document/[id]/useSelectionEditing.ts',
  'components/palette/drawing-tile-actions.ts',
  'hooks/canvas/arrow-avoidance-apply.ts',
  'hooks/canvas/arrow-control-resolve.ts',
  'hooks/canvas/arrow-drag-apply.ts',
  'hooks/canvas/arrow-endpoint-resolve.ts',
  'hooks/canvas/arrow-repin.ts',
  'hooks/canvas/boxed-drag-resolve.ts',
  'hooks/canvas/boxed-turn-resolve.ts',
  'hooks/canvas/commit-freehand.ts',
  'hooks/canvas/context-drop-on-release.ts',
  'hooks/canvas/drag-gesture.ts',
  'hooks/canvas/editor-shortcut-keys.ts',
  'hooks/canvas/entity-relationship-on-release.ts',
  'hooks/canvas/lane-drag.ts',
  'hooks/canvas/mind-connect-on-release.ts',
  'hooks/canvas/mind-drop-on-release.ts',
  'hooks/canvas/note-insertion-drag.ts',
  'hooks/canvas/plan-card-canvas-drop.ts',
  'hooks/canvas/shape-patcher.ts',
  'hooks/canvas/shift-duplicate-swap.ts',
  'hooks/canvas/useArrowDragHandlers.ts',
  'hooks/canvas/useArrowStyleSetters.ts',
  'hooks/canvas/useAskActions.ts',
  'hooks/canvas/useBehaviourElements.ts',
  'hooks/canvas/useBoardSceneInsert.ts',
  'hooks/canvas/useBoxedDragHandlers.ts',
  'hooks/canvas/useCanvasA11y.ts',
  'hooks/canvas/useCanvasEraser.ts',
  'hooks/canvas/useCanvasKeyboardShortcuts.ts',
  'hooks/canvas/useCanvasPinchZoom.ts',
  'hooks/canvas/useCellLinkPicker.ts',
  'hooks/canvas/useChangeActions.ts',
  'hooks/canvas/useChartSetters.ts',
  'hooks/canvas/useClipboard.ts',
  'hooks/canvas/useCollabElements.ts',
  'hooks/canvas/useColorStyleSetters.ts',
  'hooks/canvas/useContextActions.ts',
  'hooks/canvas/useDataShapeSetters.ts',
  'hooks/canvas/useDesktopOnlyToolExit.ts',
  'hooks/canvas/useEditorDrag.ts',
  'hooks/canvas/useEditorNotes.ts',
  'hooks/canvas/useElementDuplication.ts',
  'hooks/canvas/useElementLinks.ts',
  'hooks/canvas/useElementSelectionActions.ts',
  'hooks/canvas/useElementStyle.ts',
  'hooks/canvas/useEntityActions.ts',
  'hooks/canvas/useEraserConfig.ts',
  'hooks/canvas/useFlowchartSetters.ts',
  'hooks/canvas/useFormatTool.ts',
  'hooks/canvas/useInkToText.ts',
  'hooks/canvas/useKeyboardAvoidance.ts',
  'hooks/canvas/useLaneActions.ts',
  'hooks/canvas/useLaserConfig.ts',
  'hooks/canvas/useLibraryShapeInsert.ts',
  'hooks/canvas/useMindMapSetters.ts',
  'hooks/canvas/useModeDefaultTool.ts',
  'hooks/canvas/useNoteActions.ts',
  'hooks/canvas/useNudgeSelection.ts',
  'hooks/canvas/usePathCommits.ts',
  'hooks/canvas/usePhotoPicker.ts',
  'hooks/canvas/usePortalSetters.ts',
  'hooks/canvas/usePruneInertSelection.ts',
  'hooks/canvas/useQuizElements.ts',
  'hooks/canvas/useReviewActions.ts',
  'hooks/canvas/useSankeySetters.ts',
  'hooks/canvas/useSequenceSetters.ts',
  'hooks/canvas/useShapeDrawing.ts',
  'hooks/canvas/useShapeStyleSetters.ts',
  'hooks/canvas/useSnapColours.ts',
  'hooks/canvas/useSnapGuideState.ts',
  'hooks/canvas/useStructureActions.ts',
  'hooks/canvas/useStyleMemory.ts',
  'hooks/canvas/useStylePreview.ts',
  'hooks/canvas/useSuggestionActions.ts',
  'hooks/canvas/useSwatchOverrides.ts',
  'hooks/canvas/useTextStyleSetters.ts',
  'hooks/canvas/useVoteReview.ts',
  'hooks/canvas/useWebComponentSetters.ts',
  'hooks/canvas/useWhiteboard.ts',
  'hooks/canvas/useWhiteboardDockPrefs.ts',
  'hooks/collab/useDragPreviewBroadcast.ts',
  'hooks/editor/useTagColourSetter.ts',
  'hooks/plan/slot-elements.ts',
  'hooks/plan/usePlanTabActions.ts',
  'hooks/plan/vote-tally.ts',
  'hooks/sheets/useSheetCsvDrop.ts',
  'hooks/ui/useValueStore.ts',
  'lib/animation-set-writes.ts',
  'lib/clipboard-payload.ts',
  'lib/dom-hit-test.ts',
  'lib/drag-geometry.ts',
  'lib/draw-mode.ts',
  'lib/drop-import-hint.ts',
  'lib/element-names.ts',
  'lib/element-telemetry.ts',
  'lib/excalidraw-paste.ts',
  'lib/ink-to-text/ink-selection.ts',
  'lib/insertion-preview.ts',
  'lib/lane-name.ts',
  'lib/lane-preview.ts',
  'lib/note-value.ts',
  'lib/paste-placement.ts',
  'lib/path-edit.ts',
  'lib/pen-presence.ts',
  'lib/pen-smoothing.ts',
  'lib/plan-board-placement.ts',
  'lib/poll-capture.ts',
  'lib/primary-selection-paste.ts',
  'lib/quick-add-placement.ts',
  'lib/recognition-preview.ts',
  'lib/reset-colours.ts',
  'lib/shape-morph.ts',
  'lib/style-memory.ts',
  'lib/style-presets.ts',
  'lib/turn-frame.ts',
  'lib/turn-readout.ts',
  'lib/whiteboard-erase.ts',
];
const CANVAS_STATE_READER = /\buseCanvasEditor\(/;
const SOURCE_DIRS = ['app', 'components', 'hooks', 'lib'];

function sourceFiles(dir: string): string[] {
  return readdirSync(join(root, dir), { withFileTypes: true }).flatMap((entry) => {
    const path = `${dir}/${entry.name}`;
    if (entry.isDirectory()) return sourceFiles(path);
    return /\.tsx?$/.test(entry.name) && !/\.(test|spec)\.tsx?$/.test(entry.name) ? [path] : [];
  });
}

describe('the canvas’s state', () => {
  const page = reachableFrom('app/document/[id]/page.tsx');
  const canvas = reachableFrom(CANVAS_CODE_ENTRY);
  const readers = SOURCE_DIRS.flatMap(sourceFiles).filter(
    (file) => !file.startsWith('components/canvas/state/') && CANVAS_STATE_READER.test(read(file)),
  );

  it('is read by the canvas’s code', () => {
    expect(readers).toContain('components/canvas/EditorCanvasHost.tsx');
  });

  it('is read only by the canvas’s code, never by a module that loads with the page', () => {
    expect(readers.filter((file) => !canvas.has(file) || page.has(file))).toEqual([]);
  });

  it('holds no module that loads with the page', () => {
    expect(page.has('components/canvas/state/canvas-state-context.ts')).toBe(false);
    expect(page.has('components/canvas/state/CanvasStateProvider.tsx')).toBe(false);
    expect(CANVAS_STATE_MODULES.filter((module) => page.has(module))).toEqual([]);
  });

  // Nothing outside the canvas reaches the canvas state's acts (director, 2026-11-30): no core or surface module (the
  // shortcuts, the search and command palette, a surface's menus and panels, split view's other pane, the room's
  // handlers) imports a module the canvas's state holds, statically or on demand.
  it('holds modules only the canvas imports', () => {
    const held = new Set(CANVAS_STATE_MODULES);
    // Every import a module makes of another, on demand too; `import('…').Type` is a type and loads nothing.
    const anyImports = (src: string) => [
      ...staticImports(src),
      ...reExports(src),
      ...[...src.matchAll(/import\(\s*'([^']+)'\s*\)(?!\.[A-Z])/g)].map((m) => m[1]!),
    ];
    // What the page reaches, now or on demand, other than through the canvas's code.
    const pageReach = new Set<string>(['app/document/[id]/page.tsx']);
    const queue = [...pageReach];
    while (queue.length > 0) {
      const file = queue.pop()!;
      for (const specifier of anyImports(read(file))) {
        const next = resolveLocal(join(root, file), specifier);
        if (!next || pageReach.has(next) || next === CANVAS_CODE_ENTRY) continue;
        pageReach.add(next);
        queue.push(next);
      }
    }
    const outside = SOURCE_DIRS.flatMap(sourceFiles)
      .filter((file) => pageReach.has(file) && !held.has(file))
      .flatMap((file) =>
        anyImports(read(file))
          .map((specifier) => resolveLocal(join(root, file), specifier))
          .filter((module): module is string => module !== null && held.has(module))
          .map((module) => `${file} -> ${module}`),
      );
    expect(outside).toEqual([]);
  });
});

describe('the element kind families', () => {
  const familiesDir = 'lib/element-kinds/families';
  const families = readdirSync(join(root, familiesDir)).filter((f) => f.endsWith('.ts'));
  // The page and the canvas's code (its own chunk, loaded with every canvas): a family reaches neither statically.
  const firstLoad = new Set([
    ...reachableFrom('app/document/[id]/page.tsx'),
    ...reachableFrom(CANVAS_CODE_ENTRY),
  ]);

  it('reach the page only through the registry', () => {
    expect(families.length).toBeGreaterThan(0);
    // The walk reaches the board's faces, so a family face imported beside them would be found.
    expect(firstLoad.has('components/canvas/ElementFaceRouter.tsx')).toBe(true);
  });

  it.each(families)('%s is not reachable from the first load', (family) => {
    const entry = `${familiesDir}/${family}`;
    const local = reExports(read(entry)).filter((s) => !isPackage(s));
    const faces = local.map((s) => resolveLocal(join(root, entry), s)!);
    expect(faces.every(Boolean)).toBe(true);
    expect(faces.filter((face) => firstLoad.has(face))).toEqual([]);
  });

  // A family's model parts come from a package (the family's entry re-exports them): no file of the first load
  // imports one of them from that package itself.
  it.each(families)('%s’s model parts are not imported by the first load', (family) => {
    const parts = packageReExports(read(`${familiesDir}/${family}`));
    const imported = [...firstLoad].flatMap((file) =>
      packageImports(read(file))
        .filter(({ from, name }) => parts.some((p) => p.from === from && p.name === name))
        .map(({ name }) => `${file}: ${name}`),
    );
    expect(imported).toEqual([]);
  });

  // Nor through the package: no module the first load takes a value from imports, in turn, a module that defines one
  // of them (a model part split from its wire, as sankey-wire.ts from sankey-model.ts, stays split).
  it.each(families)('%s’s model modules are not reached through their package', (family) => {
    const parts = packageReExports(read(`${familiesDir}/${family}`));
    for (const pkg of new Set(parts.map((p) => p.from))) {
      const modules = packageModules(pkg);
      if (!modules) continue;
      const own = parts.filter((p) => p.from === pkg).map((p) => modules.definer(p.name));
      expect(own.every(Boolean)).toBe(true);
      const taken = [...firstLoad].flatMap((file) =>
        packageImports(read(file))
          .filter(({ from }) => from === pkg)
          .map(({ name }) => name),
      );
      const reached = modules.reachedBy(taken);
      expect(own.filter((m) => reached.has(m!))).toEqual([]);
    }
  });
});

// Plan's state is a part loaded on demand (docs/specs/006-document/kinds-outside-the-canvas.md "The Plan part"): the
// page reaches its host only through the store's on-demand import, so a document without Plan never loads it.
describe('the Plan part', () => {
  const page = reachableFrom('app/document/[id]/page.tsx');

  // The modules of the items and forms packages the page may still reach, each a leaf of its own (plans/0027 Slice 4,
  // phase f): everything else of Plan's loads with the part, a This Browser document or the act that needs it.
  const ITEMS_KEPT: Record<string, string> = {
    limits: 'bounds and id patterns: a tab name, a form and the api check them',
    person:
      'this person as items and sheets name them (useItemPerson): a spreadsheet needs it without Plan',
    sha256: 'the one-way hash person.ts and a Q&A board take',
    slug: 'the slug of an element reference (element-refs in the document package)',
    'item-types':
      'the default card types a card slide draws while the Plan part is out (PresentationHost)',
    'collecting-board': 'whether the document has an Actions board: the part loads for it',
  };
  const FORMS_KEPT: Record<string, string> = {
    read: 'a Form tab renamed or duplicated takes the name as its heading (lib/form-tab)',
    model: 'the form shapes read.ts reads',
    limits: 'the heading bound',
  };
  const taken = (pkg: string, files: Iterable<string>, readFile: (f: string) => string) =>
    [...files].flatMap((file) =>
      packageImports(readFile(file))
        .filter(({ from }) => from === pkg)
        .map(({ name }) => name),
    );

  it('reaches only the leaves of the forms package it keeps', () => {
    const forms = packageModules('@livedoc/forms')!;
    const reached = forms.reachedBy(taken('@livedoc/forms', page, read));
    expect([...reached].filter((m) => !(m in FORMS_KEPT))).toEqual([]);
  });

  // The modules of the document package the page reaches that still take Plan's code from the items package: its
  // element validator (a Plan board's set-up, a card's item id), its shape factory (a board's preset) and a board's
  // patch as an element delta applies it (its set-up read). Cut with the document package's canvas-only modules in
  // plans/0027 Slice 5, which empties this list.
  const DOCUMENT_ITEMS_AWAITING_SLICE_5: readonly string[] = [
    'validate-shape',
    'shape-factory',
    'plan-board-patch',
  ];
  const documentDir = join(repoRoot, 'packages', 'document', 'src');
  const readDocument = (m: string) => readFileSync(join(documentDir, `${m}.ts`), 'utf8');

  it('reaches only the leaves of the items package it keeps, through the forms and document packages too', () => {
    const forms = packageModules('@livedoc/forms')!;
    const formsDir = join(repoRoot, 'packages', 'forms', 'src');
    const viaForms = taken(
      '@livedoc/items',
      forms.reachedBy(taken('@livedoc/forms', page, read)),
      (m) => readFileSync(join(formsDir, `${m}.ts`), 'utf8'),
    );
    // The document package passes some of the items package's names on from its index.
    const takenFromDocument = taken('@livedoc/document', page, read);
    const passedOn = packageReExports(readDocument('index'))
      .filter(({ from, name }) => from === '@livedoc/items' && takenFromDocument.includes(name))
      .map(({ name }) => name);
    const documentModules = [...packageModules('@livedoc/document')!.reachedBy(takenFromDocument)];
    const viaDocument = taken(
      '@livedoc/items',
      documentModules.filter((m) => !DOCUMENT_ITEMS_AWAITING_SLICE_5.includes(m)),
      readDocument,
    );
    const items = packageModules('@livedoc/items')!;
    const reached = items.reachedBy([
      ...taken('@livedoc/items', page, read),
      ...viaForms,
      ...viaDocument,
      ...passedOn,
    ]);
    expect([...reached].filter((m) => !(m in ITEMS_KEPT))).toEqual([]);
  });

  it('names only document modules the page still reaches as awaiting Slice 5', () => {
    const documentModules = new Set(
      packageModules('@livedoc/document')!.reachedBy(taken('@livedoc/document', page, read)),
    );
    const takingItems = [...documentModules].filter(
      (m) => taken('@livedoc/items', [m], readDocument).length > 0,
    );
    expect(DOCUMENT_ITEMS_AWAITING_SLICE_5.filter((m) => !documentModules.has(m))).toEqual([]);
    expect(DOCUMENT_ITEMS_AWAITING_SLICE_5.every((m) => takingItems.includes(m))).toBe(true);
  });

  it('is imported on demand by its store', () => {
    expect(read('hooks/plan-part/plan-part-store.ts')).toContain(
      "import('@/components/plan/part/PlanPartHost')",
    );
  });

  // The host, and the hooks that moved into it (plans/0027 Slice 4): only the part runs them.
  it.each([
    'components/plan/part/PlanPartHost.tsx',
    'components/plan/part/usePlanPart.ts',
    'hooks/plan/usePlanItems.ts',
    'hooks/plan/useItemTypes.ts',
    'hooks/plan/usePlanPresence.ts',
    'hooks/plan/usePlanSlice.ts',
    'hooks/plan/useLinkedActionCards.ts',
    'hooks/plan/usePresetCardTypes.ts',
    'hooks/plan/useTeamPeople.ts',
    'hooks/forms/useFormActions.ts',
    'hooks/forms/useStarterSpreadsheet.ts',
    'hooks/plan/usePlanTabSweep.ts',
    'hooks/plan/useMergeDuplicateStatuses.ts',
    'hooks/plan/usePlanTabConversion.ts',
    'hooks/plan/usePlanTourLeftovers.ts',
    'hooks/plan/useBoardDeleteGuard.ts',
    'hooks/plan/usePlanTabImport.ts',
  ])('keeps %s out of the page’s first load', (module) => {
    expect(page.has('hooks/plan-part/plan-part-store.ts')).toBe(true);
    expect(page.has(module)).toBe(false);
  });
});

// docs/specs/006-document/kinds-outside-the-canvas.md "The editor's state": the document package's modules only the
// canvas runs load with the canvas's code (plans/0027 Slice 5). Each pattern names a family and the act that needs it.
describe('the document package', () => {
  const page = reachableFrom('app/document/[id]/page.tsx');
  const CANVAS_ONLY_DOCUMENT_MODULES: Record<string, RegExp> = {
    'growth and the chart settle':
      /^(auto-layout|flowchart-(layout|grow|settle|spread)$|lane-gutter$)/,
  };
  const takenFromDocument = [...page].flatMap((file) =>
    [...packageImports(read(file)), ...packageReExports(read(file))]
      .filter(({ from }) => from === '@livedoc/document')
      .map(({ name }) => name),
  );
  const reached = [...packageModules('@livedoc/document')!.reachedBy(takenFromDocument)];

  it.each(Object.entries(CANVAS_ONLY_DOCUMENT_MODULES))(
    'keeps the modules of %s out of the page’s first load',
    (_family, modules) => {
      expect(reached.length).toBeGreaterThan(0);
      expect(reached.filter((m) => modules.test(m))).toEqual([]);
    },
  );
});

describe('the document core', () => {
  // The core reads none of the Plan part's values while rendering (plans/0027 Slice 4): its acts reach the part when
  // they run, so a change in the part never re-renders the core.
  it('subscribes to nothing of the Plan part', () => {
    expect(read('app/document/[id]/useEditorState.ts')).not.toMatch(/usePlanState(Field)?\(/);
  });

  // The core's own hooks (history, item undo, document actions, the tool, the view, the tab's canvas, the photo draft)
  // live in hooks/editor; hooks/canvas is the canvas's, run by the canvas state (plans/0027 Slice 3), so a canvas hook
  // added to the core fails here.
  it('runs no canvas hook', () => {
    const fromCanvas = importsOf('app/document/[id]/useEditorState.ts').filter((module) =>
      module.startsWith('@/hooks/canvas/'),
    );
    expect(fromCanvas).toEqual([]);
  });
});
