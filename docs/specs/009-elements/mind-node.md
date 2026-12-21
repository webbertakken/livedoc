# The mind node

## What

A **Mind node**: a labelled node that knows its parent, and grows a mind map
from the keyboard.

- **Tab** on a selected node adds a **child**.
- **Enter** adds a **sibling** directly after it.
- **Shift+Enter**, while typing a node's label, starts a **new line** in it (see "New lines"
  below).

The same two actions are one click away, for anyone who doesn't know the keys:
**Add Child** and **Add Sibling** buttons on the node's selection toolbar (after
Edit text), and the same two options on its quick-connect "+" ring. On a mind
node the ring holds only those two and Duplicate: a free arrow, a freehand
sketch or a loose text label is not how a map grows, so Arrow, Pencil and Text
are left off it (they stay on every other element's ring). Each names
its shortcut in its hover card, and Add Sibling's also says that Shift+Enter starts a new line
while typing, since that is the key someone reaching for Enter to break a line needs to find. The toolbar buttons are not offered on a locked
node (growing re-lays the map) or to a Viewer. A Participant grows a map too, from Tab and Enter or the toolbar's
Add child and Add sibling ([Share roles](../013-workspace/share-roles.md)); the quick-connect ring stays an Editor's.

Each new node is placed in the map, connected to its parent with a pinned
arrow, and selected. It is **not** put into label editing: the selection stays on
the canvas, so Tab and Enter keep growing from it and the toolbar stays in reach. Typing
on it opens its label editor with that first character (type-to-edit), so a whole branch
is still typed without touching the mouse.

**Shift+click** on Add Child or Add Sibling (the toolbar's or the ring's) grows the node and **stays**: the node it was
pressed on stays selected, its toolbar and an open ring stay where they are, and the view does not move, so several
children are added with as many clicks. Their hover cards say so ("Shift+click to add several."). Each press is its own
undo step, laid out like any growth.

## Why this is the gap

[Purpose](../001-project-vision/purpose.md) opens with "diagrams **and mindmaps** in real time",
and lists as a core capability: _"hierarchical node/branch structures with quick
keyboard-driven expansion."_

Without it, a mind map comes only from three mindmap **templates** and a radial
auto-layout ([Layout cleanup](../008-canvas/layout-cleanup.md)). A template is a static picture you
then rearrange by hand. The value of a mind-mapping tool is not the picture; it
is being able to keep up with someone talking, which means Tab and Enter and
never reaching for the palette. Without growth, half the product's stated
identity is a starter image.

## The element

`shape: 'mind-node'`: a shape kind, not a new element type, for the reason
[The Page element](page-element.md) gives: a new `BoxedElement` member would mean teaching validation, both
export renderers, Mermaid, Markdown, Excalidraw, the MCP tools and the API
schema about something that behaves like a shape in all of them.

One new field:

```ts
mindParentId?: ElementId;
```

Absent = a root. It is the **only** thing that makes this more than a rounded
box, and it is deliberately not a `children[]` array: a child pointer is
single-valued, so it cannot disagree with itself, and a dangling id (a parent
gone some other way, an erased node) leaves a root rather than a corrupt tree
(see "Deleting" below).

The connector is an ordinary pinned arrow. The tree is not a second graph
model: it is the arrows you can already see, plus a pointer saying which node
owns which.

## Placement

Default size **250×80**: wide enough for a phrase. 170×48 fits a couple of words
and makes anything longer wrap or overflow, which is not what people type into a
mind map.

### A node grows to fit its label

A label with more lines than the node has room for (lines started with Shift+Enter, or a long
line wrapping) makes the node **taller**, never wider: the width is the map's rhythm, the
height is the content's. The lines are measured the way the label draws them (its size, font,
weight and formatting, at the node's width less its padding; a node sized **Auto** measures at
the size its editor types in), and the node's height becomes the lines' height plus its padding,
rounded up to a whole pixel.

- **While typing**, the node grows with each line, so the editor never types into hidden lines.
  Nothing is written per keystroke: the grown size is drawn locally until the edit commits.
- **On commit**, the grown height is written with the label, in the same commit (one undo step).
  The same holds for a label written by the typing-ahead handoff (below), which never opens an
  editor.
- The node grows **downward** (its top stays put). If the map was tidy before, it is laid out
  again around the taller node in the same commit, so siblings never overlap it and the map stays
  tidy; a hand-arranged map is left where it is.
- A node **never shrinks** on its own: deleting lines leaves the height it had, the way a resized
  node keeps the size it was given. Resizing it is how it gets shorter.
- A **Participant** writing on anyone's node grows it the same way: the taller height lands with the label in
  one change (`participant-content.ts`, the rule the editor and the room share), though a Participant never
  otherwise resizes a node it did not add ([Share roles](../013-workspace/share-roles.md)). The growth is bounded by the label: at most two lines of the largest label size per character it holds, so
  a changed letter can never stretch a node out of reach.

### A tidy map stays tidy

A map built from the keyboard is laid out by its **flow** (below): every parent
sits centred on the block of its children, and siblings stack along the flow's
axis with no gaps and no overlaps. That is the picture every mind-mapping tool
draws, and it is what someone typing a branch expects to see after each
keystroke. A parent left at the top of an ever-longer column of children, which
is where free placement leaves it, reads as a list hanging off a box.

So growth first asks whether the map **is** tidy: whether every node already
sits where the tidy layout (`layoutMindTree` in
`packages/document/src/mind-layout.ts`) would put it, to within a pixel. If it
is, the new node joins the layout and the map is re-laid out around it:
siblings slide to make room, parents re-centre, and the node lands in its slot.
The root never moves. A map grown by Tab and Enter from a single node, or from
a mind-map template, is tidy by construction, so it stays tidy for as long as
nobody rearranges it.

Dragging a node in a tidy map keeps it tidy (`planMindDrop`, `packages/document/src/mind-arrange.ts`):

- **Dropped between its siblings** (within its own size of the slot the layout gives it there), it is **reordered**:
  the map is laid out again with the node in that place. While it is dragged, a line across the slot's leading edge
  shows where it will go.
- **Dropped anywhere else**, it is **placed by hand** (`mindPlaced`): it stays where it was let go, its own branch is
  laid out from it, and the rest of the map closes up around the gap it left. The layout keeps it there from then on,
  so the map still counts as tidy and growth, deletes and Tidy Map's neighbours carry on around it.
- **Auto Position**, on the toolbar of a selection holding a node placed by hand, puts it back into the layout.
  **Tidy Map** puts every node of the map back.
- Each drop is one undo step with the move. A root's drag moves the whole map, as before.

A map arranged by hand before (a node moved somewhere the layout does not put it, without being placed) is not
tidy: growth falls back to **free placement** (below), which never moves an existing node of that map. **Tidy Map**
in the Mind Map menu puts it back, and from then on it stays tidy again.

Order is read from the map as drawn: siblings are ordered along the flow's
stacking axis (top to bottom for a tree or a leftward map, left to right for a downward or upward map,
clockwise from the west around a bubble map's root, and clockwise from the
side facing away from its parent around a deeper node). A new **sibling** goes **directly after** the node Enter
was pressed on, the way an outliner inserts the next line, not at the end of
the list. A new **child** goes after the parent's last child.

### Free placement

In a map that is not tidy, a tree child goes to the **right** of its parent, at
`parent.x + width + 64` (the other flows place along their own axis, below).

Its `y` is the bottom of the lowest existing node in that parent's subtree,
plus a gap, not the parent's `y`. Stacking against the subtree rather than the
immediate children is what stops a new branch from landing on top of a
grandchild that had already grown down past its own parent.

A sibling is a child of the same parent, so it takes the same path.

### Always the end of the relationship, never the first free slot

In free placement a new node joins the **end** of the list it belongs to. For
a child that is the bottom of the parent's branch, as above. **Enter on a
root** makes another root at the bottom of the root stack, under every tree
sharing that column, not in the gap directly below the node you pressed Enter
on. Taking that gap wedges the new root between two trees and leaves the one
below with nowhere to put its own siblings. (A root has no parent to lay out
around, so this holds for tidy maps too.)

"Sharing that column" is a horizontal-overlap test against each tree's bounding
box, so a second mind map parked well off to the side is a separate map and
stays out of the sum.

### Making room

A grown map keeps its shape even when another tree is parked in the way: every
other tree it would collide with **slides down**, whole, so no branch is torn
away from its own parent. Trees are handled top-down and each displaced tree
becomes an obstacle itself, so one shove cascades through a column instead of
moving the pile-up one place down. The obstacles are every node the growth
added or moved: just the new node in free placement, and the re-laid-out nodes
in tidy growth.

Dropping the child below everything instead would keep it clear and put it
nowhere near its parent, with its connector raking back across the map.
In free placement the node's own tree never moves (moving the branch you are
growing from would be absurd), so when a cousin in that same tree holds the
slot, the new node is the one that gives way.

Every move lands in the **same commit** as the add, so one keystroke is one
undo step.

## A new node looks like its level

A mind map's hierarchy is carried by how its levels look: a root ringed by its halo (see "The root's halo"),
tinted branches, plain leaves. A template's root is bold too, but a map grown from a box or converted from a flow
has no styled root, so the halo, not a style, is what marks the root on every map.
A new node therefore copies the look of a node at **its own level**: a sibling first, else a cousin at the same
depth of the same map.
Only the first node of a new level falls back to its parent's look, and the
first child of a **root** takes the element's defaults instead, because a child
copying a styled root would look like a second root.

## The root's halo

Branches can leave a root on every side (Any direction, Balanced, Bubble, or after reconnecting), so the root has
to read as the root at a glance, whatever it looks like.
It does by its **halo**: a second outline just outside its own (`mindHaloRoots`, `mindHaloRing`,
`packages/document/src/mind-halo.ts`).

- **Which nodes**: every root with at least one child. A lone node, a root with no children yet, stays plain, so a
  box turned into a mind node does not change look until it starts a map.
- **Worked out from the tree, never stored**: it is read from the parent pointers each time the map is drawn, so it
  follows the root through Add Parent, connecting nodes, converting a flow, deleting a root and undo, and every map
  on a canvas has its own.
- **Shape**: an outline a clear 6 px (`MIND_HALO_GAP`) outside the node's edge on every side, its corners rounded
  by the node's corner radius plus the gap so the two lines stay parallel; a round node gets a round halo. No fill.
- **Line**: solid, as wide as the node's own border, and 1.5 px (`MIND_HALO_MIN_WIDTH`) when the node's border is
  thinner or none (default). A dashed or dotted root still has a solid halo, so the halo never reads as a selection
  (default).
- **Colour**: the root's own border colour. Where that is under 3:1 against the paper (WCAG 2.2 1.4.11 Non-text
  Contrast) it is mixed toward the paper's contrasting ink, just far enough to reach 3:1, so the halo is visible
  on the light and the dark canvas alike (default).
- **Not a part of the node**: it takes no pointer (a press on it lands on whatever is under it), and it is not in the
  node's bounds, so selection, snapping, layout and spacing are as they were.
  It turns with a rotated root and fades with its opacity and layer.
- **Everywhere the node is drawn**: on the canvas in every finish, and in the SVG and PNG exports, which share
  `mindHaloRing` with the canvas.

"The look" is exactly what the format painter copies (`paintableBoxedFields`):
size, colours and their theme binding, border, corner radius, shadow and text
styling, never the label, position or links. Growing a template's branch
therefore gives a node that matches its siblings rather than a default box
among styled ones.

## Connectors

A grown node's connector copies the look of its **siblings' connectors**
(`paintableArrowFields`), else the connector into its parent, so a map drawn
with straight lines, dashes or arrowheads keeps growing that way. With nothing
to copy it is a **curved line with no arrowheads**: a mind map shows belonging,
not direction, and the curve is what keeps a fanned column of children legible.

The faces a connector joins are the **flow's**, not the nearest pair: a tree
leaves the parent's east face and enters the child's west face however far down
the column the child is. The nearest-pair chooser would pick the parent's south
face for a third child, and the connector would then run behind the second
child to reach it. A leftward map leaves west and enters east, a balanced map uses east or west by the side
the child is on, a downward map south to north (an upward map north to south), and only the bubble flow, which fans in every
direction, asks the shared chooser (`bestAnchorTowards`). A re-layout
(tidy growth, Tidy Map, a flow change) re-anchors the map's connectors by the
same rule.

A bubble map's spokes are drawn **straight in every finish**, not only in Professional. A curve leaves its
face square to it and bulges sideways, and in a fan that runs every way the bulge passed behind a sibling's card
(growing Travel's Hotel and Taxi on the Mind Map template made Taxi read as Hotel's child). A straight spoke from
face to face clears its siblings, since a ring only grows until its nodes clear each other. Like the Professional
routes, it is how the map is drawn, not what is stored, and a bow or bend dragged onto one spoke wins, as any
look picked on a connector does.

### Halfway between parent and child

A connector between a parent and its child turns **halfway across the gap** between them, in every finish:

- **Curved** (the map's default look) is an **S**: it leaves the parent's face square to it.
  It bends through the point halfway between its two ends and enters the child's face square to it.
  Its two halves mirror each other about that point, so it never bulges back along either node's edge.
- **Angled** sticks straight out of the parent's face to halfway across the gap and turns there.
  It runs along that line to the child's level, then straight into the child's face, never along a node's edge.
- The halfway point is the connector's own: a child dragged further out turns halfway to it, not on its siblings'.
- A child level with its parent is one straight run.
- Both ends start and end exactly on the faces, out of the fan that spreads arrows sharing an anchor (default).
  A parent's connectors therefore leave from one point.

It holds only while the two faces face each other across a gap (east to west, west to east, south to north, north
to south).
A child tucked back over its parent, or an end re-pinned to another face, is drawn as stored.
The Professional bracket, an org chart's bracket and a bubble map's straight spokes take the place of the curved S.
An angled connector turns halfway in every finish.

It is how the map is drawn, not what is stored: the connector keeps its curve or its angle.
Only a connector without a bow, elbow or bend of its own is drawn this way; one bowed or bent keeps its shape.
The drawn connector has no bow or elbow handles, since they would edit a shape it is not drawn with (default).
Dragging its line bends it, outside the Professional bracket, and from then on it keeps that bend (default).
The bend starts from the line as drawn, so nothing jumps, and its ends stay where they were drawn (default).
An angled one slides the segment grabbed.
A curved one bends through the point grabbed, between the S's shoulders a quarter and three quarters along it.
The canvas and every export draw it the same way.

### In the Professional finish

The Professional finish ([Finish](../008-canvas/finish.md)) draws a map's connectors right-angled, and neat:

- **Tree, leftward and balanced:** every connector off one parent leaves the same point on the parent's side face,
  runs out to one shared **trunk** halfway across the gap between the parent and its nearest child on that
  side, runs along the trunk, and turns once more straight into the child's facing side. A column of siblings
  reads as one bracket, with no jogs at the card edges and no diagonals. A child level with its parent is
  one straight run. A child dragged further out still turns on the trunk, so the bracket holds.
- **Downward:** every connector leaves the middle of the parent's bottom, drops to one horizontal **bus**
  halfway down the gap to the nearest child, runs along it, and drops straight into the middle of each
  child's top. A child directly below is one straight drop. **Upward** is the same bus mirrored: up from
  the parent's top into each child's bottom.
- **Bubble:** straight spokes from face to face, as in every finish. A bubble map fans every way, so a right
  angle there would cross its own branches; a straight spoke is the neat line.

This is how the finish draws the map, not what is stored: the connectors stay curved, so switching the tab
back to Flexible or Sketch shows the curves, and growth under Professional copies the curved look and is
drawn the same right-angled way. Only a connector still in the map's **default look** (curved, never bowed
or bent by hand) is routed. One that was given another style (straight, or angled as above), a bow or a bend keeps it,
because a pick on an element wins in every finish; one given its own Flexible finish keeps its curve, which
is how to keep a curve on a Professional tab. A connector whose faces were re-pinned so they no longer face
each other is drawn as a plain one-elbow angled line.

A routed connector has no bow, elbow or bend handles, and dragging its line does not bend it: the shape is
the map's, worked out from where the nodes are, so it follows every move. Its ends start and end exactly on
the faces rather than in the fan that spreads arrows sharing an anchor, which is what lets siblings share one
trunk. Routing is the same on the canvas and in every export, and costs one pass over the board per render
(a 2,000-node map routes in about 10 to 25 ms of CPU, about what the fan costs in Flexible).

## Keyboard

Tab and Enter fire off the **selected** node, with no label editor open, and
again from inside the label editor so a chain of nodes is typed without pausing.

The keys are the same in every editor mode. In Sketch mode a selected mind node takes typing as a note does, so its
label's letters never pick the dock's tools ([Sketch mode](../023-draw-mode/draw-mode.md#keyboard-shortcuts)):
growing a map never drops a shape over a node or arms the eraser, so no node loses its branch to a stray key.

Tab is also the canvas's element-traversal key ([Canvas accessibility baseline](../004-interface-design/canvas-accessibility.md)),
and both listeners sit on `window`. The traversal one is mounted first, so the
selected element gets first refusal on the key; otherwise pressing Tab on a mind
node would cycle the tab's elements instead of growing a branch.
Shift+Tab stays traversal, since only plain Tab grows. A node the traversal itself just landed on does not
claim Tab: there Tab walks on, so a keyboard user walking the canvas is never trapped on a node that grows a
child per press. A pointer press on it, or editing it (Tab in the label editor), grows as usual, and Enter still
adds a sibling.

### New lines

A label with several lines is still one node, so a line break needs a key of its own. Inside a
mind node's label editor **Shift+Enter starts a new line**, the convention of chat apps and
outliners (and of Edit Outline's rows, below), and plain **Enter** keeps committing the label and
adding a sibling, so typing a map from the keyboard is unchanged. Shift+Enter typed ahead, before
the new node's editor is on screen, is a new line in that node's label too. On a selected node
with no editor open, Shift+Enter does nothing mind-specific (only plain Enter grows). The
Keyboard settings list carries it as its own row, beside Tab and Enter on a mind node.

The newline is stored as a `\n` in the label (and its formatted runs), drawn as a line break on
the canvas and in exports, and the node grows to fit (see "A node grows to fit its label").

### Typing ahead

Someone who knows the keystrokes types them faster than the editor re-renders:
"Tab, Marketing, Enter, Sales" arrives as one burst. Every key in that burst
belongs to a node that may not be on screen yet. Left alone, the early ones
go to the node being left, to the canvas as shortcuts, or nowhere: labels come
out blank, and a Tab pressed during the gap grows from the wrong node,
stacking two nodes on one spot.

So a growth opens a **handoff** (`apps/live/lib/mind-handoff.ts`): until the new
node is on screen, selected, every keystroke is captured
for it, as a queue of segments (the text for one node and the key that left
it). Characters and Backspace edit the open segment, which the editor types in
the moment it opens. A segment already ended by Tab or Enter never needs the
editor: it closes without committing, and a task later the editor state writes
that text as the node's label and grows the next node **in one commit**, while
the capture carries on collecting the rest of the burst for it. So a burst of
several nodes lands exactly as typed. Escape ends the typing: the text is kept,
or an empty node is removed as below. Once the node is on screen, a handoff that
caught nothing lets go and no editor opens; one that caught keys opens the node's
label editor to take them.

Finishing the node from the editor state rather than replaying the key inside
the new editor is deliberate. A replay races the editor's own mount: its
label commit reads the tab through a ref refreshed only in a passive effect, so
it writes back a snapshot from before the node existed, and a remount right
after mount can close the editor before the replay runs, dropping the rest of
the burst. Keys held with Cmd, Ctrl or Alt pass through untouched,
so undo still works mid-burst. A handoff that is never claimed (a peer removed
the node) lets go after 1.5 s and writes its buffer to the label, so nothing
typed is dropped.

For the same reason growth reads the map **as it stands in the commit**, not as
it was when the editor last rendered: two growths queued in one frame place
against each other rather than both taking the same slot.

### Escape keeps what you typed

In a mind node's label editor **Escape commits** rather than cancels. Escape is
how people leave a chain of typing, and the node they leave is the one they just
finished, so a cancel would throw away the last thing they said.

An **empty** node that was empty when the edit began, has a parent and has no
children is not something anybody meant to keep: it is the Tab pressed one time
too many. Escape removes it with its connector and selects its parent, so the
keys carry on from there. If the map was tidy, it is laid out again without the
node, closing the gap its growth opened, so it stays tidy. Since a growth leaves
the new node selected rather than in its editor, the same holds for Escape on the
canvas: pressed on the node a growth just made, still selected and still empty, it
removes that node the same way instead of only deselecting it.

## Following the growth

The view follows the keyboard: a grown node that lands off screen, or under the
floating panels along the canvas's sides, is scrolled into view (the viewport's
`scrollIntoView`, with a side margin wide enough to clear the palette).
Otherwise a branch typed past the edge of the screen carries on out of sight,
with the editor typing into a box nobody can see.

## Moving a branch

Dragging a mind node carries its **whole subtree**, the way a frame carries its
contents. A branch is one idea: moving its heading and leaving its points
behind is never the intent, and re-dragging each of them would be the
workaround.
Resizing a node resizes only that node.

## Numbered nodes

Siblings can be **numbered**, like a numbered list: **Number** on the toolbar of a selection of mind nodes (one or
many, the single and the multi-selection toolbar alike) turns it on for each (`mindNumbered`), and pressed again
(it shows pressed while every selected node is numbered) turns it off.

- A node's number is its place among its **numbered siblings**, in the order the map reads them (`mindNumbers`), 1
  up: reordering, adding or removing one renumbers the rest. Nothing is written into the label.
- It is drawn as part of the card: a chip before the label, in the label's colour on a tint of it, sized from the
  label. Exports lead the label with the number ("2. Venue").
- A root is never numbered.

## Groups

Siblings can be **grouped**: **Group** on the toolbar of a selection of mind nodes below a root makes one group per
parent. A group is an element of its own, a **frame** (`packages/document/src/mind-group.ts`): the frame carries its own
id as its `mindGroup`, and its members carry that id too.

- **Its title** is the frame's label, at its **top left**, in a 14 px bold line, inset from the frame's edges as far as
  the members are (14 px, the frame's `md` padding), never hugging the corner. A new group is made untitled and is
  selected with its title open to type, so naming it is the next keystroke; Escape or a click away keeps what was
  typed, an empty title stays empty.
- **Its box follows its members**: their nodes and branches (a branch placed by hand elsewhere left out), padded by 14 px
  (`MIND_GROUP_PADDING`) with a 32 px band above for the title (`MIND_GROUP_TITLE_BAND`): the title's 18 px line and
  the padding again under it, so the title sits as far from the members as from the frame's edge. A frame made with
  another inset takes this one as it settles. It is settled on every
  change (`settleMindGroups`, in the editor's commit and an agent's edit alike), so it has no resize handles.
- **It looks like a group**: a frame in a mostly transparent tint with a stronger edge, the hue picked from its
  id (`mindGroupColours`), one mid tone that reads on light and dark paper, so neighbouring groups tell apart. Like
  every frame it is drawn behind what it holds; exports draw it as they draw a frame.
- **Selecting it**: a press on the frame (its title band, or any of it not covered by a node) selects the **group
  itself**, not its members. Its toolbar offers **Number** (its members) and **Ungroup**.
- **Dragging it** carries its members and their branches, as a frame carries its contents, and the drop is read for
  the group as one block: between siblings it is reordered as a whole (between ungrouped nodes or other groups: groups
  never nest or split); anywhere else its members are placed by hand.
- The layout keeps a group's members **together**, where its first member is, in their own order, with the padding
  (and, where siblings stack down, the title's band) as extra room so the frame never touches a neighbour.
- A node dropped **between two members** joins the group; a member dropped away from every other member leaves it.
  **Enter** on a grouped node adds the new sibling to the group.
- **Ungroup**, or deleting the frame, takes the group away and keeps its members; a tidy map closes up the group's
  room. A group whose members have all left or gone goes too, and a node naming a group that has no frame leaves it.
- A node that changes parent (Connecting nodes, Add Parent's node) leaves its group; Add Parent's new node takes the
  node's place in it.

## Add Parent

A map is not always grown from the top: a heading turns up after its points were written, or a map needs a new root
above the one it started from. **Add Parent**, on a selected node's toolbar after Add Child and Add Sibling, puts a new
node **between the node and its parent** (`insertMindParent`, `packages/document/src/mind-connect.ts`):

- The new node takes the node's place in the map, joined to the old parent by the connector that joined the node (its
  look kept); the node hangs under the new one, joined by a connector in its siblings' look.
- On a **root** the new node becomes the map's root, and the flow and spacing pass to it.
- The new node looks like the node it goes above (the level it now holds), and is selected, so typing names it.
- A tidy map is laid out again around it; in a hand-arranged map the new node stands where the node stood and the
  node's branch steps out one level along the flow to make room.
- One undo step. It is an **Editor's**, like the rest of restructuring a map; not on a locked node.

## Connecting nodes

The tree is the connectors you can see, so **drawing a connector between two mind nodes** (from an anchor, or moving
one end of a connector onto another node) changes the tree (`connectMindNodes`):

- The node connected **to** becomes a **child** of the node connected **from**, its whole branch with it; its old
  connector to its old parent goes. A root connected to stops being a root (its spacing goes).
- The branch keeps the **direction** it grew in, and the parent takes the sides its children now sit on (see
  "Connecting a branch keeps its direction" below).
- A node and its own **ancestor** cannot both be the other's parent, so connecting the two (its parent included, from
  either end) **turns the hierarchy over** there: the lower node takes the upper one's place, joined to the upper
  one's parent (or becoming the root, the flow and spacing passing to it), and the upper one hangs under it with the
  rest of its own branch. Connecting a parent to its own child is how a child becomes the parent.
- After a change, deleting a node takes only the branch that is under it now: an old parent that was turned under its
  child no longer takes the child with it.
- Moving a connector's end off a node it joined to its parent frees that node: it stands as a root of its own, its
  branch growing the way it did.
- The drawn connector becomes the map's connector: dressed in its siblings' look (a curved line with no arrowheads when
  there is none) and re-faced by the flow.
- Maps that were tidy are laid out again; a hand-arranged map keeps its nodes where they are.
- It lands with the connector in the same change (one undo step). A connector between a mind node and anything else
  stays an ordinary arrow.

## Converting a flow

A tree often starts as something else: boxes joined by arrows, drawn as a process flow before it was clear it was a
map. Converting those boxes to mind nodes (the Shape category's Mind Node, on one node or on a selection) makes them a
mind map, not mind-node-shaped boxes (`joinConvertedMindNodes`, `packages/document/src/mind-convert.ts`):

- **The arrows become the tree.** An arrow pinned at both ends between two mind nodes, one of them just converted,
  joins them as parent and child: the node it points **from** is the parent, the node it points **to** the child.
- **A lone mind node is converted again.** Picking Mind Node on a mind node with no parent and no children joins it
  as if it had just been converted, so mind-node-shaped boxes that never became a map become one (default D851).
  A node already in a map is left as it is.
- **Converting one node at a time builds the map too.** Its arrows to mind nodes join it into their map; its arrows
  to boxes stay ordinary arrows until those boxes are converted in turn.
  Only what is converted changes kind: converting one node never converts its neighbours.
- **The root is found from the arrows**: a node no arrow points into. The tree is read breadth-first from the roots
  in document order, so each node takes the first parent that reaches it (default).
- **Nothing is lost.** An arrow the tree cannot use stays on the canvas as an ordinary arrow, exactly as drawn:
  a second arrow into a node that already has a parent, an arrow that would close a loop, an arrow back to a box.
  A loop with no way in is entered at its first node in document order, which becomes the root (default).
- **The arrows take the map's look.** A converted arrow is the map's connector from then on, re-faced by the flow
  like any other: it is drawn as every mind connector is, curved and without arrowheads (`MIND_CONNECTOR_LOOK`),
  any bend made by hand dropped, so each finish draws it as its own. Its colour, dashes, width and label stay, and a
  node grown from it copies that look.
- **Directions come from where the nodes are drawn.** Each child sits on the side of its parent it is drawn on;
  a parent whose children all sit on one side grows that way, one whose children sit on several grows in
  **Any direction**. A top-down flow becomes a Downward map, a left-to-right flow a Tree. Directions are kept
  minimal, as Branching keeps them: a node growing the way it would anyway holds no direction of its own, so a
  direction picked later on the root reaches the whole map.
- **A converted node joining an existing map** follows "Connecting nodes": an existing root it is drawn to stops
  being a root, and an existing branch keeps the direction it grew in.
- **Layout** follows "Connecting nodes" too: a map made only of freshly converted nodes, or of maps that were tidy,
  is laid out as a tidy map around its root, which stays where it was drawn; a hand-arranged map keeps its nodes
  where they are, its connectors re-faced by the flow.
- The conversion and the map it makes are **one undo step**, and reach collaborators as one change.
  Hovering Mind Node previews the shape alone; the tree forms on the click.

## Flows: the shape the map grows in

The arrangement a keyboard-driven outline wants is a child to the right,
siblings stacked down it. That is a **tree**, and it is only one of the shapes
people draw. There are eight (`MindFlow` in
`packages/document/src/mind-flow.ts`), picked from **Branching** in the **Mind
Map** menu of a selected node's menu (see "The Mind Map menu"):

- **Tree**: branches right, siblings stacked down. The default, so every map
  already drawn keeps its shape.
- **Balanced**: branches both ways off the root, the classic hand-drawn mind
  map. Only the root alternates: a branch keeps the side it started on, because
  flipping deeper down folds it back over its own parent. A new root child
  (Tab) goes to the side with less on it; a sibling (Enter) stays on the side
  of the node it was pressed on.
- **Downward**: branches below, siblings spread across. The tree on its side,
  which is what an org chart or a decision tree looks like.
- **Leftward**: branches left, siblings stacked down. The tree mirrored, for a
  map read right to left or one that sits against the right of the canvas.
- **Upward**: branches above, siblings spread across. The downward tree
  mirrored, for a goal tree that builds up to its root, the way a pyramid of
  reasons reads.
- **Any direction**: each branch grows on a side of its own. A child with a direction of its own sits on that side;
  one without keeps the side it is drawn on. A new child (Tab) goes on the side of the parent's last added child, or
  to the right when it has none; a sibling (Enter) goes on the side of the node it was pressed on.
- **Bubble**: branches fanned around the parent. Laid out tidily, the root's
  children share the full circle **equally**, starting from the root's west
  side and running clockwise, so a lone first branch points east. Weighting
  them by leaf count would swing every other branch round the dial each time
  one of them grew a leaf. Every deeper level splits its parent's wedge by leaf count,
  and each ring grows until the nodes on it clear each other. In free
  placement each new child takes the next free angle either side of the
  direction the branch already runs in.
- **Round**: branches fanned round the root, each growing outward as a tree, so a big map reads as a circle.
  See "Round: a map that reads as a circle".

### Round: a map that reads as a circle

A map with hundreds of ideas laid out Balanced is a ribbon, two columns and as tall as they are long.
Bubble puts every level on a ring of its own round the root, and a ring of wide boxes has to be wide: with many ideas
it becomes a very large, sparse disc, most of it lines.
**Round** (`'round'`, `packages/document/src/mind-layout-fan.ts`) is the arrangement for a big map that should read
as a round bouquet of its ideas: every node a small fan of its own children.

- **A new flow, not a better Bubble.**
  A map already drawn in Bubble keeps its shape, so Bubble is unchanged and Round is a flow of its own (default D709).
- **One move at every level.**
  A node's children **fan** out round it, away from the line that comes in from its own parent, and each child is
  itself a fan of its own children, so the map is the same shape at every scale:
  - the root's children (level 1) stand all the way round the root, from its west side;
  - a level-1 node's children stand all the way round it too, but for the way back to the root, kept clear for the
    line from the root (default D711);
  - every deeper node's children fan about 75° either side of the direction away from its parent, so leaves point
    outward like a sprig (default D711).
- **Inner and outer, taking turns.**
  Round a node below the root its children stand on one, two or three rings, inner and outer taking turns, so the
  line to an outer child runs through the gap between two inner ones, and neighbouring fans fit into each other's gaps.
  The rings are the smallest that hold the children (default D710).
  Whatever turn a fan leaves over is shared before its first child and after its last.
- **The root's branches stand in two ranks, by their sizes.**
  Seen from the root, a branch and everything under it hides a part of the turn: its **shadow**.
  **Front** branches stand round a **clearing**, a circle round the root that each of them touches, their shadows
  side by side.
  The clearing is the smallest at which those shadows fit in one turn.
  So a bigger front branch stands further out by its own reach, and takes more of the turn.
  A **back** branch stands behind the **seam** between two front branches' shadows, as near the root as it fits.
  Its line from the root runs through the gap between those two.
  No two back branches are neighbours.
  Which branches stand behind follows from the sizes: the choice that makes the circle round the whole map smallest
  (default D713).
  Up to about nine branches of a size that is none of them, a single ring; from ten on every second one.
  A back branch looks no wider from the root than the turn between its two front neighbours, so the bigger branches
  stand in front.
  With few or small branches every branch touches the root, and the turn left over is shared equally between them.
  The seam on the root's west side halves the turn between the last branch and the first, so a lone first branch
  points east.
- **A line from the root crosses no other branch's flower.**
  The line from the root to a branch stays outside the outline drawn round every other branch and all that is under
  it (default D714).
  A branch's own children keep clear of the very line the root draws to it.
- **A flower may keep a side open.**
  A front branch may leave its far side clear and a back branch its near side, so the two fit into each other and
  stand closer.
  Children are still read clockwise from the line coming in: the open side is passed over, not reordered.
  Both stand as whole flowers: neither side is open (D716).
- **Nothing overlaps and no line runs behind a box.**
  Every box keeps clear of every other, and every connector passes no box but its two ends.
- **Boxes keep their size.**
  Round never shrinks a node; a map with more ideas gets a larger circle.
- **Spokes are straight.**
  Every connector in a Round map is straight, in every finish.
- **Differs from Bubble**: Bubble stands every level on its own ring round the root; Round fans each node's children
  round that node itself, so lines stay short and each idea sits by its parent.
- **Root-only, like Balanced and Bubble.**
  A node below the root offers no Round, and Branching on any node of a Round map acts on its root.
  The directions of nodes below the root are not read in a Round map.
- **Growth keeps the branches where they stand.**
  A new child (Tab), sibling (Enter) or parent (Add Parent) on a tidy map lays the map out again at once, the root
  staying where it is, and a deleted node closes its gap the same way.
  The root's branches (level 1) stay where they are drawn, the way a balanced map's branches keep their sides:
  only the flower that changed is laid out again round its branch.
  Every other branch keeps the very flower it is drawn with, even one placed for a direction beside its own (D719).
  A branch moves only when its flower no longer fits where it stands, and then as little as fits: out along its own
  direction first, then a little to either side within its neighbours, so the order still reads clockwise (default
  D718).
  A new branch of the root takes the nearest free place between the branches either side of it in the order.
  When no branch can stay near where it stands, the branches are placed afresh, as Round places them.
  In free placement (a map arranged by hand) a new child takes the next free angle round its parent as in Bubble.
- **Placed afresh** only when a map is switched to Round, made from a template, its outline saved, or **Tidy Map**
  asked for: then the root's branches take their two ranks from their sizes, as above.
  **Tidy Branches** lays a node's branch out again, fanned from where the node stands.
- **Placed by hand.**
  A node placed by hand keeps its position, and its own fan is laid out from where it stands.
- **Reading order.**
  Every node's children read clockwise from the line coming in to it (the root's from its west side), so a laid-out map
  reads back in the order it was laid out in.

### A direction per node

Every node holds the direction its own children grow in (`mindFlow` on the node).
The root's is the map's flow, Tree when it holds none, so every map already drawn keeps its shape.
A deeper node holding none is **Auto**: it follows its parent.
Under a parent with one direction, Auto grows that way; under a balanced root or an any-direction parent, Auto grows
the way of the side the node sits on.
So a map can go up from its root while one branch goes left and another right, and each branch's own branches can go
their own ways again.

Balanced, Bubble and Round are the root's only: a deeper node offers Auto, Tree, Leftward, Downward, Upward and Any
direction, and a Balanced, Bubble or Round stored on a deeper node reads as Auto.
A bubble map is laid out round its root as a whole, so its deeper nodes' directions are not read, and Branching on
any of its nodes acts on the root, as it does on a root (default).
A Round map is the same: its branches' directions are Tree or Leftward by the side they stand on, never their own.

Picking a direction sets the **selected node's** own, on each selected node.
A child holding the very direction its parent now has drops it, back to Auto; directions held deeper down stay.
**Auto** on a deeper node drops its own direction, so it follows its parent again.
Picking **re-lays the map out** straight away, around the root (which stays put), keeping the order siblings are
drawn in.
A pick that only changed where the next node would land would leave the map looking exactly the same after the
click, so the pick would look broken.
The change and the re-layout are one undo step.

### Connecting a branch keeps its direction

A branch connected under a new parent keeps the direction it grew in, so a branch going up stays going up and one
going left stays going left:

- The branch sits on the side of its direction when that is Tree, Leftward, Downward or Upward.
  Otherwise (Any direction, or a Balanced or Bubble root) it sits on the side it is drawn on, and grows in any
  direction from then on.
- The parent then takes the sides its children sit on.
  All on one side: the parent takes that side's direction; on more than one: **Any direction**.
  A Balanced root keeps Balanced while its children sit only left and right, and a Bubble root stays Bubble.
- A child whose direction is the same as its parent's goes back to Auto, so a branch that already goes the parent's
  way holds no direction of its own; one that differs keeps it.
- Directions held deeper in the branch, and in the parent's other branches, stay as they were.

The **keystrokes do not change**. Tab is still a child and Enter still a
sibling; the flow decides only where the node lands, and which faces its
connector leaves and enters through (see Connectors).

In free placement, collisions push along the flow's own stacking axis: a tree
stacks a column, so something in the way moves down (a leftward map too); a
downward or upward map spreads a row, so it moves right. Pushing the wrong way would shove a node straight into
the next sibling's slot.

## Spacing

How far apart a map's nodes sit is the map's **spacing** (`MindSpacing` in
`packages/document/src/mind-flow.ts`), picked from **Spacing** in the Mind Map
menu. It scales both gaps the layout uses, parent to child along the flow and
sibling to sibling across it, by one factor:

| Spacing         | Factor | Parent to child | Between siblings |
| --------------- | ------ | --------------- | ---------------- |
| **Tight**       | 0.5    | 32              | 9                |
| **Compact**     | 0.75   | 48              | 14               |
| **Comfortable** | 1      | 64              | 18               |
| **Wide**        | 1.5    | 96              | 27               |

(Rounded to whole pixels. The downward and upward flows' level gap, a sibling gap plus half a child gap, scales
the same way.)

**Comfortable** is the default and is exactly the gaps maps have always had, so
every map already drawn keeps its shape. Like the flow, spacing is stored on the
map's **root** (`mindSpacing`, absent = Comfortable) and applies to the whole
map. Picking one re-lays the map out at once, around the root, in one undo step,
the same way a flow pick does; growth and Tidy Map use it from then on, and in
free placement a new node lands the chosen gap from its parent and siblings.

## The Mind Map menu

A selected mind node's menu has one **Mind Map** row, a parent category that
opens to the side (a `MenuFlyoutSection`, the way the Sankey row does). Inside
it, three categories, each a closed `MenuAccordionSection` like every
element-menu section, so the menu never shows all three lists at once. Each
holds one of Plan's option lists
(`OptionRows`, docs/specs/026-plan/plan-board.md "Option lists"): a bordered,
rounded box with one row per choice at full width, its icon at the left and its
name after it.

- **Outline**: actions on the whole map.
  - **Edit Outline**: the map as a list (see "Edit Outline"). Offered on every
    node, not only the root: it opens the outline of the node's map.
  - **Tidy Map**: lay the map out again in its flow and spacing (see "Tidy Map").
  - **Select Branch**: select the node and every node under it, so a branch can
    be restyled, copied or moved as one.
  - **Select Whole Map**: select every node of the map, root included.
- **Branching**: on a root, the eight flows; on a deeper node, Auto, Tree, Leftward, Downward, Upward and Any
  direction. One row each, the node's own direction ticked (Auto when it holds none). A row is its
  glyph and name only: a hint line under each was cut short in a menu column and
  doubled the list's height, and the glyph already draws the arrangement.
- **Spacing**: Tight, Compact, Comfortable and Wide, the map's spacing ticked.

The selects take connectors too: a selected branch moves, copies and restyles
with the lines that join it.

### Several nodes selected

A selection holding mind nodes carries the same **Mind Map** row in its menu, whatever the editor mode or finish.

- **Which selections.** Any selection with at least one mind node in it, or one group's frame (see "Groups"): its
  **mind nodes** are the selected mind nodes and the members of every selected group (`mindSelectionNodes`).
- **Everything else is passed over.** Lines, freehand strokes, boxes and other frames in the selection stay in it
  and keep the rest of its menu; the Mind Map row never acts on them. Selecting a whole board with maps on it offers
  the row.
- **A group's frame alone** is a selection too: its menu carries the Mind Map row, acting on the group's members.
- **What each row does.** Every row acts on the selection's mind nodes, never on anything else:
  - **Edit Outline**: offered only when every selected node belongs to one map.
  - **Tidy Map**: every map with a selected node, each laid out once.
  - **Tidy Branches**: the selected nodes' branches (below); offered only for several nodes.
  - **Select Branch**: every selected node's branch together; **Select Whole Map**: every map with a selected node.
  - **Branching**: the rows every selected node offers; the pick goes to each node, a root taking only a flow a
    root can take. The row ticked is the one every node shares, or none when they differ.
  - **Spacing**: each selected map takes the pick; the row ticked is the one every map shares, or none.

### Tidy Branches

**Tidy Branches** lays out each selected node's branch, the node and everything under it, in the map's flow, spacing
and each node's own direction, keeping the selected node where it is.

- A node inside another selected node's branch is arranged once, as part of that branch.
- Nodes placed by hand inside a branch are put back into the layout, as Tidy Map does for the whole map.
- Nothing outside the selected branches moves: not the parents, not the siblings, not other trees.
- The branches' connectors re-anchor by the flow's rule.
- It is one undo step, synced like any change, and says what it did: **Branches tidied**, or **Branches already
  tidy** when nothing moved (`Element` · `Changed` · `MindTidyBranches`).

Share roles: all of it is an **Editor's**. A Participant or a Viewer sees no Mind
Map section, as today; the outline badge on a root keeps its own rule (see
"Edit Outline").

## Tidy Map

**Tidy Map**, in the Outline category of the Mind Map menu, lays the
selected node's whole map out in its flow, keeping the root where it is and the
sibling order as drawn, and re-anchors its connectors. Other trees in the way
slide down, as they do for growth. It is the way back to a tidy map after
dragging nodes around, and from then on growth keeps it tidy.

Tidy Map always says what it did, in a notification at the foot of the screen: **Map tidied**
when nodes moved, or **Map already tidy** when the map was already laid out and nothing changed
(so a click that seems to do nothing is never a mystery). The notifications follow the "Show
notifications" preference, like every other confirmation.

## Edit Outline

A whole map can be written as text: an indented outline, edited in a dialog and applied back to
the map in one go. Restructuring a map by dragging node by node is slow; reading and rewriting it
as a list is how people already think about an outline.

**Where.** A map's **root** (the node `mindRootOf` names, so a node whose parent was deleted
counts as a root too) with at least one child carries an **Edit Outline** command among its
[element indicators](../008-canvas/element-indicators.md), shown while the pointer is over the root (a command, not status, so hidden at rest, and not shown at all when the person turned indicators off): leading its link, note, action and comment
indicators. One click opens the dialog. **Edit Outline** is also in a root's Mind Map menu, in the Outline category above Tidy Map (the way
in for a root with no children yet). Beside Edit Outline, a **Tidy Map** command lays the map out tidily again, exactly as the Mind Map
menu's Tidy Map does (one undo step, `Element` · `Changed` · `MindTidy`). Not on other nodes: the
outline is the whole map, and the root is where a map begins. Not for a viewer, a locked node or a
node on a hidden or locked layer.

**The dialog**, titled **Edit Outline**, is an outline editor: the map as a list of rows, one
row per node, the way a list is edited in a document. Structure is never typed as spaces: a row's
level is a property of the row, changed with keys or buttons, so it cannot be misaligned.

```
Team offsite
 • Venue
 │  • Lake District
 • Agenda
 │  • Day 1: planning
 │  • Day 2
 │    Workshops and the walk
```

- **Rows.** The first row is the root, a size larger, with no bullet; it cannot be indented, moved or
  removed. Every other row has a bullet and sits one step in per level under its parent, siblings
  in the map's order (as the layout reads it). Each level has its own colour from a ring of five
  (violet, sky, emerald, amber, rose, then round again): the bullet and the text are in it, and a
  thin guide line in the parent's colour runs down beside a parent's children, so the nesting
  reads as a tree at a glance. Every colour meets 4.5:1 in light and dark.
- **A node with several lines of text** is one row whose text wraps onto further lines inside it,
  under the one bullet. **Shift+Enter** starts a new line in the row (on a phone, the **Line
  Break** button). A long line also wraps; the row grows to fit.
- **Formatting.** Bold, italic and underline, on the selected text of a row: ⌘/Ctrl+B, I and
  U, or the toolbar's **Bold**, **Italic** and **Underline** buttons (on when the selection is
  already so). A row shows its node's bold, italic and underline as they are on the canvas,
  including a whole node made bold from its style; other formatting (colour, size, links) is not
  shown or edited here, and is kept.
- **Keys**, on the row being edited:
  - **Enter** starts a new node after it, at the same level, carrying the text after the caret.
    Enter on the root starts its first child. Enter on an empty row at a level below the first
    steps it out a level instead.
  - **Tab** / **Shift+Tab** move the row a level in or out, its children with it. A row can be at
    most one level below the row above it; a row on the first level cannot go out further.
  - **Backspace** at the start of a row: an empty row is removed (its children move up a level
    under the row above); a row with text joins onto the end of the row above.
  - **Delete** at the end of a row joins the next row onto it.
  - **↑** / **↓** on a row's first or last line move to the row above or below.
  - **Alt+↑** / **Alt+↓** move the row, children and all, past its neighbour at the same level.
- **Toolbar** above the rows, each button with a hover card naming its key: **Bold**,
  **Italic**, **Underline**, then **Outdent**, **Indent**, **Move Up**, **Move Down**, **Line
  Break**. They act on the row being edited (the
  last one focused) and keep the focus there; one that cannot act there is disabled.
- **Pasting** several lines into a row reads them as an outline, so a Markdown or plain indented
  list from elsewhere comes in as rows (the rules under "What it reads"):
  their nodes become rows from the pasted row on, the first in the pasted row's place when it is
  empty, nested from the pasted row's level.
- **Header**: beside the close button, a **Help** button opens the Edit Outline help article in a
  new tab.
- **Footer**: **Cancel** and **Save**. Escape cancels. ⌘/Ctrl+Enter saves. Beside the buttons a
  quiet line counts what Save will do: "3 added, 1 renamed, 2 removed", or "No changes".
- **On a phone** the dialog rises as a sheet (see live-app.md "Working dialogs rise as sheets on a
  phone"), and the toolbar is the way to indent, outdent and break a line.
- **With the on-screen keyboard up** (a phone or a tablet) the dialog stays whole inside the
  visible area above the keyboard, its rows scrolling, the row being edited in view; moving the
  page or dragging the sheet never puts it under the keyboard (see live-app.md "A dialog stays
  above the on-screen keyboard").

**What it reads.** Pasted text, and the outline the rows are saved through (the root on the
first line, every other node a `- ` bullet two spaces deeper than its parent, a node's further
lines lined up under its text, its formatting as `**bold**`, `*italic*` and `<u>underline</u>`),
is read forgivingly, so a list pasted from elsewhere works:

- Blank lines are skipped. The first non-blank line is the root, whatever marks it (`- `, `# `,
  `1. ` or nothing).
- Bullets `- `, `* `, `+ ` and numbered items `1. ` / `1) ` nest by indentation (a tab counts as
  two spaces); a line with no marker counts as a bullet at its indentation, except a line
  directly under the root or a marked item (a bullet, number or heading) lined up with that line's
  text, which is a further line of its text.
- Headings nest by their `#` count: under a `#` root, `##` lines are its children, `###` lines
  theirs, and bullets under a heading nest one level below it.
- An indentation deeper than one level below the line above is read as one level below it, so a
  line can never skip a level. A second line at the root's level is read as a child of the root
  (a map has one root); for a heading, the deeper headings after it then read against it, so under a
  `#` root, a `#` section's `##` lines are that section's children.
- Bold (`**bold**` or `__bold__`), italic (`_italic_` or `*italic*`) and underline
  (`<u>underline</u>`) become the node's formatting. Other inline Markdown is stripped, keeping
  its text: `` `code` ``, links and task boxes (`[ ]`, `[x]`).
- An outline whose root row is empty can't be saved: Save is disabled, with "Write the root first".

**Saving** applies the whole outline to the map, as one change (one undo step):

- **Lines keep their nodes.** Each line is matched to an existing node, so its colour, size,
  icon, comments, actions and links stay with it:
  1. a child line whose text equals an existing child's text, under the same parent;
  2. else any existing node of the map with that text, which then **moves** to its new parent;
  3. else, among the parent's still unmatched children, the one in the same place, which is then
     **renamed**.
     Text is compared line by line, each trimmed, case-sensitively. The root line always keeps
     the root.
- **New lines become new nodes**, looking like their level (the same rule as a node added from
  the keyboard: a sibling's look, else a cousin's at the same depth, else the parent's), joined
  to their parent by a connector that looks like their siblings'.
- **A node whose line is gone is removed**, with the connectors pinned to it. If any node would be
  removed, Save first asks, inside the dialog: "Remove N nodes?" ("Remove 1 node?"), naming up to
  three of them, with **Keep Editing** and **Remove** (destructive). Remove saves; Keep Editing
  goes back to the text.
- A renamed node takes the row's text with its bold, italic and underline. A node whose text is
  unchanged keeps its formatting; if only its bold, italic or underline changed, those change and
  everything else (colour, size, links) stays. Text is compared without formatting, so a
  formatting change is never a rename: the count line reads it as "1 restyled".
- A moved node's old connector goes and a new one joins it to its new parent, in its new
  siblings' connector look.
- **When the structure changes** (a node added, removed or moved, or siblings reordered), **the
  map is laid out again** in its flow, in the outline's order (the order is the outline's,
  never the old drawing's), with the root where it was, its connectors re-anchored and other trees
  in the way moved aside, exactly as Tidy Map does. A balanced map deals its branches to the side
  with less, in order, weighing each branch by the room its whole subtree takes (by the branch boxes alone,
  every branch counted the same, and a big branch beside a small one left the map lopsided).
- A save that only changes text or formatting leaves every node where it is: no layout runs, so
  a hand-arranged map keeps its arrangement.
- Nothing changes and nothing is committed when the outline matches the map.
- The save keeps every surviving node's id, so collaborators receive the changes as ordinary
  element edits.

**Telemetry**: `UI` · `Opened` · `MindOutline` when the dialog opens (as the other dialogs), and `Element` ·
`Changed` · `MindOutline` on a save that changes the map.

## Round nodes

A mind node honours its **corner radius** setting; with none it is a soft
12 px box. A square node with a full radius is a circle, which is
how the bubble map template draws its bubbles while staying a live map. The
exported SVG uses the same radius.

The corner radius is **settable like a rectangle's**
([Corner radius](../008-canvas/corner-radius.md)): the context menu's Border
category offers the Radius grid (None, Small, Medium, Large, Full) on a mind
node, and a whiteboard's quick style panel offers its Corners row. An unset
node's grid highlights **Medium**, the preset that matches its 12 px default.

## Templates

Every mind-map template is built from mind nodes carrying their parent pointers
and the root's flow, and laid out by `layoutMindTree`, so a template is a live,
tidy map rather than a picture of one: select any node and Tab and Enter grow
it in place, and the new nodes look like the template's own.

A mind-map template is a **quick start, not a lesson**: a few short ideas to grow from, never a finished map that
shows how it ought to be done. Each holds one level of branches, or two at most, every label a word or two, with the
muted line under the map that names the two keys.

- **Blank Brainstorm**: one central idea and nothing else: a bold round root reading "Central idea", in the bubble
  flow. The [New Document menu](../013-workspace/new-document-menu.md)'s **Brainstorm** makes it.
- **Mind Map**: the bubble flow; "Weekend trip" in a bold round root, and four branches round it (Where, When, Who,
  Budget), each in its own hue.
- **Tree Mind Map**: the tree flow; "New project" in a bold root, three tinted branches (Goals, Tasks, Questions), one
  leaf each.
- **Bubble Map**: the bubble flow with round nodes and a single ring; "Our team" ringed by five one-word bubbles
  (Curious, Kind, Bold, Calm, Clear), each in its own hue.
- **Sitemap**: the downward flow; Home over the nav sections and the dashed footer and utility groups, each page carrying its route on its second line ([Templates](../008-canvas/canvas-and-palette.md)).

### A lone root opens selected

A tab whose only element is a mind node with no parent is a brainstorm about to start, so landing on it selects that
node (`loneMindRoot`): the first key typed names it (type-to-edit replaces "Central idea"), Tab grows its first branch,
and its toolbar offers Add Child.

- **Landing** is the editor opening the tab, as the document opens or as the tab is switched to, once its content has
  loaded; once per landing, so a selection cleared afterwards stays cleared.
- It holds wherever the tab came from: the New Document menu's Brainstorm, a `/new?template=blank-brainstorm` link,
  a start's pick (which already selects a template of one element), or a map pared back to its root.
- **Share roles**: only for a session that may write the node's label (`can.writeText`): an Editor, and a
  Participant, who grows maps too. A Viewer lands with nothing selected.
- Nothing else is selected for it, and nothing is changed: no edit, no undo step, nothing sent to the room.
- Log: `[mind] lone-root selected id=<id>`.

## Deleting

Deleting a node deletes its **branch**: every node under it and the connectors
between them go in the same undo step. A branch is one idea, the same reason it
moves as one (see "Moving a branch"), and a heading deleted from under its
points left those points floating as unconnected roots nobody meant to keep.
Undo brings the whole branch back.

- It applies to Delete / Backspace, the element menu's Delete, and a
  multi-selection's delete: each selected node takes its branch.
- A map that was **tidy** is laid out again in the same change (`relayoutAfterRemoval`), so the siblings close the
  gap the branch leaves and the parents re-centre; a hand-arranged map keeps every node where it is.
- **Cut** takes the branch too, and copies it first, so a paste puts the whole
  branch back. A Cut copies only what its delete takes: a locked node, or one on
  a locked layer, and the branch under it stay, so none of it is copied to be
  pasted twice. A plain **Copy** copies only what is selected.
- A **locked** node in the branch (or one on a locked layer) stays, as do the
  nodes under it, and becomes a root, as any protected element survives a
  delete.
- The **eraser** is a brush, not a delete: it removes only what it touches, and
  a child whose parent was erased becomes a root.

## Discoverability

A selected mind node's quick-add **"+"** leads with **Add Child** and **Add
Sibling**, each naming its shortcut in the hover card ("Shortcut: Tab", "Shortcut:
Enter"). Keyboard-driven expansion is worthless if nobody finds it, and a
hover card on a palette tile is read once, months before it matters. The "+" is
where every other per-element action already lives, so the two that grow a
mind map belong there too, and the actions work by pointer as well as by key,
which the shortcuts alone never did.

There is **no hint chip** under the selected node. One would announce the two
shortcuts to everybody forever rather than to whoever is looking for them, and a
centred one would land underneath the very "+" the actions live in.

## Element tour

While an Editor has a mind node selected, once its kind is opted in to (Settings › Tours › Show Me), the actions group's **Start Mind Map Tour** button offers the
[Mind Map tour](../007-editor/element-tours.md#the-mind-map-tour): Add Child and Add Sibling (with their keys), a
branch moved as one, and the Mind Map menu. A person node is the org chart's, with its own tour.

## What it is not

Not an auto-layout of anything else on the tab. Tidy growth re-lays out only
the map being grown, and only while that map is still exactly as the layout
left it; a hand-arranged map is never re-flowed by a keystroke. Arbitrary
diagrams keep the radial / tree re-layouts in Auto Layout
([Layout cleanup](../008-canvas/layout-cleanup.md)).

## Defaults

Each default below was applied where this spec is silent or qualitative, and holds until a human confirms it.
The code cites each by its id.

- **D26** Downward child gap: Free placement: `parent.y + height + MIND_CHILD_GAP_Y` (50, `MIND_SIBLING_GAP_Y + MIND_CHILD_GAP_X / 2`);
  the tidy downward layout uses the same gap (default).
- **D27** Balanced: which side first: Root: odd child count goes left (first child right); deeper: side of
  `cos(outward)` (default).
- **D28** Bubble fan: Free placement: `BUBBLE_STEP` 50°, order 0, +1, -1, +2, ...; radius = half-diagonals + 64; a slot
  on a sibling gives way downward (default).
- **D29** Non-mind elements in the way: Ignored: growth only avoids and moves mind nodes (default).
- **D30** A new root's flow and x: No `mindFlow` (tree); `x` of the node Enter was pressed on (default).
- **D31** Cyclic or dangling `mindParentId`: Iterative walks with a seen-set; a dangling pointer makes a root (default).
- **D32** Tab / Enter with several selected: Not growth; single selection only (default).
- **D133** Size of a root's first branch (no level yet): Element defaults capped at the root: `min(250, root.width)` ×
  `min(80, root.height)` (default).
- **D134** Which sibling / cousin a new node copies: The sibling Enter was pressed on, else the last child; else the
  first node at that depth, breadth-first (default).
- **D135** Which connector a new one copies: The first child's connector found (either direction), else the parent's own
  connector in (default).
- **D136** Balanced "side with less on it": Less total node height among the root's children on that side; a tie goes
  right (default).
- **D137** Tidy bubble ring radius: `max(r[d-1] + inner/2 + outer/2 + 64, Σ(max(w, h) + 18) / 2π)`, footprint `max(w, h)`
  (default).
- **D138** Non-text keys while a handoff captures: Swallowed (arrows, Delete, Home ...); Cmd / Ctrl / Alt and IME
  composition pass through (default).
- **D139** How far a grown node is revealed: `scrollIntoView` with a 300 screen-px side margin
  (`GROWTH_REVEAL_SIDE_MARGIN`) (default).
- **D140** Sibling order when positions tie: Document order (default).
- **D227** A converted node with several parents to take: The first reached breadth-first from the roots, in
  document order (default).
- **D228** A converted loop with no way in: Entered at its first node in document order, which becomes the root
  (default).
- **D229** The halo's line on a thin or borderless root: 1.5 px solid (default).
- **D230** The halo under a low-contrast border colour: mixed toward the paper's contrasting ink to 3:1 (default).
- **D709** Round beside Bubble: Round is a new flow; Bubble keeps its shape so every map drawn in it is unchanged
  (default).
- **D710** Round's rings: one to three rings round each node below the root, child i on ring i mod n, a whole or one
  and a half times the largest child's reach apart, the inner as small as fits to within 1.5%; the map's gaps
  throughout (default).
- **D711** Round's fans: level 1 uses the whole turn but 0.2 rad either side of the way back to the root; deeper levels
  fan 1.3 rad (about 75°) either side of the direction away from the parent (default).
- **D712** Round's search: each child planned for 36 directions round its parent; children swept round in steps of
  20 px along their ring (0.004 to 0.06 rad) (default).
- **D713** Round's ranks: who stands behind is decided with each branch counted as a disc of its reach; every choice
  with no two back branches neighbours is compared up to 18 branches; above that none and every second are, and the
  best of them is improved one branch at a time; ties go to the fewer back branches, then the first in reading order
  (default).
- **D714** Round's shadows: the outline is the convex hull of the branch's boxes; a shadow is read from the root's
  centre and from the middles of its four faces, the widest counting; a line keeps half the sibling gap from a box
  (default).
- **D715** Round's notch: a back branch slides out along its seam in steps of 8 px, then settles to 1 px; a seam with
  no line through it from any of the root's faces is opened by 0.01 rad at a time, to 0.12 rad at most; a branch may
  stand up to 0.15 rad from the direction it was planned for, planned again at most ten times; a placement the checks
  refuse falls back to a single rank, then to rings (default).
- **D716** Round's open sides: a front branch's far side and a back branch's near side are open by 0, whole
  flowers; chosen by the owner from the rendered variants over 45°, 60° and 90°.
- **D717** Round's lines on whole pixels: a line within a pixel of a box's diagonal may leave by either face once
  positions are rounded, and both are kept clear (default).
- **D718** Round's kept branches: a branch that no longer fits where it stands moves out along its direction in steps of
  8 px, and to either side by steps of 8 px along its circle up to 0.2 rad, the nearest place that fits taken first;
  out at most its own reach (default).
- **D719** Round's drawn flowers: a kept branch's flower is the plan, of any kind of place (front, back, whole) and for
  the direction it stands in or one step of 10° either side, that puts each of its children within 1 px of where it is
  drawn; a flower that matches none (it grew) is planned whole, for the direction it stands in. Branches placed afresh
  are checked where they are drawn, on whole pixels, so they are kept exactly (default).
- **D851** Which mind nodes Mind Node converts again: only a lone one, with no parent and no children; a node in a map
  keeps its place, so re-picking Mind Node never rejoins a map along its other arrows (default).
