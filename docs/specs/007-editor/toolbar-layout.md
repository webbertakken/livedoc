# Toolbar layout

Status: shipped

## The two lines

The editor has **no header bar and no tab bar**. All of its chrome sits in [toolbar groups](../004-interface-design/toolbar-group.md)
on two lines over the canvas, a top line and a bottom line, each a single row while the window is wide enough
("When a line runs out of room"). The canvas runs the full height of the window under them.

```
 ┌‹ ◆ │ ☰ │ ⬡ Structured ▾┐        ┌ the Palette strip ┐        ┌🔍 ⚙ ◐ │ Copy Present Share │ Sign in┐

 ┌Map┐
 └───┘
 ┌↶ ↷ │ Session │ Mode │ Collab │ Layers Theme │ − 100% + ┐  ┌ Sketch's dock ┐  ┌◉ Name EDITING │ ⬡ Tab ⋯ │ ⧉ 7 │ ●●● │ +┐
```

### The top line

- **Left: the brand group.** In order: **Back** (a back caret and the logo, one link), a divider, the menu button
  (☰, the Explorer popover, "The Explorer and the other panels"), the mode switch. The tab's name is no longer here
  ("The tab's name").
  - **Back** goes to the Explorer place the document was opened from
    ([Explorer structure](../013-workspace/explorer-structure.md#back)); in a workspace workbench frame it goes where the
    document was opened from, replacing the frame's separate Back button
    ([Workbench embeds](../013-workspace/workbench-embeds.md#what-renders)). Its name is "Back to the Explorer" (in a
    frame, "Back"), with a hover card.
  - In a workbench frame with document scope there is no Explorer in the frame to go back to: Back opens the Explorer
    in a new tab, named "Back to the Explorer (opens in a new tab)", its hover card saying so.
  - The caret is a chevron 8 × 14 px, a 1.75 px round stroke in the chrome's muted ink (slate-500, slate-400 in dark),
    8 px before the logo; the logo is the brand mark alone, 24 px, **without the wordmark**, tinted by the tab's theme
    as today ([Brand mark](../004-interface-design/brand-mark.md)). Caret and mark are one hit area, the tool line's 32 px tall
    ([Sizing](../004-interface-design/sizing.md#the-editors-toolbars)), with the group's hover fill.
  - Back looks and answers the same wherever the editor runs, the app or either workbench frame: the caret, the hover
    fill and ink, the focus ring, and the logo's assembly, fan and press across the whole hit area.
- **Centre: the Palette strip** (below), or Sketch's dock when it sits at the top ([Sketch mode](../023-draw-mode/draw-mode.md)).
- **Right: the actions group.** In order: Search, Settings, the appearance toggle (the `ChromeControls` trio, icon
  only; **Button Labels** names them, [User preferences](user-preferences.md)), a divider, the document actions that
  apply (Start Tour while offered, the **Workshop control** for an Editor on a general unlocked tab
  ([Workshop control](../012-collaboration/workshop-mode.md#the-control)), Make a Copy, Present, Share or Share Form), a divider, then
  Report a Bug and the account control (Sign in, or the account menu) side by side
  ([Report a Bug entries](../004-interface-design/report-a-bug-entries.md#beside-the-account)); in a workbench frame,
  which draws no account, Report a Bug stays in the trio, after Search. Each keeps its own rule for who sees it ([Live app](live-app.md)).
- **Share is an icon button** like Search, Settings and Report a Bug (Webber, 2026-11-29): the same size, the share glyph,
  named "Share" in its hover card and accessible name, and beside its icon only when Button Labels is on
  ([Share button](../004-interface-design/share-button.md)). Share Form, its form tab's stand-in, is the same button.

### The bottom line

- **Left: the tools group**, the bottom cluster moved from the right: Undo and Redo, the Session strip, the mode's
  strip, Collaborate, Layers and the Theme & Canvas brush, Zoom, in that order, each part after a divider
  ([Live app](live-app.md)). Its popovers hang above their buttons as before. The **Map** keeps its default corner,
  bottom left, stacked above this group ([Minimap](../008-canvas/minimap.md)); the Quick style panel keeps its
  collision rule, which lands it just above the Map when both are shown ([Quick style panel](../008-canvas/quick-style-panel.md#collisions)).
- **Centre: Sketch's dock** when it sits at the bottom, on the line, not lifted above it.
- **Right: the document group.** In order:
  1. the document's **share-state icon** (the 28 px badge, [The top bar's middle](live-app.md#the-top-bars-middle)), its
     **name** (click to rename, for someone who may) and the **role pill**, as they were in the header;
  2. a divider, then the **active tab** as a tinted segment, which never shortens: its kind glyph, then the **tab
     stack**, then its tab menu (⋯).
     - The **kind glyph** renames the tab in place, for someone who may change the document's tabs: a button named
       for the kind it renames ("Rename Board tab"), its hover card headed by the kind ("Board tab", or "Diagram
       tab, in Sketch mode") over "Click to rename it." For anyone else it is a glyph named by its kind, in its hover
       card and to a screen reader ([A tab's kind is always findable](editor-modes.md)).
       Why: the glyph is the tab's only visible mark of its kind; naming it there keeps kind found without a new control.
     - The **tab stack** is one button: the tab's name, a stack glyph and the number of tabs in the session's scope.
       A press opens the **tab list**. It is named by its words and what it does: "Tab 1, all tabs (3)".
     - While the tab is renamed, its name field takes the segment's place.
  3. a divider, then the **contributors**: the avatars of everyone else in the document, up to three, then **+N**. A press opens the
     same tab list. Not drawn while nobody else is here;
  4. **Add tab** (+), for someone who may add tabs: it opens the **add menu**, **Tab**, **Board**, **Sheet**,
     **Dashboard** and, in a document stored on LiveDoc, **Text document** and **PDF from a file**
     ([Kinds outside the canvas](../006-document/kinds-outside-the-canvas.md#the-tab-strip)), below or above it as there is room, styled as the mode menu (28 px rows with each one's mark)
     ([Editor modes](editor-modes.md#where-the-mode-lives)). A menu button (`aria-haspopup="menu"`, named "Add
     tab"), its rows `menuitem`s, arrow keys, Home, End, Enter, Space and Escape as every menu.

### The tab list

The one place every tab is seen and switched to. A popover hanging above the button that opened it (the tab stack or
the contributors), arrow at that button, kept 12 px inside the canvas, in the menu surface ([Menus](../004-interface-design/menus.md)).

- **Header**: "Tabs" and the count; on the right, how many people are here ("3 people here"), when anyone is.
- **Find a tab**: a filter field, when there are more than five tabs; typing narrows the rows by name.
- **Rows**, in document order, with [tab folders](../006-document/tab-folders.md) as headings (glyph, name, count)
  and their tabs indented under them: each row is the tab's kind glyph (its tooltip and screen-reader text naming the
  kind), its name (cut short with an ellipsis), and
  the [presence stack](../012-collaboration/collaborator-enhancements.md) of who is on it. The active tab's row is
  tinted and carries its tab menu (⋯). Pressing a row switches to that tab and closes the list.
- **Footer**: **New Tab**, **New Board**, **New Sheet**, **New Dashboard** and, where the add menu offers them,
  **New Text Document** and **New PDF From a File** (the add menu's rows), for someone who may add tabs.
- Rows drag to reorder and into or out of a folder, and rename on a double-click, for someone who may change the
  document's tabs; every other tab-bar gesture lives here too, so nothing the tab bar did is lost.
- It is a menu: the arrow keys walk the rows, Enter switches, Escape closes and returns focus to the button that
  opened it ([Menus](../004-interface-design/menus.md)).

### When a line runs out of room

Each line is one row while its groups fit side by side with an 8 px gap. A line's **centre toolbar** (the Palette strip
or Sketch's dock on the top line, Sketch's dock on the bottom line) sits on the line between the line's two side groups,
by one rule for both lines:

1. **Centred** on the line, while it fits centred: 8 px or more clear of both side groups.
2. Else **between the groups, off centre**: as near the centre as it can be while it keeps 8 px clear of each side
   group, still on the line.
3. Else the document name shortens (bottom line), down to 72 px, with an ellipsis, and the Palette's tiles drop as
   they already do ("Decided in review"), until the toolbar fits between the groups, still on the line.
4. Only when even the Palette's fewest tiles (or the whole of Sketch's dock) do not fit between the groups does the
   centre toolbar move to a row of its own, just inside the line (under the top line, above the bottom line),
   centred, and the side groups keep their corners.

The active tab never shortens. On a phone ("On a phone") the same order runs, and the document name is not drawn.
The order runs again whenever the room changes, whatever the editor started at: a window, pane or workbench frame
that grows from a phone's width to a computer's brings the centre toolbar back onto the line wherever it fits there.

## What

The editor's one panel layout, on every device (see "One layout" for the retired Floating
layout). The Palette is a single horizontal strip pinned to the top centre of the canvas, the way
Excalidraw's tool bar works. In Pages, and in Structured with the Workshop control on, the strip is the **category bar**
(below): the mode's categories, each opening a flyout of its tiles. Structured and Plan tabs keep the category picker
and one category's tiles:

```
 ‹◆ ☰ ⬡  ┌──────────────────────────────────────────────────────────────────────┐
    │    │ [↖ ▾] │ Shapes Write Draw │ Diagrams Concepts Layout │ Icons … │ [🔍] │   Pages, Workshop on
    ▼    └──────────────────────────────────────────────────────────────────────┘
 ‹◆ ☰ ⬡  ┌──────────────────────────────────────────────────────┐
          │ [↖ ▾] │ [Popular ▾] │ □ ○ ◇ T → ▤ … │ [⋯ ▾] │ [🔍] │                  Structured
          │ [↖ ▾] │ [Cards ▾] │ □ ◇ ○ → ─ ✎ A ▤ … │ [⋯ ▾] │ [🔍] │                  Plan
          └──────────────────────────────────────────────────────┘
    Explorer        (Undo/Redo, Layers, zoom: the tools group, bottom left)
```

- **Top left, before the strip: the brand group** ("The top line"): Back, the menu button and the editor mode
  switch ([The mode switch](editor-modes.md#the-mode-switch)). The switch shows the mode's icon and name; on a
  phone, its icon alone. The tab's name is on the bottom line ("The tab's name"). In a workspace workbench frame
  Back goes where the document was opened from
  ([Workbench embeds](../013-workspace/workbench-embeds.md#what-renders)).
- **Left: the selection mode.** The canvas-tool picker (Select / Hand /
  Eraser / Format / Laser / Spotlight / Isometric / Zen (Avatar only while in it), [Tile grids for the palette dropdowns](../004-interface-design/dropdown-tile-grid.md))
  as a compact icon trigger, opening the banded tile grid.
- **Then, in Pages and with the Workshop control on, the category bar** ("The category bar").
- **Then, in Structured and Plan tabs, the category picker.** The same banded category grid ([Palette top-level categories and bands](../010-palette/palette-top-level-categories.md)),
  as a compact trigger showing the current category's glyph and name. It
  sits directly before the tiles it chooses, so it reads as their label.
- **Then the current category's first twelve tiles** (Structured and Plan tabs; fewer on a narrow window, see "Decided in review"), icon-only, each with its
  hover card, shortcut letter, drag-to-place, theme tint and pressed state. They
  are the Palette's tiles (`palette-tile-defs`, arranged by the mode's palette layout, [Editor modes](editor-modes.md#the-palette-per-mode)),
  rendered by the shared `PaletteTile`, so the strip and its popovers stay alike.
- **Right: More (⋯ ▾)** (Structured and Plan tabs), when the category has more than the strip shows.
- **Far right: Search** (a magnifier), in every mode's strip but an event-storming board's (see
  "Search: every element type"). Sketch mode shows its dock instead of the strip, so it has none.

## The category bar

Pages, and Structured with the Workshop control on, show their **categories** on the strip rather than one category's tiles, the way
the Icons category always showed its groups: the strip is a short row of named places, and each holds its tiles in
a flyout. Finding a tile is one look along the bar, not a trip through a picker, and the strip never changes width
under the pointer as a category is switched.

### What is on it

- **One button per category**, its glyph and its name (13 px, medium), in the mode's layout order
  ([Editor modes](editor-modes.md#the-palette-per-mode)), a hairline divider between the bands (Common, Structure,
  Decorate, Dynamic, Collaborate). No hover card: resting on a button opens its flyout, which names it.
- **Names are one word**, never more: a layout's longer name gives way on the bar (`barLabel`): My shapes reads
  **Library**.
- **No Popular.** With every category one press away, a pick from across them adds nothing. The layouts keep their
  Popular entry; the bar leaves it out (`barCategoriesFor`).
- **Write and Draw are two categories**, each its own button, where both are offered (Structured). They were
  once one button named Draw, but more than half of what it held was words and comments (Page, Text, Note,
  Annotation, Pointer note, Callout, Comment, Action), so the name no longer said what was inside. Write holds the
  words and the notes about the canvas; Draw holds only what is made by a stroke or a drag: the pens, Polygon, Arrow
  and Line.
- **Structured splits Build into Diagrams and Layout**: **Diagrams** holds the structures that grow as you type (Mind
  node, Org chart, Flowchart, Sequence, Table, Entity), **Layout** what arranges and labels them (Lane, Frame,
  Stack, Boundary, Timeline, then Diagram key, Card, Badge, Step number), after Concepts: what you build comes first, the ideas laid out beside it, then what it is arranged in. Fifteen tiles under one name mixed what
  you build with what you build it in. Pages has **no Build**: its three page tiles moved beside their neighbours, the Stack
  into Components and the Timeline and Table into Data.
- **Session** (the Workshop control on): the Collaborate categories Tools, Record, React, Selection Mode and Navigate gathered
  into one category, browsed as Icons is (the two-pane browse, below), searchable across all of them. **Ask** keeps
  its own button beside it: putting a question to the room is the session's main act, not one of its tools.
- **The bars:**

  | Mode                    | Bar                                                                                            |
  | ----------------------- | ---------------------------------------------------------------------------------------------- |
  | Structured, Workshop on | Shapes, Write, Draw · Diagrams, Concepts, Layout · Ask, Session · Icons, Stickers, Tech, Media |
  | Pages                   | (Logo,) Shapes, Write · Concepts, Components, Devices · Icons, Stickers, Media · Data          |

  Library joins after Shapes while the person has a [shape library](../013-workspace/shape-libraries.md) to place
  from, as My shapes does in the picker.

- **Names fit or go.** The bar shows its names while the strip, named, fits the room the centred strip may take
  (the editor's width less the wider of the top line's side groups, the brand group and the actions group,
  measured, on both sides); otherwise the glyphs alone (`useBarLabels`). Measured, not estimated: the side groups
  change width with the mode's name, the document actions that apply and Button Labels, and an estimate let Pages
  mode's bar run under them. **Too wide even bare**, as on a tablet (768px), the strip takes a row of its own
  ("When a line runs out of room", measured the same way); it returns to the line once there is room. A phone always shows the glyphs, 44 px apart, and the bar swipes
  sideways while the selection mode and Search stay put (the tile rail's rule, "On a phone"). A swiping rail (the bar,
  the tile rail, an article's dock) fades the edge with more beyond it over 20px (`scroll-edge-fade`, a scroll-driven
  mask where the browser has them), so a glyph cut by the edge reads as more to swipe to, not a stray sliver of an
  icon; an edge with nothing beyond it stays sharp.
- **The open category** is pressed (the brand tint) with a short brand bar under it.

### Opening a flyout

- **A mouse resting on a button for 120 ms opens it**; sweeping across the bar on the way to the canvas opens
  nothing. While one is open, pointing at another category moves the flyout there at once, sliding to the new
  button over 200 ms (the `short` motion token), as a menu bar does.
- **Leaving both the bar and the flyout closes it after 300 ms**, so a diagonal path from a button into the flyout,
  across the gap or a corner of the canvas, keeps it. It stays open while a tile is being dragged out of it
  (closing would unmount the tile mid-drag; it closes on the drop), faded to 30% and letting a drop over it land on
  the canvas it covers (`data-drop-through`, read by the canvas's drop guard; not `pointer-events: none`, which on a
  drag's own source stalls the drag), and while its search field holds a query.
- **A click or a tap opens it too, and pins it.** A category opened by a press (a click, a tap, the keyboard) is a
  deliberate open: moving the pointer away doesn't close it; an outside press, Escape or using a tile does, and
  pointing at another category still moves it there, pinned as it was. A click on a category the hover already opened
  pins it; a second tap (a touch or a pen, as on a phone) or a second press from the keyboard closes it, while a second
  mouse click keeps it, since the hover opened it.
- **The keyboard:** Left and Right walk the bar (wrapping), and an open flyout follows the focus. Down, Enter or
  Space opens a category with its first tile focused. In a flyout the arrows walk the tiles by position across its
  groups, Home and End jump to the ends, Escape closes it and hands the focus back to its button.
- **One menu at a time:** a flyout is a strip menu ("One menu at a time"); opening Search or the selection mode
  closes it. Using a tile closes it, so the canvas is clear.
- **Above the canvas chrome:** while a flyout (or More, or Search) is open the strip rises to the popover layer
  (`--z-popover`), so what hangs from it sits over an element's toolbar, the style panel and the start panels.

### The flyout

Hung centred under its button (spanning the screen between the gutters on a phone), capped to the window and
scrolling when long:

- **A header:** the category's glyph on a soft brand plate, its name, one line on what it is for, and its tile count
  as a `CountBadge` ([Counts are badges](../004-interface-design/counts.md)).
- **Its tiles in named groups**, each a small heading with a hairline, the groups where the category's fixed
  dividers fall ("The strip's order and dividers"), named by the tile that starts each (`Basics`, `Flowchart`, `More
Shapes`; `Pens`, `Outlines`, `Connectors`; `Diagrams`, `Layout and Parts`; `Charts`, `Meters`; `Desktop`,
  `Mobile`; `Pictures`, `Embeds`, `People`; ...). A category shows its groups only when every one is named, else one
  block, so a layout whose dividers fall elsewhere never shows half its groups headed and half bare.
- **Pictures or cards**, by the palette's own rule ([Rows, not tiles](../010-palette/palette-top-level-categories.md#rows-not-tiles-for-most-categories)):
  Shapes as a five-column grid of 72 px picture tiles with their names under them; every other category as cards,
  the glyph on a plate beside the name and its one-line blurb, two to a row (one, in a narrower flyout, for a
  category of three tiles or fewer, such as Media). A shortcut shows as a key cap beside the name.
- **A footer** saying what the pointed-at tile does and its key, without the hover card's wait; before anything is
  pointed at, "Click to add one, or drag it onto the canvas." ("Tap to add one, …" on a touch screen). A tile's blurb or description that names a click says it the touch screen's way there too ("Double-click to
  look underneath" reads "Double-tap to look underneath"; `PointerWords`), each wording shown for its own pointer. It is **one
  fixed height** whatever it says, room for the name and two lines of description (`FLYOUT_FOOTER_HEIGHT`, 69 px),
  a longer description clamped to two lines: a footer that grew and shrank with each tile moved the flyout's edge
  under the pointer as it travelled.
- Under Minimal Chrome ([Power user mode](power-user-mode.md)) a picture tile shows its icon alone, named by a
  Tooltip; a card keeps its name, which is its content.
- Every tile places, arms, drags onto the canvas (with the canvas ghost), shows its armed and refused states and
  draws in the tab theme's tint and finish, as the strip's own tile does (`useTileGlyph`, shared with `IconButton`).
- **Widths:** 26rem for a picture grid, 36rem for two columns of cards, 19rem for one, 37.5rem for a catalogue's
  two-pane browse.

### A tile's side panel

A tile with presets (Card, Badge: [Card presets](../009-elements/card.md)) or an opener opens a **side panel**: a
second popover beside the flyout, lined up with the tile, so the flyout stays open behind it as a submenu's parent
does. It opens on the side of the tile's own column (a right-column tile to the flyout's right, a left-column one
to its left), against the tile itself over the other column where the window has no room, and rises to stay inside
the window. Resting on the tile for 150 ms opens it, a press opens it at once, a second press closes it, and
resting on another tile closes it. On a phone it lies over the flyout. Its header names the tile and says what can
change after a preset is placed; its presets are one column of cards, placing and dragging as any tile.

### Icons, Stickers, Technology and Session: two panes

A catalogue's flyout browses as **two panes** ([Browsing the palette by category](../010-palette/palette-category-browse.md)):
the groups down a 188 px rail on the left, each its glyph, name and count badge, the open one raised with a brand
edge; the open group's entries on the right under a sticky heading with its count badge; one search across the
top that cuts across every group ("Results for “…”"). Nothing to drill into or back out of. The panes keep one
height, so switching group never moves the flyout. Each reopens on the group it was left on, for the page load
(`BrowseMemory`); a query is not kept.

## Search: every element type

A strip shows one category at a time, so finding an element means knowing which category holds it.
**Search** finds it by name instead, across every category, and across the other modes too.

- **Where:** the last control on the strip, after More (and after Plan's Edit Cards and
  Plan's Edit Cards), behind a divider, with a hover card ("Search Elements"). On a phone it
  stays put beside More while the tiles swipe.
- **Not on an event-storming board:** the notation is the palette there, as the board hides the
  pickers. Sketch mode has no strip, so no Search.
- **Opening it clears the way**: a tile armed to place is let go (its "Click to drop" banner goes), and the
  session timer's pill stands aside while the panel is open, since both sit where the panel hangs.
- **The popover** hangs from the button's right edge like More's, 26rem wide (spanning the
  screen between the gutters on a phone), and is capped to the window, scrolling when long. It is a
  strip menu: opening it closes any other (More, the pickers), and a press outside or Escape closes
  it; Escape hands the focus back to the button that opened it (a press leaves focus where it landed), where it
  had fallen to the page. **S** opens it too, wherever the strip is shown (an editor, not an
  event-storming board, the chrome not hidden); everywhere else S keeps its old meaning, the legacy
  alias of Select. The field's clear button (×, once there is text) clears the query and returns to
  the tab's own types. Opening it focuses its search field (not on a phone, where focusing raises the keyboard over
  it).
- **What it searches:** the element **tiles** (`PALETTE_TILES`) of every mode's palette layout,
  each once however many categories hold it. **Icons, Stickers and Technology** are searched too,
  entry by entry, as their categories' own tiles (`palette-dynamic-tiles`, `palette-catalogue-search`):
  each catalogue at most **15** best matches (five rows; its category has the rest, with its browse),
  merged with the element tiles of the same section by how well the name matches (exact, prefix, substring, then keyword only; element tiles first among equals), so "chart" leads with the charts, not the flowchart shapes that only carry the word. A catalogue is this mode's when the mode's
  palette offers its category (Icons and Stickers in Structured and Pages, Technology in Structured)
  and another mode's otherwise. Before anything is typed, the entries already on the tab list with
  the element types (an icon or a technology mark is an icon shape carrying its id, a sticker a shape
  carrying its sticker id). The catalogues load as a chunk of their own; the popover asks for it on
  opening and fills in when it lands. My shapes stays in its own category: it is the person's
  libraries, not a catalogue of the product.
  **Sketch mode's markers** join them: Sketch has no palette layout (its pens are the dock's), so its
  Marker 1, 2 and 3 are built as tiles when the popover opens, from this browser's pens, each in
  its colour and width (`palette-marker-tiles`). They are always another mode's, since the strip is
  never shown in Sketch. Picking one picks the pen up as the dock does, held until another tool,
  Escape or a mode switch ([Sketch mode](../023-draw-mode/draw-mode.md#pens)). The dock's other
  tools are the palette's own already (Text, the shapes, the eraser), all but the Path tool, which
  the search does not offer. A
  tile matches on its name, label, blurb, description and the same synonym line the global Search
  panel uses ("database" finds the cylinder, [Canvas and palette](../008-canvas/canvas-and-palette.md#search-panel)),
  ranked exact name, then name prefix, then name substring, then keyword only; ties keep palette
  order. The image-upload tiles are left out where the editor has none, as everywhere else.
- **Two sections:**
  - **This mode's elements** first, as the palette's tile grid, drawn from every tile the current
    mode's layout offers (Plan's Cards follow the document's item types, as on the strip).
  - **Other modes**, below, as an accordion titled **"Elements From Other Modes"**, with a
    count: the matching tiles no category of this mode offers, from the other modes' layouts and
    the event-storming notation. **Closed by default** each time the popover opens: modes are
    tailored on purpose, so the rest is one deliberate click away, never hidden. Opened, it stays
    open while typing. It is absent when nothing outside the mode matches.
  - **Plan's own elements**, last, as an accordion titled **"Not Available in Structured
    Mode"** (the current mode's name), with a count, closed by default and absent when empty like
    the one above. These are the tiles of Plan's own categories (Cards, Boards, Metrics,
    Visualisations, Sheet): made for Plan's boards and views, so only a Plan tab adds them. They are
    listed so a search for one still finds it and says where it lives, but each is greyed out
    (`aria-disabled`, no press, no drag) with "Only on Plan tabs" in its hover card. A Plan tab
    itself has none here. Its line: "Made for another mode's own tools, so only that mode adds them."
- **Before anything is typed** it lists only the element types **already on the tab**, under a
  small "On This Tab" label, each once, in layout order (other modes' ones in their accordions, as
  ever): the popover stays short, and the tools a tab is actually built from are one click away.
  Listing the whole mode made a popover taller than the window. A tile and an element meet on a
  **signature**: the element type plus the creation-time choice the element records (a shape's
  kind and its session tool, reaction, selection mode, estimate scale or plan view; a sticky's
  workshop kind; a pen; an embed's provider; a line's missing ends). Where the element does not
  record the choice (a board's preset, a card's type) the first tile in layout order stands for
  them all. Tiles that place no one element type (the icon, sticker and tech catalogue tiles, the
  shape pen, a board's header widget, the hero and avatar composites) never list here. An empty
  tab shows the shared empty state "No elements on this tab yet" ("Type to find any element."); one holding only
  other modes' types, "No Structured elements on this tab yet" (the mode's name).
- **Nothing matches:** the mode's section shows the shared empty state
  ([Empty states](../004-interface-design/empty-states.md)), pointing at the accordion when that has matches ("No
  Structured elements match “pie chart”", "Other modes have 3 below."); with neither, "No elements match “<words>”" with
  **Clear Search**.
- **Its heading** is "Search Elements", as More's is the category's name; the field reads "Search
  elements". The accordion's line under its title: "Elements other modes offer. Any of them works
  here too."
- **Using a tile** from this mode's section or Elements From Other Modes runs the tile's own handler (the same `PaletteTile`, so
  drag-to-place, the pressed state and tinting are the palette's), and closes the popover so the
  canvas is clear. **Enter** in the field uses the first result of this mode's section (Elements
  From Other Modes' first, when that section is empty and the accordion is open); never an
  unavailable tile.
- **Nothing is stored:** the query and the accordions reset each time it opens.
- **Telemetry:** `UI`/`Opened`/`ToolbarSearch` when it opens and `UI`/`Opened`/`ToolbarSearchOtherModes`
  and `UI`/`Opened`/`ToolbarSearchUnavailable` when each accordion opens. Placing an element reports as any palette add does.
- **Cost:** the candidate tiles are a few hundred static entries; the match is a linear filter and
  sort over them per keystroke, only while the popover is open, and the popover mounts only while
  open. The on-tab list is one pass over the tab's elements into a set of signatures, then one
  lookup per tile. The catalogues add a linear rank over their entries (123 icons, 225 stickers and
  70 technology marks today): measured at 0.4 ms for a query matching most of them, the element
  tiles 0.2 ms; tests hold both under a frame.

## More: the rest of the category

The picker's strip only (Structured, Plan): the category bar has no More, since every category's whole body is its flyout.

A strip has room for about a dozen tiles. Shapes fits; Icons (~180),
Stickers and Technology do not. More opens the current
category's full Palette body in a popover hanging from the More button's own
right edge: search, collapsed groups, everything. The popover is
wide (26rem) rather than tall, so a body rarely has to scroll. Picking a tile
from it closes it, so the canvas is clear to draw on; switching category
closes it too, since it was showing the old one. Opening it focuses the body's
search field, when the category has one, so typing filters straight away (a category that loads
its catalogue a moment later focuses the field as soon as it appears); on a phone it does not,
because focusing would raise the keyboard over the popover.

More appears when the category has more than twelve tiles, and always for
Icons, Stickers, Technology, Behaviour and My shapes, whose bodies carry
more than tiles (search, group browsing, the person's libraries; My shapes has no strip tiles
of its own, so More is its only way in). It sits outside the
animated tile rail, so it rides the rail's width change.

**Icons, Stickers and Technology show their groups** where a strip shows their tiles (no mode's strip does since
the category bar; their flyouts browse in two panes): the strip's tiles
for one of them are its browse groups (the Icons groups, the Sticker groups, the Technology providers),
each drawn as an opener rather than a tile (its first entry with a chevron, as the strip's pickers are, so it reads
as a group to open rather than an icon to drag) with the group's name on its hover card, in the browse's own order. Pressing one
opens a popover centred under that tile (on a phone it spans the screen, as More's does), showing **that group's
entries alone**, headed with the group's name: no search and no breadcrumb, since the strip is the way between
groups (More, on a desktop, keeps the whole browse with its search). Pressing the open group's tile again closes it. Picking an entry
closes it, as More's does. The groups and their entries are the browse's
([Palette category browse](../010-palette/palette-category-browse.md)), so the strip and the More body never
disagree.

**On a phone More shows only for My shapes**, whose library picker has no strip tiles of its own: every other
category's strip already holds all of it (the whole category swipes, and the three catalogues hold their groups).

## The strip's order and dividers

The strip shows a category **in its own order**, always: the first tiles that fit, the rest behind
More. **Using a tile never reorders it** (an earlier version brought each used tile to the front,
which moved things under the pointer after every add; it is gone, its stored list with it).

**Fixed dividers** split a category into its groups of related tiles (a tile's `dividerAfter`):

- **Shapes**: the basics (Square, Circle, Diamond) | the flowchart shapes (Cylinder to Stadium) |
  the rest (Cloud to Bubble).
- **Write**: Page, Text | Note, Annotation; Structured's adds Pointer note and Callout to the notes, then Comment,
  Action as a third group, **Comments**.
- **Draw**: Freehand, Shape Pen | Polygon | Arrow, Line.
- **Build**: Mind node, Table | Lane, Frame, Timeline.
- **Diagrams** (Structured): Mind node, Org chart, Flowchart, Sequence, Table | Entity.
- **Layout** (Structured): Lane, Frame, Stack, Boundary, Timeline | Diagram key, Card, Badge, Step number, headed
  **Containers** and **Parts** in the flyout.
- **Components**: the cards (Code, Checklist, Entity) | the website blocks.
- **Devices**: desktop (Browser, Monitor, Laptop) | mobile (Phone, Tablet, Foldable, Watch).
- **Media**: Image | the embeds | Avatar.
- **Data**: the charts (Pie, Bar, Line, Legend) | the meters (Progress, Donut, Rating).
- **Behaviour**: the Selection Mode buttons | everything else.
- **Event Storming**: the notation | Hotspot.

Popular divides where its tiles' own groups do (after the Diamond), and the Icons / Stickers /
Technology catalogues have none. A category
has two at most. A divider shows only between two tiles both on the strip, and on a phone's
swiping strip only while a tile on each side of it is at least partly in view: scrolled to where
the tiles after it are out of sight, it is hidden, never left standing at the strip's edge beside
More's own divider (`useEdgeDividers`, re-checked as the strip scrolls or resizes). They take room, about
a fifth of a tile each: a category that fits whole with them shows them; one whose tiles fit only
without them drops them before any tile; one that overflows shows as many tiles as fit with their
dividers between them, so a divider costs a tile only when the strip's spare part-tile can't hold
it (a 430px phone shows four of Structured's Popular and the divider after the diamond, not three).

The chosen category lasts the page load: the strip is hidden rather than
unmounted while zen or the welcome flow hides the chrome. Nothing is stored,
so a new page load starts on the mode's landing (Plan's Cards, or Boards while the tab has no board).

## The tab's name

- The open tab's name is in the document group's **active tab** segment, bottom right ("The bottom line"), after
  the tab's kind glyph, in every mode: Sketch, Structured, Pages and on Plan tabs alike. It is the chrome's ink, 14 px at regular weight
  (never bold), never shortens ("When a line runs out of room"), and follows a rename at once. The brand group, top
  left, carries no name.
- A board, Sheet or view filling the tab (or maximised) keeps its own name in its own header, so the segment always
  holds the tab's name ([It respects the chrome](../026-plan/plan-board.md#maximised-board)).
- A click (a tap) on the name opens the tab list: the name, the stack glyph and the count are one button.
- The kind glyph before the name renames the tab in place, for someone who may change the document's tabs: Enter
  or leaving saves, Escape puts it back; up to 60 characters. The tab menu's **Rename**, the command palette's
  **Rename Tab** and the tab list's double-click and `F2` rename it too.
- Why: the tab's name is what people reach for to see and switch tabs, far more often than to rename one, and a name
  that renamed on a click left the tab list behind a small separate button. Decided by Webber.
- A Dashboard's name riding in the segment ([Plan tabs](../026-plan/plan-tabs.md) "Its name in the active tab") keeps
  its own rename on a click, and sits before the stack, which then shows only the glyph and the count.
- On a phone too: the active tab is drawn there; only the document's name is not ("On a phone").

## The Explorer and the other panels

There is no Explorer **panel** floating in a corner. A **menu button** (☰) in
the top-left corner of the canvas toggles the real Explorer open as a
popover hanging under it, and closed again. The popover hangs from the
button's left edge (`computeDockAnchor(..., 'button')`).

Layers and Collaborate open as **popovers over their bottom-row
buttons** ([Live app](live-app.md)): they are not corner panels. Every
other panel (AI, the minimap, Poll, Vote and the tool panels) docks in its corner
([Panel docking](panel-docking.md)). Layers and Collaborate render outside
the corner layer, since a popover positions against the canvas and a corner stack would move it.
A popover opening up from a bottom-row button (Layers, the Vote, the Poll) grows no higher than 8 px under a
toolbar across the canvas's top whose span meets its column, the strip or Sketch's dock (`usePopoverTopClearance`), and
12 px from the canvas's top otherwise: on a phone the strip spans the width, and a tall panel ran up under it with its
header hidden.

## One menu at a time

The strip's menus (selection mode, category, More, Search) and the Explorer popover
are menus: opening one closes whichever other is open, and a press anywhere
outside closes it. The strip stops `pointerdown` from reaching the canvas, so
their outside-press listeners run in the capture phase, before that. The
Explorer popover gets the same (`dismissOnOutside`), and so do the Layers and
Collaborate popovers ([Live app](live-app.md)). The strip's dropdown menus are kept
on screen sideways as well as vertically, whatever the trigger's position.

## One layout

There is no layout choice. An earlier version offered a second layout, **Floating**, as the
desktop default: the Palette as a draggable corner panel, the Explorer as a corner panel, Layers
minimising into its cluster button, and Sketch mode's tools inside the Palette panel. It was retired
because every new feature had to be built and kept working twice, and the strip had become the
better layout. Its parts went with it:

- The `panelLayout` preference is gone ([User preferences](user-preferences.md)). A stored value
  (`'floating'`, `'toolbar'`, a legacy `'minimal'`) is ignored and left as it is.
- Settings has no Panel Layout row, and the Structured tour no layout picker (it was on the tour's welcome card, itself gone since 28 October 2026)
  ([Structured tour ("Start Structured Tour")](editor-tour.md)).
- The Palette, the Explorer and Layers are no longer corner panels, so a stored panel placement
  that names them is ignored ([Panel docking](panel-docking.md)).
- Telemetry's `PanelLayoutFloating` / `PanelLayoutToolbar` stay in the catalogue as retired
  types, so the history still reads ([Telemetry + public transparency dashboard](../017-telemetry/telemetry.md)).

## On a phone

A phone is a viewport below `sm`, **or a touch screen under 500px tall** (one held sideways:
844 × 390 was laid out as a desktop, its panels covering the 286px canvas).
`PHONE_MEDIA_QUERY` (`lib/responsive.ts`) and the `phone:` CSS variant (`app/globals.css`) state
that one query, so JS and CSS flip together; phone-only classes use `phone:`, not `max-sm:`. A
popover hanging below its button is capped to the canvas below it and scrolls, as one above its
button always was. It gets the same chrome as a desktop ([Live app](live-app.md)):
panels in their corners, Layers and Collaborate as popovers over
their bottom-row buttons. What changes to fit the width:

- **The same two lines** ("The two lines"), wrapping by the overflow order ("When a line runs out of room"). The
  document's name is not drawn; its share-state icon and the active tab stay, and the role pill keeps its own rule
  ([Role pill](live-app.md#role-pill)). The brand group's mode
  switch is its icon and a chevron, no name. Where the strip does not fit between the brand group and the actions
  group, it takes its own row just under the top line, starting at the left gutter, left-aligned rather than
  centred.
- **The category picker is icon-only**, like the selection mode, and the two sit together with no divider between
  them, each caret 4px from its glyph. The strip's tiles are 28px wide (32px elsewhere), so more fit in view.
- **The tiles swipe.** The strip holds the whole current category and fills the row to the
  right gutter; only its tiles scroll sideways, under a finger, while the selection mode, the
  category picker and More stay put. The scrollbar is hidden ([Scrollbars](../004-interface-design/scrollbars.md)):
  a tile cut at the edge shows there is more. A new category starts scrolled to its first tile.
  More shows only for My shapes ([More](#more-the-rest-of-the-category)): the swiping strip reaches every
  other category's tiles, and Icons, Stickers and Technology their groups.
- **More spans the screen** between the gutters instead of hanging from its
  button.
- **Zoom drops − and +** (`pinchOnly`), as on every phone ([Live app](live-app.md)). Fit
  stays.
- **The top corner stacks start below the strip's row** while the strip has a row of its own, since it spans
  the width. A panel docked top-right, such as the Collaborate banner, otherwise rendered underneath the strip
  where it could not be reached. Without a strip (read-only, the welcome flow) they start below the top line,
  as on every device ([Panel docking](panel-docking.md#the-four-corners)).
- Read-only visitors have no strip, so their top line is the brand group and the actions group alone.
- **Held sideways there is no menu button and no Explorer**, in the brand group, for every role, and nothing
  brings them back while the phone is sideways: the screen is too short for the Explorer to be any use. The brand
  group keeps Back and the mode switch, and the strip stays, still swiping. Turning the phone upright brings the button back ([A phone held
  sideways](live-app.md#a-phone-held-sideways)).
- The minimap stays off ([Minimap](../008-canvas/minimap.md)).

## Layout details

- The strip sits at `top-3`, centred on the top line, at `z-toolbar`. The top-centre stack
  (follow-me pill, timer, vote, [Canvas and palette](../008-canvas/canvas-and-palette.md)) moves
  down to clear it.
- **Messages hang from the strip, as its tray.** The messages that tell you what the next press does (the
  mode banners: a tile in hand, "Select the board column you want this card to appear in"; the Format tool and
  the format painter) and the modifier hint (Shift, Alt) attach to the strip's bottom edge instead of floating
  under it as pills:
  - One shared look, the **palette tray**: a drawer that comes out from behind the strip, a layer of its own
    rather than a part of the bar. It sits one step under the strip (`z-toolbar` less one), its top tucked
    10 px behind the strip's bottom edge, so the strip's whole rounded border reads over it.
    Its surface is recessed, a step darker than the strip (slate-100 under white, slate-950 under slate-900), with
    a hairline border all round, a soft inner shadow under the strip's edge, its bottom corners rounded as the
    strip's are, and a soft shadow below it.
  - Centred under the strip's card and never wider than it, on a phone too (where the strip may take its own
    row). It follows the card as it moves, including when the card's whole-pixel box re-centres it a beat
    after a resize (the category bar dropping its names left the tray off-centre until it watched that box).
  - One row at the strip's type size (13 px): a leading icon (or the modifier's key chip), the message, then
    its actions as small text buttons at the end (**Cancel**, **Done**) and any toggles the message carries. On a
    phone (below `sm`) a message too long for the row wraps to a second line instead of cutting off, so "Tap to
    drop or drag to draw Square" keeps the name it gives.
  - It slides down from behind the strip as it comes (`tray-drawer-in`, short), clipped so it never shows above
    the strip; under reduced motion it only fades in. It goes when its message does.
  - It also carries an empty tab's **Show Templates**: once a start's × has closed it, "Tab 1 is empty" with **Show
    Templates**, which opens the start again, until the first element lands
    ([Template starts](start-diagramming.md) "Bringing it back").
  - While a mode banner sits in the tray, the top-centre stack starts below the tray instead.
  - While one of the strip's popovers is open (a category's flyout, More, a catalogue group, Search) the tray steps aside, as it does
    for the Explorer: it would cover the popover's top.
  - Without a strip (Sketch mode's dock, zen, read-only, the welcome flow) the messages stay the
    top-centre pills they are elsewhere.
- Event-storming boards ([Event storming](../021-event-storming/event-storming.md)) hide the strip's pickers, and the strip shows the notation's tiles, led by
  the board's **Add from Photo** (an icon button with a hover card) where the deployment offers
  photo import.
- Read-only sessions have no palette, so no strip. The brand group and its menu button still
  show.
- Zen hides the strip and both lines along with the rest of the chrome, all but the tools group's Zoom, its way
  out ([Zen mode](zen-mode.md)). Embeds and a running presentation draw neither line; the welcome flow shows the
  brand group and the account control only.
- The tab stack shows even with one tab, so the document group keeps its width as tabs come and go; Find a tab
  shows in the tab list only above five tabs.
- Tab-scoped share links: the tab list shows the tabs out of scope as "Not shared" rows, not switchable, and the
  tab stack counts the tabs in scope ([Tab-scoped share links](../013-workspace/tab-scoped-share-links.md)).
- The Structured tour ([Structured tour ("Start Structured Tour")](editor-tour.md)) follows the layout: its Palette step rings the
  strip's card. (Its Explorer step, which opened the Explorer from the menu button, went when the
  welcome tour became the Structured tour.)

## Motion

- **A change to the strip's tiles animates** (`ToolbarStripRail`, FLIP; a category switched, or the window letting more or fewer tiles on): tiles that moved slide
  from their old slot to their new one over 200ms (the `short` token of [Motion](../004-interface-design/motion.md)), a tile new to the strip
  pops in, and the one pushed off the end pops out where it stood. Reduced
  motion collapses it to instant.
- **Switching category animates.** The tile rail eases its width to the new
  set (the strip is centred, so it grows and shrinks evenly), the new tiles
  pop in a 10ms beat apart (a cascade, settling within 250ms), and the outgoing ones shrink away on a layer over
  the top. Only a real switch animates; the first set is simply there.
  Reduced motion collapses it to instant (`ToolbarStripRail`).
- **The rail is always as wide as its tiles.** Its width follows the tiles as laid out, whenever they change
  (a category switch, a tile added or gone, such as a card type), never a tile caught mid-slide: no empty gap
  after the last tile once they settle. The width is whole pixels, so More and Search after it stay on the pixel
  grid, and it is written in the very commit the tiles change; only after a category switch does it ease.
- **The strip opens settled.** As the editor opens, the top line fills in (the Start Tour button, an account's
  button) and the strip refits to it: fewer tiles, More coming in, a row of its own or not. Every refit settles in
  the commit that sets it off, before the frame is laid out, never in a resize report, which Chrome counts as a
  layout shift even before the frame is drawn:
  - a control joining or leaving a side group is answered in the microtask after its commit (`observeTopLine`),
    at once, except during a View Transition (a mode change), where it lands with React's own update: a synchronous
    one in the middle left the transition with nothing to animate (`settleNow`);
  - what the strip draws changing (its tiles, More, the bar's names) refits the tile count, the whole-pixel box
    (`SnapWidth`'s `contentKey`) and the placement in that commit;
  - the tray follows the strip there (`useToolbarBox`), and a tour on offer as the editor opens is published
    before the first frame (`useOfferTour`);
  - the page someone opens on sets the palette's kind before the first frame: the page the view lands on, from
    the tab's own pages (`useOpeningPageKind`), until the pages layer, a chunk of its own, finds the page in view
    (`useLogoPaletteSwitch`);
  - an article's formatting comes with the article's editor, a chunk of its own, after the strip is drawn: until it
    docks, the slot holds its place, the same row invisible and inert (`ArticleDockReserve`, its structure and sizes
    shared with the page toolbar in `article-dock-row.tsx`), and lets it go in the commit the controls arrive.

  Nothing about the strip or its tray moves as a board or an article opens (`palette-open-still.spec.ts`); until
  November 2026 a board's open shifted it by 0.027 to 0.037 on docs.nu, an article's by 0.02 to 0.08. One trigger
  remains: a Pages tab's tour is offered by a host that loads after the strip is drawn, so where the strip just
  fits the line (an article at 1440 wide) its Start Tour button still sends the strip to a row of its own.

## Look

- **Sharp at 1x.** Every tile glyph, on the strip and in its popovers,
  sits on a whole pixel. Three causes were found and removed:
  - The Palette's tile grid split its body into three fractional columns
    (76.67px), so every glyph straddled a pixel. It uses fixed, even 76px
    columns spread edge to edge instead.
  - The strip was centred with `-translate-x-1/2` and followed a
    text-width category label, both fractional. It is centred by flexbox,
    and `SnapWidth` rounds the label and the whole card to whole pixels (the
    card matching the canvas's parity so centring stays whole).
  - Thirteen-pixel glyphs (the Behaviour and mode icons) centred on a half
    pixel in an even tile. They are 14px.
    Separately, the corner panels were permanently promoted to their own
    compositing layer (a fix for isometric flicker), which costs sub-pixel text
    anti-aliasing on a 1x display. The promotion is now gated on an isometric
    scene being on the page. Tile captions went from 9px to 10px.

- The dropdown-style controls (selection mode, category, More) sit on a
  faint tint so
  they read as menus beside the plain tiles. The tint is the brand ramp,
  which follows the active tab's theme (`useEditorAccent`), so a Sunset tab
  tints them orange.

## Decided in review

- **Button Labels is off by default** (decided by Webber): the actions group shows Search, Settings, the appearance toggle
  and Report a Bug as icons, each named in its hover card, so the top line leaves the Palette strip its room;
  turning Button Labels on names them ([User preferences](user-preferences.md)).
- **The strip opens on the mode's landing every time** (Structured's Popular, Plan's Cards)
  ([Editor modes](editor-modes.md#the-palette-per-mode)). It does not remember the last category across documents.
- **Structured keeps the category picker**, not the category bar, while the Workshop control is off: Popular and its twelve tiles, one press from the
  canvas, with the rest one pick away. The named bar made Structured's strip read busier than the quiet row of
  glyphs it replaced, and Structured is where most people draw.
- **Twelve tiles is enough** on desktop (raised from ten, which cut Shapes and
  Popular short). Below that, the strip shows as many as fit, **measured**
  rather than estimated (`useStripTileLimit`): its own chrome (the pickers,
  More, dividers and padding, whatever they measure in the current category),
  one tile's pitch, and the room the centred strip may take (the window less
  the wider of the top line's side groups on both sides; in its own row, less its gutters). The
  rest is behind More. A longer category name or a new control keeps fitting
  with no constant to update; an estimate stands in only for the first paint.
- **The top corners give way to the top line.** The brand group and the actions group hold the top corners, so
  the top corner stacks start below the top line, and below the strip's own row while it has one
  ([Panel docking](panel-docking.md#the-four-corners)). Without it a docked panel (the Laser panel, say) sat under
  the strip's right end and could not be reached. A whiteboard's dock at the top gets the same treatment
  ([Where the dock sits](../023-draw-mode/draw-mode.md#where-the-dock-sits)).
- **Undo / Redo stay together**, first in the tools group, bottom left ("The bottom line").
- **A phone's toolbar items keep their size** (`PHONE_TOOLBAR_ITEMS`): the scale's, as in every
  [toolbar group](../004-interface-design/toolbar-group.md), each with a 44px-tall tap area ([Touch targets](../004-interface-design/touch-targets.md)).
  Only the pickers give up 4px of side padding, and the strip's dividers their margins down to
  1px, so more tiles show in the strip. The row keeps its 12px gutters and 8px gap.
- **The category picker stays on the bar**, left of the tiles. Folding it
  into More (a category list, then the category behind a BackBar) was tried
  and taken back out: it hid the current category and cost a click to
  switch.
- **The menu button opens the Explorer**, not a menu of its own (an earlier
  cut had New / Recent / Search / Settings entries).
- **The other panels dock in their corners** ([Panel docking](panel-docking.md)). Layers
  and Collaborate are the exception, popovers over their bottom-row
  buttons.

## Help

The [Toolbar Layout](/help/palette/toolbar-layout/) article (Palette →
Palette Settings) explains the strip, More, the menu button and how it
fits a phone, with three figures.

## Defaults

Each default below was applied where this spec is silent or qualitative, and holds until a human confirms it.
The code cites each by its id.

- **D93** Where Start Tour, Make a Copy, Present and Share sit, and how Search, Settings and appearance show: The
  actions group; Search, Settings and the appearance toggle icon-only there, named by Button Labels, which is off by
  default: a decision (Webber), recorded in toolbar-layout.md "Decided in review", not a default (default).
- **D94** When Find a tab shows, and when the tab stack shows: Find a tab above five tabs; the tab stack even with one
  tab, so the line never shifts (default).
- **D95** What gives way first when a line runs out of room: The document name shortens, then the Palette's tiles drop,
  then the centre toolbar takes its own row (default).
- **D96** How the two lines fit a phone: The same lines, wrapping by the overflow order; the document name is not drawn
  (default).
- **D97** Where the two lines sit in a split view: In the editor's pane (the active tab's), with the palette; the other
  pane has none (default).
- **D98** What the bars handle folds on a phone held sideways: The actions group and the document group; the brand
  group, the palette and the tools group stay (default).
- **D99** Where Minimal chrome's role icon sits: In the document group, where the role pill was (default).
- **D100** What zen, embeds, presenting and the welcome flow keep of the two lines: Zen: the tools group's Zoom alone;
  embeds and presenting: neither line; the welcome flow: the brand group and the account control (default).
- **D101** What a press on the contributors opens: The tab list; inside it, a row's presence avatars open the
  Collaborators modal (default).
- **D102** How the tab list and the tab stack show a tab-scoped share session: Tabs out of scope as "Not shared" rows,
  not switchable; the stack counts the tabs in scope (default).
- **D115** What an opener's chevron costs when the strip counts its room in tiles: 0.3 of a tile (`OPENER_TILES`),
  beside a divider's 0.2; the room is reported up to one past twelve so a full strip's slack is seen (default).
