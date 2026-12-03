// The engine's types (docs/specs/024-agents/edit-operations.md "Interfaces and
// contracts"). The answer's wire shapes (result lines, warnings, rejections) live in
// @livedoc/api-schema, where the changeset response carries them.

import type { EditRejection, EditWarning, JsonValue, ResultLine } from '@livedoc/api-schema';
import type {
  BackgroundPattern,
  ElementId,
  ElementOp,
  EsSuggestionSide,
  Finish,
  GraphInput,
  Tab,
  EditorMode,
  ThemeDefinition,
} from '@livedoc/document';
import type { PlacementRelation } from './vocabulary';
import type { DashboardSpec } from '@livedoc/templates';

// A ref, a quoted label, or `key:value` terms joined by spaces, all of which must match.
export type Selector = string;

// A field's value in the JSON form; `null` unsets the field.
export type FieldValue = JsonValue;
export type Fields = Readonly<Record<string, FieldValue>>;

// Where `add` and `move` put an element: beside, after, inside or aligned with a reference, or at a
// point relative to the content origin.
// `within` (a frame or lane, from `inside:<frame> right-of:<x>`) says the reference must be inside it; `alignTo`
// (from `below:<frame> align:<x>`) centres the placed box on x across the side.
export type Placement =
  | { rel: PlacementRelation; ref: Selector; gap?: number; within?: Selector; alignTo?: Selector }
  | { rel: 'at'; x: number; y: number };

// `add` with a whole raw element, as the MCP's `ops` mode sends: taken as given, its geometry kept.
export type AddElementOperation = { op: 'add'; element: Readonly<Record<string, unknown>> };

// `add <kind> [id=] key=value… [<placement>]`.
export type AddKindOperation = {
  op: 'add';
  kind: string;
  id?: string;
  fields?: Fields;
  place?: Placement;
};

export type AddOperation = AddElementOperation | AddKindOperation;

export type SetOperation = { op: 'set'; target: Selector; fields: Fields; all?: true };

// `suggested` removes what is suggested on the target (a note's changes, a context's names) and keeps the target.
export type RmOperation = {
  op: 'rm';
  target: Selector;
  all?: true;
  keepArrows?: true;
  suggested?: true;
};

export type MoveOperation = { op: 'move'; target: Selector; all?: true } & (
  { place: Placement } | { by: [number, number] }
);

export type ConnectOperation = {
  op: 'connect';
  from: Selector;
  to: Selector;
  id?: string;
  fields?: Fields;
  again?: true;
};

// One end, or both at once (a reversal never passes through a self-loop).
export type RewireOperation = { op: 'rewire'; target: Selector } & (
  { from: Selector; to?: Selector } | { from?: undefined; to: Selector }
);

export type InsertOperation = {
  op: 'insert';
  kind: string;
  id?: string;
  fields?: Fields;
  between: [Selector, Selector];
};

// At most one of `absorb` and `makeRoom`.
export type WrapOperation = {
  op: 'wrap';
  targets: Selector[];
  in: 'frame' | 'lane';
  id?: string;
  fields?: Fields;
  tidy?: true;
  absorb?: true;
  makeRoom?: true;
};

export type UnwrapOperation = { op: 'unwrap'; target: Selector };

export type OrderOperation = { op: 'order'; target: Selector } & (
  { to: 'front' | 'back' } | { above: Selector } | { below: Selector }
);

export type LayoutOperation = {
  op: 'layout';
  target: Selector;
  style?: 'flow' | 'tree' | 'mindmap';
  direction?: 'down' | 'right';
};

export type TestOperation = { op: 'test'; target: Selector; fields: Fields };

// `suggest <kind> "<words>" before|after|above|below=<note> [reason=…] [gap=…] [id=<id>]`: a note proposed for an Event
// Storming board (docs/specs/021-event-storming/suggestions.md).
export type SuggestOperation = {
  op: 'suggest';
  kind: string;
  words: string;
  anchor: Selector;
  side: EsSuggestionSide;
  reason?: string;
  gap?: string;
  id?: string;
};

// `suggest-context "<name>" <note>… [reason=…] [id=<id>]`: a candidate context proposed round some workshop notes
// (docs/specs/021-event-storming/candidate-contexts.md "How an agent suggests one").
export type SuggestContextOperation = {
  op: 'suggest-context';
  name: string;
  notes: Selector[];
  reason?: string;
  id?: string;
};

// Suggested changes to what is already on an Event Storming board (docs/specs/021-event-storming/
// suggested-changes.md): another name for a candidate context (or one name for several merged), and a change to a
// workshop note. Nothing on the board changes until a person accepts one.
// `suggest-name "<name>" <context>… [reason=…]`
export type SuggestNameOperation = {
  op: 'suggest-name';
  name: string;
  contexts: Selector[];
  reason?: string;
};
// `suggest-reword <note> "<words>" [term="<old>" to="<new>"] [reason=…]`
export type SuggestRewordOperation = {
  op: 'suggest-reword';
  note: Selector;
  words: string;
  term?: string;
  to?: string;
  reason?: string;
};
// `suggest-kind <note> <kind> [reason=…]`
export type SuggestKindOperation = {
  op: 'suggest-kind';
  note: Selector;
  kind: string;
  reason?: string;
};
// `suggest-split <note> "<words>" "<words>"… [reason=…]`
export type SuggestSplitOperation = {
  op: 'suggest-split';
  note: Selector;
  parts: string[];
  reason?: string;
};
// `suggest-remove <note> [reason=…]`
export type SuggestRemoveOperation = { op: 'suggest-remove'; note: Selector; reason?: string };
export type SuggestChangeOperation =
  SuggestRewordOperation | SuggestKindOperation | SuggestSplitOperation | SuggestRemoveOperation;

// `suggest-lane "<name>" [lanes=<n>,…] [kind=<kind>,…] [context=<context>,…] [<note>…] [reason=…]`: one lane of a lane
// plan (docs/specs/021-event-storming/lane-plans.md "How an agent suggests one"); the lines of one changeset, top to
// bottom, make one plan.
export type SuggestLaneOperation = {
  op: 'suggest-lane';
  name: string;
  // Lanes by the number the storm view prints for them.
  lanes?: number[];
  kinds?: string[];
  contexts?: Selector[];
  notes?: Selector[];
  reason?: string;
};

// `arrange`: the board laid out afresh along the timeline (docs/specs/021-event-storming/arrange.md).
export type ArrangeOperation = { op: 'arrange' };

// The notes read off several photos of one wall, in wall order (docs/specs/021-event-storming/event-storming.md
// Phase 11): each note's box in its photo's pixels. JSON form only.
export type WallNoteInput = {
  kind?: string;
  words?: string;
  x: number;
  y: number;
  w: number;
  h: number;
};
export type WallPhotoInput = { width: number; height: number; notes: WallNoteInput[] };
export type WallOperation = { op: 'wall'; photos: WallPhotoInput[] };

export type EditOperation =
  | AddOperation
  | SetOperation
  | RmOperation
  | MoveOperation
  | ConnectOperation
  | RewireOperation
  | InsertOperation
  | WrapOperation
  | UnwrapOperation
  | OrderOperation
  | LayoutOperation
  | TestOperation
  | SuggestOperation
  | SuggestContextOperation
  | SuggestNameOperation
  | SuggestChangeOperation
  | SuggestLaneOperation
  | ArrangeOperation
  | WallOperation;

export type ParseOutcome = { operations: EditOperation[] } | { errors: EditRejection[] };

export type EditLog = (
  fingerprint: string,
  fields: Readonly<Record<string, string | number | boolean>>,
) => void;

export type ApplyOptions = {
  // The owner's selection; null: the room was not read.
  selected?: readonly ElementId[] | null;
  // The tab's theme resolved by the caller (custom themes included).
  theme?: ThemeDefinition;
  // Ids no slug can name; default crypto.randomUUID.
  makeId?: () => string;
  // The agent's name as its presence shows it, recorded on a suggestion as `by`.
  agentName?: string;
  log?: EditLog;
};

// `themeId` names a created tab's theme by id (custom themes included); it wins over `theme`.
export type ReplaceOptions = ApplyOptions & {
  tabId: string;
  name: string;
  themeId?: string;
  // The new tab's finish (docs/specs/008-canvas/finish.md); only a replace that creates the tab sets one.
  finish?: Finish;
  // A new tab of elements made a Board or Sheet tab (a form's responses, docs/specs/030-forms/forms.md "Agents").
  kind?: 'board' | 'sheet';
  // The mode and paper of a tab the replace creates (a reMarkable page opens in Sketch on plain paper); an existing tab
  // keeps its own.
  opensIn?: EditorMode;
  backgroundPattern?: BackgroundPattern;
};

export type ReplaceBody =
  | { graph: GraphInput }
  | { mermaid: string }
  | { template: string }
  // A new Dashboard tab (docs/specs/026-plan/plan-agents.md "Making a dashboard"); never onto an existing tab.
  | { dashboard: DashboardSpec }
  // A new Form tab's form whole (docs/specs/030-forms/forms.md "Agents"); an existing form changes through its route.
  | { form: unknown }
  // `layer` scopes the replace to that layer's elements (docs/specs/024-agents/agent-changesets.md).
  | { elements: unknown[]; layout?: 'auto' | 'preserve'; layer?: string };

export type ApplySuccess = {
  tab: Tab;
  results: ResultLine[];
  elementOps: ElementOp[];
  inverse: ElementOp[];
  warnings: EditWarning[];
  targets: ElementId[];
  createdIds: ElementId[];
};

export type ApplyRejection = { errors: EditRejection[] };

// Discriminated by `'errors' in outcome`.
export type ApplyOutcome = ApplySuccess | ApplyRejection;

// The last line of a changeset's answer, composed by the api or the CLI from what only they know.
export type ResultFooter =
  | { dryRun: true; rev: number; lint: string }
  | {
      dryRun: false;
      previousRev: number;
      rev: number;
      rebasedOver: number;
      changesetId: string;
      // The document the changeset belongs to: the revert command names it (CLI26).
      documentId: string;
      lint: string;
    };
