// `applyReplace` (docs/specs/024-agents/edit-operations.md): the other changeset
// body, a whole tab from a graph, Mermaid, a template, a dashboard, a form or raw elements, built exactly as the MCP's
// `update_document` replace and `add_tab` build it, and answered with the same outcome as operations.
// An existing tab keeps every tab field and swaps its elements (no theme repaint, EO41); a new tab is
// built whole.

import type { EditRejection } from '@livedoc/api-schema';
import {
  buildGraphTab,
  buildTab,
  coerceShapeKind,
  contentOrigin,
  diffToElementOps,
  elementValidationIssue,
  getBuiltInTheme,
  invertElementOps,
  isValidTab,
  landWorkshopArrivals,
  normaliseElements,
  resolveGraphInput,
  planOnlyAddedOutsidePlan,
  tabKindOf,
  tabTakesPlanOnly,
  type Element,
  type ElementId,
  type GraphInput,
  type Tab,
} from '@livedoc/document';
import {
  buildDashboardTab,
  buildTemplateTab,
  closestTemplatesHint,
  isSpreadsheetTemplateKind,
  isTemplateKind,
  resolveTemplate,
  validTemplateKinds,
} from '@livedoc/templates';
import { readForm, type FormDefinition } from '@livedoc/forms';
import { dashboardSpecIssue } from './dashboard-body';
import { tabRejection } from './finalise';
import { graphBodyIssue } from './graph-body';
import {
  invalidResult,
  layerLocked,
  planOnlyOutsidePlan,
  spreadsheetTemplateOutsidePlan,
  tabLocked,
} from './rejections';
import { addedLine, lineNaming, removedLine } from './results';
import { layerRefusable, newTabOnLayer, replaceLayerElements, scopeLayer } from './replace-layer';
import type { ApplyOutcome, EditLog, ReplaceBody, ReplaceOptions } from './types';
import type { DashboardSpec } from '@livedoc/templates';

type Source = 'graph' | 'mermaid' | 'template' | 'dashboard' | 'form' | 'elements';
const SOURCES: readonly Source[] = [
  'graph',
  'mermaid',
  'template',
  'dashboard',
  'form',
  'elements',
];

// What one source builds: the new elements, and for a tab that does not exist yet, the whole tab.
// `newOnly`: the source makes a tab of its own kind (a Dashboard): a new tab, or that kind's own tab rebuilt.
// `formOnly`: a new Form tab (docs/specs/030-forms/forms.md); an existing one's form changes through its form
// route.
type Built =
  | {
      elements: Element[];
      tab: (tabId: string, name: string) => Tab;
      newOnly?: true;
      formOnly?: true;
    }
  | EditRejection;

// A new Form tab holding `form`, named by its heading (the tab and its form share one name), always in Plan.
function formTab(tabId: string, form: FormDefinition, themeId: string | undefined): Tab {
  return {
    id: tabId,
    name: form.heading,
    elements: [],
    defaultTextSize: 'sm',
    kind: 'form',
    opensIn: 'plan',
    form,
    ...(themeId ? { theme: themeId } : {}),
  };
}

const invalidBody = (detail: string, hint?: string): EditRejection => ({
  code: 'invalid_value',
  details: [detail],
  ...(hint ? { hint } : {}),
});

// The elements a replace writes onto an existing tab are built exactly as a new tab's are, themed included: a
// graph's tones and a template's presets are colour presets the theme resolves, and an existing tab took them
// unresolved, so a replace drew every toned node plain.
function fromGraph(graph: GraphInput, themeId: string | undefined): Built {
  const tab = (tabId: string, name: string) => buildGraphTab(tabId, name, graph, themeId);
  return { elements: tab('graph', 'graph').elements, tab };
}

function fromElements(
  raw: unknown,
  layout: 'auto' | 'preserve' | undefined,
  themeId: string | undefined,
  kept: ReadonlySet<string>,
): Built {
  if (!Array.isArray(raw)) return invalidBody('elements: expected an array of elements');
  // Elements the tab already holds keep their own look; only new ones take a raw element's defaults.
  const normalised = normaliseElements(raw, { kept }) as unknown[];
  for (const el of normalised) {
    const issue = elementValidationIssue(el);
    if (issue) {
      const subject = el as { id?: unknown; type?: unknown; shape?: unknown };
      const ref = typeof subject.id === 'string' && subject.id !== '' ? subject.id : 'an element';
      return invalidResult(ref, typeof subject.type === 'string' ? subject.type : undefined, issue);
    }
  }
  const valid = normalised as Element[];
  const coerced = valid.map((el) =>
    el.type === 'shape' ? { ...el, shape: coerceShapeKind(el.shape) } : el,
  );
  return {
    elements: buildTab('elements', 'elements', coerced, layout, themeId).elements,
    tab: (tabId, name) => buildTab(tabId, name, valid, layout, themeId),
  };
}

function build(
  body: ReplaceBody,
  source: Source,
  themeId: string | undefined,
  // The ids the tab already holds.
  kept: ReadonlySet<string> = new Set(),
): Built {
  switch (source) {
    case 'graph': {
      const { graph } = body as { graph: unknown };
      const issue = graphBodyIssue(graph);
      return issue ? invalidBody(issue) : fromGraph(graph as GraphInput, themeId);
    }
    case 'mermaid': {
      const { mermaid } = body as { mermaid: unknown };
      if (typeof mermaid !== 'string') return invalidBody('mermaid: expected a string');
      const resolved = resolveGraphInput({ mermaid });
      return resolved.graph
        ? fromGraph(resolved.graph, themeId)
        : { code: 'parse_error', details: [resolved.error!] };
    }
    case 'template': {
      const { template } = body as { template: unknown };
      const kind = typeof template === 'string' ? resolveTemplate(template) : null;
      if (!kind)
        return invalidBody(
          `template=${JSON.stringify(template)}: ${typeof template === 'string' && isTemplateKind(template) ? 'made in the editor only' : 'not a template'}`,
          `${typeof template === 'string' ? closestTemplatesHint(template) : ''}templates: ${validTemplateKinds()}`,
        );
      const tabOf = (tabId: string, name: string) => buildTemplateTab(tabId, name, kind, themeId);
      return { elements: tabOf('template', 'template').elements, tab: tabOf };
    }
    case 'dashboard': {
      const { dashboard } = body as { dashboard: unknown };
      const issue = dashboardSpecIssue(dashboard);
      if (issue) return invalidBody(issue);
      const tabOf = (tabId: string, name: string) =>
        buildDashboardTab(tabId, name, dashboard as DashboardSpec, themeId).tab;
      return { elements: [], tab: tabOf, newOnly: true };
    }
    case 'form': {
      const form = readForm((body as { form: unknown }).form);
      if (!form) return invalidBody('form: not a form (a heading and sections of questions)');
      return { elements: [], tab: (tabId) => formTab(tabId, form, themeId), formOnly: true };
    }
    case 'elements': {
      const { elements, layout } = body as { elements: unknown; layout?: 'auto' | 'preserve' };
      return fromElements(elements, layout, themeId, kept);
    }
  }
}

function sourceOf(body: ReplaceBody): Source | EditRejection {
  const given = SOURCES.filter((source) => source in body);
  return given.length === 1
    ? given[0]!
    : invalidBody(`replace takes exactly one of ${SOURCES.join(', ')}`);
}

const isBuiltInTheme = (id: string) => getBuiltInTheme(id).id === id;

function nextTab(
  tab: Tab | null,
  built: Exclude<Built, EditRejection>,
  options: ReplaceOptions,
): Tab {
  if (!tab) {
    const made = built.tab(options.tabId, options.name);
    const kinded: Tab = options.kind ? { ...made, kind: options.kind, opensIn: 'plan' } : made;
    return {
      ...kinded,
      ...(options.finish ? { finish: options.finish } : {}),
      ...(options.opensIn ? { opensIn: options.opensIn } : {}),
      ...(options.backgroundPattern ? { backgroundPattern: options.backgroundPattern } : {}),
    };
  }
  if (built.newOnly) {
    // A Dashboard tab rebuilt: its views and layout anew, everything else about the tab kept.
    const made = built.tab(tab.id, tab.name);
    return { ...tab, elements: made.elements, dashboard: made.dashboard };
  }
  return { ...tab, elements: landWorkshopArrivals(tab, built.elements, 'replace') };
}

// Whether the replace lands a spreadsheet template (a retired kind resolved to its replacement).
function isSpreadsheetReplace(body: ReplaceBody): boolean {
  const { template } = body as { template?: unknown };
  return typeof template === 'string' && isSpreadsheetTemplateKind(resolveTemplate(template));
}

export function applyReplace(
  tab: Tab | null,
  body: ReplaceBody,
  options: ReplaceOptions,
): ApplyOutcome {
  const log: EditLog = options.log ?? (() => {});
  const refuse = (rejection: EditRejection): ApplyOutcome => {
    log('[edit-ops] rejected', { code: rejection.code, operation: 0, op: 'replace' });
    return { errors: [rejection] };
  };
  if (tab?.locked) {
    log('[edit-ops] locked', { operation: 0, op: 'replace', scope: 'tab' });
    return refuse(tabLocked());
  }
  const source = sourceOf(body);
  if (typeof source !== 'string') return refuse(source);
  const themeId = options.themeId ?? options.theme?.id ?? tab?.theme;
  if (themeId !== undefined && !isBuiltInTheme(themeId)) log('[edit-ops] theme-fallback', {});
  const built = build(body, source, themeId, new Set(tab?.elements.map((el) => el.id) ?? []));
  if ('code' in built) return refuse(built);
  // A spreadsheet template makes a spreadsheet its caller links from the tab (docs/specs/029-sheets/templates.md "On a
  // tab"): an existing tab takes it only in Plan, as a board template.
  if (tab && isSpreadsheetReplace(body) && !tabTakesPlanOnly(tab))
    return refuse(spreadsheetTemplateOutsidePlan());
  // A Dashboard is rebuilt in place on a Dashboard tab (its id, name and theme kept); onto any other tab it is refused.
  if (tab && built.newOnly && tabKindOf(tab) !== 'dashboard')
    return refuse(
      invalidBody(
        'dashboard: only a Dashboard tab is rebuilt as one',
        'add a new Dashboard with add_tab, or in create_document',
      ),
    );
  // A changeset writes and relays elements, so a form lands as a new tab; a Form tab's form changes through its route.
  if (tab && built.formOnly)
    return refuse(
      invalidBody(
        'form: a changeset makes a new Form tab; an existing form changes through its form route',
        'change it with change_form',
      ),
    );
  // A replace scoped to one layer (docs/specs/024-agents/agent-changesets.md): only that layer's elements, whose
  // fingerprints alone the base check then counts.
  const layerName = 'layer' in body ? body.layer : undefined;
  let next: Tab;
  let targets: ElementId[] = [];
  let layer: 'found' | 'made' | undefined;
  if (layerName === undefined) {
    next = nextTab(tab, built, options);
  } else {
    const scope = scopeLayer(tab?.layers, layerName, options.makeId ?? (() => crypto.randomUUID()));
    if (tab && layerRefusable(scope)) return refuse(layerLocked(layerName));
    layer = scope.made ? 'made' : 'found';
    if (tab) ({ tab: next, targets } = replaceLayerElements(tab, built.elements, scope));
    else next = newTabOnLayer(nextTab(null, built, options), scope);
  }
  if (!isValidTab(next)) return refuse(tabRejection(next));
  const offPlan = planOnlyAddedOutsidePlan(tab?.elements ?? [], next);
  if (offPlan.length) return refuse(planOnlyOutsidePlan(offPlan));
  log('[edit-ops] replace', {
    source,
    elements: next.elements.length,
    ...(layer ? { layer } : {}),
  });
  const before = tab?.elements ?? [];
  const elementOps = diffToElementOps(before, next.elements);
  const kept = new Set(next.elements.map((el) => el.id));
  const had = new Set(before.map((el) => el.id));
  const createdIds = next.elements.filter((el) => !had.has(el.id)).map((el) => el.id);
  // Refs as the next tab prints them; the origin the reader of the old tab had, or the new one's.
  const naming = lineNaming(before, next.elements, contentOrigin(tab ? before : next.elements));
  return {
    tab: next,
    results: [
      ...next.elements.filter((el) => !had.has(el.id)).map((el) => addedLine(el, naming)),
      ...before.filter((el) => !kept.has(el.id)).map((el) => removedLine(el, naming)),
    ],
    elementOps,
    inverse: invertElementOps(before, elementOps),
    warnings: [],
    targets,
    createdIds,
  };
}
