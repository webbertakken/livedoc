# Document structure

A document is the top-level artifact users create. It is not a single canvas — it is a **collection of tabs**, each its own canvas, with **links between elements across tabs**.

## Hierarchy

```
Document
 ├─ Tab 1
 │   ├─ Element (node)
 │   ├─ Element (node)
 │   └─ Element (edge)
 ├─ Tab 2
 │   └─ Element (node)
 └─ ...
```

- A document has **one or more tabs**. New documents start with a single empty tab.
- Each tab has its own independent canvas — elements, layout, theme, background pattern, optional lock state.
- Tabs are **ordered**; users can drag-reorder them in the tab list.
- A tab has a name (default `"Tab 1"`, `"Tab 2"`, etc.) and is renameable.
- **Auto-rename on first edit.** While a tab still has its default name (matching `^Tab \d+$`), editing the label of its first element renames the tab to that label. The rename only fires once: as soon as the tab name diverges from the default pattern (auto-rename or manual rename), subsequent label edits leave the tab name alone. This mirrors the document-name auto-fill from the default `Untitled document`.
- **Naming the document names its first tab.** Renaming the document in the editor (its name in the document
  group) also renames the first tab to the new name while that tab still has its default name (`^Tab \d+$`).
  - Only the first tab, so two tabs never share the name; a tab named by a person, a template or the auto-rename keeps
    its name.
  - It happens once: the tab then has a name of its own, so a later rename of the document leaves it alone.
  - A rename that clears the name, or leaves it as it was, names no tab.
  - The tab's rename is an ordinary tab rename (`renameTab`): one commit, synced to collaborators, and undoable, and
    the tab's boards and Sheets follow it as they follow any rename. The document's name is not in the undo history,
    so Undo takes back the tab's name alone.
  - The rule is `tabNamedByDocument` (`@livedoc/document`).

## Cross-tab links

Any element on any canvas can **link to** something on another tab:

- A link can target **a tab** (open that tab when clicked).
- A link can target **a specific element on another tab** (open that tab and focus/scroll-to that element).
- A link can target **another document** (`document` kind) or **an external URL** (`url` kind, opens in a new tab).

Activating a tab/element/document link is a navigation action; a `url` link opens the external address. Each linked element renders a small "Follow link" badge whose hover card names the target ([Canvas and palette](../008-canvas/canvas-and-palette.md)).

### Use cases

- **Drill-down.** A "Database" node on the Overview tab links to the "Database internals" tab — clicking it dives into detail.
- **Mindmap deep-dives.** A leaf branch on the mindmap links to its own tab for deeper structure.
- **Cross-references.** A process step links to a related decision elsewhere in the document, without duplicating the content.

## Data model

Canonical types live in **`@livedoc/document`** — that package is the source of truth for the cross-app shape (consumed by the live editor, the api worker, and any future code that handles documents). Everything is re-exported through `src/index.ts`, so consumers import from the package and never from a file inside it; the split below is for readability only and can change without touching a caller.

| File               | Holds                                                                   |
| ------------------ | ----------------------------------------------------------------------- |
| `index.ts`         | the public surface, plus the shared enums every element family draws on |
| `element-types.ts` | the boxed elements (shape, text, table, sticky, image, freehand, …)     |
| `arrow-types.ts`   | anchors, endpoints, arrowheads, `ArrowElement`                          |
| `shape-kind.ts`    | `ShapeKind`, the closed vocabulary of shapes                            |

**The vocabularies exist twice, and tests hold them together.** `Element`'s
`type` discriminants and `ShapeKind`'s members are compile-time unions, while
`validate.ts` keeps each as a runtime set (`ELEMENT_TYPES`, `SHAPE_KINDS`) so it
can gate input crossing a trust boundary — the api worker, the MCP server, the AI
panel. Nothing in the compiler makes a union and a set agree, and both drift
silently:

- A shape kind missing from `SHAPE_KINDS` is coerced to a square by
  `coerceShapeKind`. Wrong, visible, recoverable.
- An element type missing from `ELEMENT_TYPES` fails `isValidElement`, and
  `isValidTab` fails a tab if **any** element does — so the api answers
  `400 invalid tab` and the tab stops persisting at all. Add an element type,
  wire it through the editor, forget the set, and the feature works until the
  first save. `ELEMENT_TYPES` is also the list of types the MCP hands the calling
  model, so the gap is invisible to AI callers too.

`shape-kind.test.ts` and `element-type-vocabulary.test.ts` read the union members
out of the source (the members cannot be enumerated at runtime) and compare them
against the sets in both directions, each with a check that the extraction itself
still matches so the comparison can't pass vacuously. The element guard also
builds a minimal element of every type and runs it through the real validator,
because two agreeing lists still would not prove the validator handles each type.

Treat the sketch below as a high-level outline; read the package for the full field list.

```ts
type LiveDoc = {
  id: DocumentId;
  name: string;
  shareable: boolean;
  folderId: string | null;
  tabs: Tab[]; // ordered
  // …plus owner, share code, timestamps
};

type Tab = {
  id: TabId;
  name: string;
  kind?: TabKind; // 'diagram' | 'event-storming' (docs/specs/021-event-storming/event-storming.md); absent = 'diagram'
  // The tab's editor mode, the same for everyone on it, which it also opens in
  // (docs/specs/007-editor/editor-modes.md "Where the mode lives"); absent = 'diagram'. A stored kind 'whiteboard' reads as
  // kind 'diagram' with opensIn 'draw'.
  opensIn?: EditorMode; // 'diagram' | 'draw' | 'pages' | 'plan'
  // The tab's bound source (docs/specs/027-repositories/diagram-sources.md): its format and whether it may hold
  // residue; absent = not bound. The source's path lives in the repository, never here.
  source?: { format: SourceFormat; compatibility: 'relaxed' | 'strict' };
  elements: Element[];
  // …plus theme, backgroundColor/Pattern/Opacity, patternColor, locked
};

// Concrete element kinds, see packages/document for the full shape of each:
//   ShapeElement     (shape: square / circle / diamond / cylinder / parallelogram / hexagon
//                            / document / stadium / actor / cloud / browser / monitor / laptop
//                            / phone / tablet)
//   TextElement      (optionally sizing: 'fit' | 'wrap', how the box hugs its text, absent = a
//                     fixed box, docs/specs/007-editor/editor-modes.md "A text box's sizing"; and
//                     textScale, the Shift-resize scale. A stored autoWidth: true reads as 'fit')
//   StickyElement    (optionally esKind — the event-storming note kind, docs/specs/021-event-storming/event-storming.md)
//   ImageElement     (boxed, references an R2-stored bitmap by imageId, see docs/specs/009-elements/images.md)
//   ArrowElement     (from + to Endpoints, arrowStyle, arrowheadSize, optional label)
//   FreehandElement  (boxed, carries its points as one packed block, docs/specs/006-document/stroke-points.md,
//                     + optional auto-close flag for
//                     filled custom shapes; rendered as an SVG path inside its bounding box;
//                     see docs/specs/008-canvas/canvas-and-palette.md's Pencil (freehand) subsection)
//
// Most elements may carry `link?: ElementLink` for cross-tab navigation.
type Element =
  ShapeElement | TextElement | StickyElement | ImageElement | ArrowElement | FreehandElement;

type ElementLink =
  | { kind: 'tab'; tabId: TabId }
  | { kind: 'element'; tabId: TabId; elementId: ElementId }
  | { kind: 'document'; documentId: string; name: string }
  | { kind: 'url'; url: string }; // external address, opens in a new tab
```

Persistence shape lives in [Document storage](document-storage.md) (per-tab rows in each document's room, the listing's `documents` rows in D1). The `apps/live/lib/api-client.ts` boundary serialises this same in-memory shape against the api worker.

### Colours are colours

Every colour an element stores (its fill, stroke, text colour, a row's or a series' colour, a comment author's) is
painted into CSS, some of it inside a `background` or a gradient. A colour that could load something from outside
the document (a `url(...)`, an `image-set(...)`, an escape, or anything that leaves its CSS value) is no colour:
the stored-element migrations drop it wherever elements enter (a load, a peer's op, a paste, a file, an agent's
write, the api's own reads and writes), and the element paints with that colour's default. Nothing in LiveDoc
fetches from outside a document ([Images](../009-elements/images.md) "External-URL images"), and a colour must not
become the way it does. The same rule holds for a participant's colour (refused by `PUT /api/participants/<id>`,
blanked in a room hello) and a custom theme's colours (refused on save).

### Styles have their types

An element's style fields are read by name or done arithmetic with: `padding`, `borderRadius`, `strokeStyle`,
`textAlignX` and `textAlignY` are names, `textSize` a name or a size in px, `shadow` its offsets, blur and strength,
and `strokeWidth` a named weight (px on an arrow).
Every other field that holds one number (`rotation`, `opacity`, `fontWeight`, `progress`, ...) holds a finite one.
The table of fields and types is `STYLE_TYPES` (`packages/document/src/malformed-styles.ts`).
A number field that an element type declares and the table lacks fails `number-fields.guard.test.ts`.

- **Read**: the stored-element migrations drop a field of the wrong type (`padding: 12`, `opacity: "50%"`) wherever
  elements enter, as they drop a colour that is no colour, and the element draws with that style's default.
  A person's tab always opens.
- **Written**: the validator (`elementValidationIssue`) refuses what a read would drop and names the field.
  Every api write migrates first, so a save settles such a field too.

Only the type is checked: a name this build does not know is still a name and is kept, so an older browser never
drops what a newer one wrote.
A tab's own background numbers (`backgroundOpacity`, `backgroundPatternScale`, `backgroundAnimationSpeed`) follow the
same two rules (`settleTabFields`, `isValidTab`).

### Markup is written escaped

LiveDoc draws much of a document as SVG or HTML text: thumbnails, exports, tab windows, layer rows, emails.
A value from a document stays a value there, whatever type it turns out to hold.

- **In an attribute**: every template that puts a value in an attribute is written with the `markup` tag
  (`@livedoc/icons/markup-tag`). It prints a number, escapes text, and writes nothing for a list or an object.
- **Between tags**: text goes through `xmlEscape` where it is built; the tag writes markup already built as it is.
- **The guard**: the lint rule `livedoc/no-untagged-markup` ([Linting](../003-system-architecture/linting.md)) refuses
  a template that does not use the tag, so it does not depend on each author remembering.
- **The proof**: `fuzzMarkup` (`@livedoc/icons/markup-fuzz`) watches which fields a renderer reads, gives each one text
  in turn, and names a field that comes out unescaped.
  Every renderer has such a test: the headless renderer over every element type and shape, the hand-drawn faces, the
  sequence diagram, the live app's exports and background patterns, the Plan and Form pictures, a landed board, a
  copied sheet range, and a text document's Web Page, EPUB and page picture.
  A new renderer adds its own.
- An office file's XML parts escape through `@livedoc/office-packages`, which also drops what XML cannot hold.

### Why element IDs are unique across the whole document, not per tab

Element IDs are document-scoped so cross-tab links are stable even if elements move between tabs (e.g. cut from Tab A, paste into Tab B). The id doesn't change; the link still resolves.

## UI implications

- The active tab sits in the document group at the editor's **bottom** right, and every tab is in the tab list it opens (see [Toolbar layout](../007-editor/toolbar-layout.md#the-bottom-line)). The active tab fills the canvas area.
- A `+` button in the document group adds a new empty tab and switches to it.
- **Rename** a tab by clicking the active tab's name, or double-clicking a row in the tab list (inline input — Enter commits, Escape cancels). Also available via the per-tab ellipsis menu.
- **Reorder** tabs by dragging a tab to a new position in the bar.
- **Create a link** from the element's right-click context menu, click "Link Element", and pick a target (tab, element, another document, or an external URL); the link follows the element if it's moved.
- **Delete** a tab from its tab menu; see [Deleting a tab](#deleting-a-tab).

## Deleting a tab

**Delete** in the tab menu removes the tab in one commit, so Undo brings it back.
It asks first only when deleting does what an undo cannot take back (`deleteTabWarning`,
[Destructive actions](../007-editor/live-app.md#destructive-actions)).
A locked tab is never deleted, by the menu or the api ([Locked tabs](locked-tabs.md#deleting)): its Delete is greyed out
until the tab is unlocked.

### The last tab

A document holds one or more tabs, so deleting its last tab deletes the document.

- The last tab's Delete is on whenever the session may delete the document, and greyed out otherwise.
- It deletes the document as Delete Document does: into the [Trash](../013-workspace/trash.md#deleting), the editor
  going to the Explorer, which offers Undo.
- A document saved on the server and one saved in [This Browser](offline-mode.md) take the same path, each into its
  own Trash.
- An empty last tab goes, with its document, at once: nothing is asked.
- A last tab that holds content asks first, in the anchored confirmation on its Delete button: "Delete this
  document?", warning "This is its only tab, so the whole document goes to the Trash.", confirmed by **Delete
  Document**; Cancel keeps both.
- That confirmation is a warning, never a danger: its warning line wears the amber warning tone with a warning mark, and
  **Delete Document** is the popover's primary button, never red ([Destructive actions](../004-interface-design/destructive-actions.md)).
- A tab **holds content** by the [empty document clean-up](../013-workspace/empty-document-cleanup.md#which-documents)
  test (`tabMayHoldContent`, `@livedoc/document`). A text document's writing and a sheet's cells are not on the tab, so
  such a last tab always asks first.
- That covers every tab kind: a Diagram or Event Storming tab (Structured, Sketch, Pages and Slides alike) by its
  elements and articles, a Board or Sheet tab by its board or sheet element, a Form tab by its form, a Dashboard
  tab by its slots.
- A tab whose content has not loaded yet counts as holding content, so a tab never goes unasked on a guess.
- The decision is `tabDeletion` (`apps/live/lib/tab-deletion.ts`): a tab delete, a document delete with or without a
  question, or nothing.

| Session                                              | The last tab's Delete                                                   |
| ---------------------------------------------------- | ----------------------------------------------------------------------- |
| The owner, or a joined member of the document's team | On: deletes the document                                                |
| Editor (a share link)                                | Greyed out: "This is the only tab, and you cannot delete the document." |
| Participant, Viewer, a tab-scoped link               | No tab menu                                                             |
| The editor in a workbench                            | Greyed out, as for an Editor: a workbench has no ownership powers       |

The authority is the document delete's ([Ownership](../013-workspace/share-roles.md#ownership)): the editor reads it as
`canDeleteDocument`, and the api refuses anyone else's delete whatever the editor shows.
The command palette's **Delete Document** follows the same `canDeleteDocument`.

**An owner shown greyed controls is logged.** When the editor greys the last tab's Delete (`canDeleteDocument` false)
or Add to Document (`isOwner` false while the person has other documents) for a session whose reader owns the
document (its owner id is the signed-in account's or the reader's own), it logs it once per document open:

- `[owner-controls-greyed]` in the console, with the fingerprint;
- `Error` · `Warning` · `OwnerControlsGreyed` in telemetry;
- the fingerprint in the bug report's recent errors (source `warning`), so the next report from that session carries it.

The fingerprint holds no id: which controls are greyed, `isOwner`, the session role, whether a share code, a team or
a workbench is in play, whether the reader is the signed-in account, a guest or neither, and how many other documents
the Explorer list holds (`ownerControlsFingerprint`, `apps/live/app/document/[id]/owner-controls-watch.ts`).

Telemetry: `Tab` · `Deleted` · `LastTab` when the last tab's Delete deletes the document, then `Document` · `Deleted`
once the delete lands ([Telemetry](../017-telemetry/telemetry.md)).
