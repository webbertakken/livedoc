# Fonts

Let users set the **typeface** of text on the canvas — per element and as
a per-tab default — from a curated set of eleven Google Fonts.

## The eleven fonts

A wide spread of voices so a diagram can read as crisp, friendly, formal,
hand-drawn, or bold. Defined once in `packages/document/src/fonts.ts` (id + label

- CSS stack + Google family spec):

| id                 | Label            | Style          |
| ------------------ | ---------------- | -------------- |
| `inter`            | Inter            | Sans-serif     |
| `poppins`          | Poppins          | Geometric sans |
| `nunito`           | Nunito           | Rounded sans   |
| `oswald`           | Oswald           | Condensed sans |
| `space-grotesk`    | Space Grotesk    | Techy sans     |
| `lora`             | Lora             | Serif          |
| `abril-fatface`    | Abril Fatface    | Display serif  |
| `roboto-slab`      | Roboto Slab      | Slab serif     |
| `roboto-mono`      | Roboto Mono      | Monospace      |
| `caveat`           | Caveat           | Handwriting    |
| `permanent-marker` | Permanent Marker | Marker         |

Each CSS stack ends in a system fallback, and the stylesheet loads with
`display=swap`, so text stays visible (in the fallback face) while a font
loads — or permanently, if Google Fonts is blocked (offline / a
self-host that opts out). The editor never depends on the fonts loading.

## Two levels

- **Per element** — a Font option in the inline edit-text toolbar's `⋯`
  menu (and, for arrows, the right-click context menu's Text category).
  Sets `Element.font`. "Tab default" clears the override.
- **Per tab** — the **Font** tab of the Tab Style dialog
  ([Canvas + Theme dialog](../011-theme/canvas-and-theme-dialog.md), opened from the Style dock
  button; it was a category of the tab / canvas context menu until the
  menu was slimmed to actions), holding:
  - **Font** — sets `Tab.font`: the default for **every** text element on
    the tab that hasn't set its own. "Default" clears it.
  - **Default size for new elements** — sets `Tab.defaultTextSize` (Scale or a px, on the
    [Text Size](#text-size) control), which
    is seeded onto each element added from the palette next (a create-time
    copy onto the element's own `textSize`, not a render-time resolve — so
    changing it later never resizes existing elements). Unset = the
    per-type factory default ('md').

A **new document's first tab** (and any blank tab minted by `createTab`)
defaults `defaultTextSize` to **small** (`sm`), so a fresh canvas starts
compact. A **new tab added to an existing document** inherits the active
tab's `font` and `defaultTextSize` (the same way it inherits the theme),
falling back to small when the active tab has no explicit size — so tabs in
one document stay consistent and a brand-new tab still defaults to small
rather than the `md` factory baseline.

## Text size

A label's size (`textSize`) is **Scale** or an **exact px**. It is chosen on one control, the
**Text Size** slider (`TextSizeControl`), everywhere a label's size is set:

- an element's **Text** flyout, single and multi selection (Typography → Size);
- an arrow's **Caption** and a table's **Text** category, single and multi selection;
- a table cell's context menu;
- a chart's key, a Legend card and a Sankey's labels (no Scale: a key has nothing to fit);
- the Tab Style dialog's **Size of New Text** ([Canvas + Theme dialog](../011-theme/canvas-and-theme-dialog.md)).

The control:

- **The slider** runs **6 to 48 px in whole px** (`TEXT_PX_MIN` / `TEXT_PX_MAX`), with labelled
  breakpoints at **6, 12, 24, 36 and 48** under the track (five, since a menu flyout's track is
  narrow). 48 sits past every
  preset (a label's Large is 32px), so any older size has a place on it. It previews as it moves (where the
  surface has a preview) and commits **once, when let go**, so a drag is one undo step; letting go
  where it began commits nothing. The arrow keys step it one px at a time.
- **The readout** beside the slider says the px (`18px`), **Scale**, or **Mixed** for a
  multi-selection whose sizes differ.
- **Scale** is an icon toggle (the double-headed arrow, tooltip "Scale") to the right of the
  slider and its readout, pressed while the size is Scale. It keeps its meaning per surface: a
  note fills its box, a table cell tracks the row height, a single-line label draws at a middling
  fixed px (16 px, `LABEL_FONT_PX.scale`), never stretched to its box.
  A shape's label at Scale shrinks to fit like any size ([Shrink to fit](#shrink-to-fit)), the same on the canvas, in
  its editor and in every export.

An exact px **draws at that px on every surface**: a shape label, a note, an arrow caption, a table
cell, a chart key and a Sankey's labels alike, on the canvas and in every export. Earlier documents
and templates still carry the named presets **Small / Medium / Large** (`sm` / `md` / `lg`); they
render exactly as before, each on its surface's own scale (a label's Large is 32px, a note's 22px).
The slider shows a preset at the px it draws at on that surface (a label's Large reads `32px`
with the thumb at 32). Touching the slider
replaces the preset with a px; nothing converts presets on load.

### Shrink to fit

A **shape's** label always fits its box: drawn at its size when its wrapped lines fit inside the box less its
padding, else at the largest whole px below that which does, down to 6 px (`shrinkLabelPx`). There is no control
for it: the size picked is the most a label draws at, and a label too long for its box shrinks instead of running
out of it. Boxes of different sizes with the same size picked draw the same text, unless one is too small for its
words. The canvas and every export measure it the same way (the label's face, weight and wrapping), so they agree.
A note's Scale keeps filling its note, a text element hugs its text, and a label with formatting, an inline icon, a
marker or a number keeps its size.

### Five steps

The quick style panel's **Text size** row ([Quick style panel](../008-canvas/quick-style-panel.md)) offers five steps
of the same slider: **XS, S, M, L and XL**, around the tab's default size (its **Size of New Text**, Medium when
unset): M is the default itself, and the others 0.7, 0.85, 1.3 and 1.7 times it, rounded to whole px (10, 12, 14, 18
and 24 px on a new document's 14 px). A step writes its px.

Agents write the same values through the `text` alias: `sm`, `md`, `lg`, `scale`, or a whole px
from 6 to 48 (`text=18`). Anything else is refused with that list.

A **marker's** size (`markerSize`) is not a text size: it stays the four presets (Scale / Small /
Medium / Large dots), since a marker is a glyph and not a line of type
([Shape markers](../009-elements/shape-markers.md)).

Resolution order for any text: `element.font → notation font → tab.font →
editor default` (the system sans stack). `resolveFontStack` maps a stored id
to its CSS stack; an unknown / unset id falls through to the next level.

The **notation font** is the one rung the author doesn't set: an
event-storming note is written in marker (`ES_NOTE_FONT`, [Event storming](../021-event-storming/event-storming.md)), because
there the face is grammar rather than styling. It outranks the tab default
and yields to an explicit `element.font`, which is a deliberate choice.

Auto-fitting labels (`textSize: 'scale'` on a sticky) **measure in the face
they paint** — `labelMeasure(size, bold, italic, fontFamily)` — since faces
differ in width at the same px. Webfonts arrive after first paint
(`display=swap`, from a stylesheet that does not block it), so the canvas
re-renders each time a batch of faces lands (`useFontEpoch`: every
`loadingdone`, plus `document.fonts.ready` for loads settled before it
listened) and the fit re-measures in the real face instead of keeping a
size taken from the swap fallback.

Applies to every text surface: shape / text / sticky labels (committed +
live editor), table cells, and arrow labels (arrows have no per-element
font, so they take the tab default).

## Storage & behaviour

- The model stores the stable **id** (`Element.font` / `Tab.font` in
  `packages/document`), not a CSS stack, so saved documents round-trip even
  if the catalogue's exact stacks change. Both fields are optional;
  unset = inherit (element → tab → default).
- Font changes go through the normal history/commit path, so undo/redo
  and autosave cover them like any other edit. Theme changes preserve a
  tab/element's font (recolour only touches colours).
- Telemetry ([Telemetry + public transparency dashboard](../017-telemetry/telemetry.md)): `Element / Changed / Font` and `Tab / Changed /
Font`.

## In a Sheet

- A Sheet breaks a cell's lines by each font's own character widths, with no browser to ask
  ([Row height](../029-sheets/sheet.md#row-height)).
- The widths of the eleven and of the served document families are a generated table:
  `pnpm --filter @livedoc/live fonts:advances` writes `packages/sheets/src/text/font-advances.ts`.
- The eleven are measured as Google Fonts serves them; the document families from their Fontsource files, the faces
  LiveDoc serves, with no network.
- A named document family is measured as its stand-in, and a family the catalogue does not know as Arimo
  ([Formatting](../029-sheets/formatting.md#text-and-colour), D202).
- It holds each face's tabular figure too (null for a face with none), for a Sheet's numbers.
- A font added to or dropped from the eleven or the served families regenerates it; a test fails while they differ.
- A Sheet's cells with no font, on a tab with none, are measured and drawn in Inter
  ([Row height](../029-sheets/sheet.md#row-height), D99).
- `pnpm --filter @livedoc/live fonts:system` reports how the fonts installed on a machine would draw such text where
  Inter cannot load: the lines that run past their cell.

## Loading

A single Google Fonts stylesheet (`googleFontsHref()`) is linked in the
live app's root layout, with `preconnect` hints. One request defines
every `@font-face`; browsers only download a family once it's actually
applied to an element, so listing all eleven is cheap.

The stylesheet never holds up first paint: it is linked as
`media="print"` (fetched at low priority, not render-blocking) and an
inline script right after it (`WEBFONTS_SWAP_SCRIPT`) switches it to
`all` once it has loaded. It is cross-origin and about 60 KB, so on a
cold visit blocking on it delayed every editor route's first paint,
sign-in and the Explorer included, by a full round trip to Google.

Both pickers **preview each face**: the per-element font menu shows an
`Aa` glyph in the font beside its name, and the per-tab picker
(Tab Style's Text panel, `components/dialogs/TextTab.tsx`) shows each face as a
**specimen card**, "Aa" and its name in its own typeface, six to a carousel page
(a native `<select>` can't: browsers / macOS ignore `font-family` on `<option>`,
so the names would all look alike). Picking one letters the whole tab at once.

## Exports carry the face

An exported image is the canvas as far as its reader is concerned, so PNG /
SVG / PDF paint the same typeface the canvas did (they used to hardcode the UI
sans, which quietly rewrote every canvas — loudest on an event-storming wall,
whose marker face IS its notation).

- `describeBoxedExport` resolves the face per element (`exportFontFamily`) and
  hands it to the emitters on `ExportLabel.fontFamily`; the wrap measurement
  uses it too, or a wide face breaks at the wrong words.
- **A downloaded file carries the bytes.** `embeddedFontFaceCss`
  (`apps/live/lib/export-fonts.ts`) fetches the Latin subsets of the faces the
  tab actually used and inlines them as base64 `@font-face` rules. This is not
  belt-and-braces: the PNG path rasterises element fragments through an
  `<img>`, which blocks external resources outright, so a referenced font
  would silently come back as the fallback. Non-Latin text keeps the fallback
  face — embedding every script would multiply an export's weight for coverage
  a canvas almost never uses.
- **A headless render declares instead.** `renderElementsToSvg` (the api / mcp
  workers, which have no font-fetch budget) emits `svgFontDefs`: an `@import`
  of the Google stylesheet for the used families only. A browser opening that
  file gets the real faces; an offline vector editor gets the stack's system
  fallback.
- Both paths emit nothing at all when no element or tab picked a font, so an
  ordinary export is byte-identical to what it was before fonts existed.
- The PNG drawer awaits `document.fonts.ready` before painting: rasterising
  mid-swap would bake the fallback into the file.

Implementation: `packages/document/src/fonts.ts` (catalogue + resolver),
`components/dialogs/TextTab.tsx` (the per-tab typeface cards; element fonts use the
rich-text toolbar's own font grid in `RichTextToolbar.tsx`),
the label renderers (`element-labels.tsx`), `TableView`, and `ArrowView`
apply the resolved stack; `useElementStyle.setFontSelected` and
`useTabCanvas.setTabFont` are the mutators. See also
[Document structure](../006-document/document-structure.md) and
[Canvas and palette](../008-canvas/canvas-and-palette.md).

## Document fonts

**Status: partly built.** The catalogue, the served core set, substitution, the font menu, More fonts and ODF's face
declarations are built; OOXML's font table and embedding are specified.

The fonts of the office kinds ([Text document](../034-text-documents/text-document.md), the spreadsheet of plan 0020),
apart from the canvas's eleven. The research is [Fonts](../../research/docs-open-standard/fonts.md).

A PDF's Text and Callout marks take the served menu families alone, from the same Fontsource packages, embedded in
the file they are baked into ([Marks](../035-pdf-documents/marks.md#changing-a-mark)).

### The catalogue

The catalogue is data, one module of `@livedoc/document`: one row per family, its **name** as files write it, its
generic family (`roman`, `swiss`, `modern`, `script`, `decorative`) and pitch (`variable`, `fixed`), whether LiveDoc
serves it, and its **stand-in**. Two kinds of row:

- **Served**: an open family LiveDoc serves itself. The open families of Google Docs' default font menu: Amatic SC,
  Caveat, Comfortaa, EB Garamond, Lexend, Lobster, Lora, Merriweather, Montserrat, Nunito, Oswald, Pacifico,
  Playfair Display, Roboto, Roboto Mono, Roboto Serif and Spectral; and the stand-ins below.
- **Named**: a family files name that LiveDoc cannot ship, drawn in its stand-in. The stand-ins keep a document's line
  breaks where they are metric-compatible (default):

| Named                             | Stand-in           | Why                          |
| --------------------------------- | ------------------ | ---------------------------- |
| Arial, Helvetica, Liberation Sans | Arimo              | Metric-compatible            |
| Times New Roman, Liberation Serif | Tinos              | Metric-compatible            |
| Courier New, Liberation Mono      | Cousine            | Metric-compatible            |
| Calibri                           | Carlito            | Metric-compatible            |
| Cambria                           | Caladea            | Metric-compatible            |
| Georgia                           | Gelasio            | Metric-compatible            |
| Comic Sans MS                     | Comic Neue         | Closest open face (default)  |
| Impact                            | Anton              | Closest open face (default)  |
| Trebuchet MS, Verdana             | the generic family | No close open face (default) |

Arimo, Tinos and Cousine stand in for the Liberation families too: they share their metrics and are on npm as
Fontsource packages, as Liberation is not (default).

### Served from LiveDoc

- Each served family's regular, italic, bold and bold italic (those it has), Latin and Latin Extended subsets, WOFF2,
  from its Fontsource package (`@fontsource/<family>`), bundled by the editor as its own static assets: no outside
  service, offline and self-hosted alike. Each family's licence (OFL-1.1) is checked and listed on the licences page.
- The Latin Extended face leaves Latin's block (U+0000 to U+00FF) to the Latin face, so a space or a digit never
  asks for both.
- The faces are declared (`@font-face`, `font-display: swap`) in one stylesheet that loads with the text document's
  and the spreadsheet's surfaces, never on other pages; a browser downloads a face only when text uses it.
- A face that has not arrived yet draws in its fallback and the text re-lays when it lands.
- **In a PDF**: the same faces' files (the same subsets), assets of the editor too, are fetched only when a text
  document's PDF is written and embedded in it as subsets ([Files and print](../034-text-documents/files-and-print.md#downloading));
  `pnpm fonts:document` writes their list beside the stylesheet.
- **In a PDF document's text box**: every served face's files stand in for a file's font that lacks a character
  ([Missing glyphs](../035-pdf-documents/editing-text.md#missing-glyphs)), listed with the mark faces so the room and
  the command line hold them too.
- The maths font: STIX Two Math (OFL-1.1, `@fontsource/stix-two-math`, its OpenType MATH table kept), the one face
  equations draw in ([Objects](../034-text-documents/objects.md#equations-in-the-editor)); never in the font menu.
- Roboto Serif stays at Fontsource 5 `(default)`: version 6 cuts it at another optical size, with other advance
  widths, so text set in it would wrap differently.

### Substitution

Text draws through a CSS stack per family (`DocumentFonts.stack`):

- A **served** family draws in LiveDoc's own faces, which the page knows as `LiveDoc <family>` (`servedFamily`), so
  they never mix with a face of the same name from elsewhere (the canvas's Google Fonts, a computer's own copy).
- A **named** family draws in itself where the computer has it (Arial on most systems), then in its stand-in's faces;
  a metric-compatible stand-in breaks lines the same either way.
- A family the catalogue does not know draws in itself, then as the default family (Arial, then Arimo).
  When Google Fonts has it, it loads from there (see [More fonts](#more-fonts)), so a file made in Google Docs draws
  in the faces it was written in.
- Every stack ends in the generic family (`serif`, `sans-serif`, `monospace`, `cursive`).

The file keeps the name it arrived with; nothing is renamed. The writing draws the document's default family and size
(Google's Arial 11 pt when it names none).

### The font menu

The toolbar's Font control shows the family at the caret (blank over a mixed selection) and opens a menu, as Google's:

- **More fonts** first, then a separator, the **recent** families this person chose (up to five, in this browser;
  default), a separator, and **My fonts** in alphabetical order, each drawn in its own face (its stack).
- My fonts starts as the catalogue's menu families: the served families and Arial, Comic Sans MS, Courier New,
  Georgia, Impact, Times New Roman, Trebuchet MS and Verdana. More fonts adds and removes families.
- A family at the caret that the menu does not list (from a file) shows in the control, in italics, with "Shown as
  <stand-in>" as its tooltip.
- Choosing one sets the font of the selection (or of the next characters typed), as one undo step, and returns focus
  to the writing; the value equal to what the styles give is stored as none, as every text property is.
- Keyboard: the menu is the shell's menu (arrows, Home and End, type-ahead by name, Enter, Escape).
- Telemetry: `Element · Changed · TextDocumentFormatFont`.

### More fonts

**More fonts** (the font menu's first item) opens the **Fonts** dialog, as Google's: the Google Fonts catalogue beside
My fonts. A family from it loads from Google Fonts where reachable, never required (fork D6, ruled).

- **The list** holds Google Fonts' families and the catalogue's named menu families, each in one category: Display,
  Handwriting, Monospace, Serif or Sans Serif (a named family's from its generic family: `roman` Serif, `modern`
  Monospace, `script` Handwriting, `decorative` Display, `swiss` Sans Serif).
- **Search fonts** keeps the families whose name holds the words typed, ignoring case.
- **Show**: All fonts (default), Display, Handwriting, Monospace, Serif, Sans Serif.
- **Sort**: Popularity (default), Alphabetical, Date added (newest first), Trending, from Google Fonts' own ranks.
  The named families have no ranks: they lead Popularity, as Google Docs' default menu holds them, and close the
  other sorts (default).
- **Each row** is the family's name drawn in its face, with a check while it is in My fonts; choosing a row adds it
  to My fonts or takes it out.
- **My fonts**, at the dialog's right (below the list on a phone), lists the chosen families in alphabetical order,
  each with × (`Remove <family>`).
- **OK** keeps the changes and the font menu lists the new My fonts; **Cancel** and × keep none. OK is unavailable
  while My fonts is empty ("Keep at least one font", default).
- **Nothing matches**: the list reads "No fonts match".
- My fonts is kept in this browser (`livedoc:v2:office-my-fonts`, default); storage that cannot be read or written
  gives the starting My fonts.
- **Keyboard**: Tab moves between the search field, Show, Sort, the list, My fonts and the buttons; in the list, the
  arrows, Page Up and Page Down, Home and End move, and Space or Enter adds or takes out the family.
  The list is a listbox of many choices; each row tells its place in the whole list.
- **Share roles**: it opens from the font menu, so for those who may edit the text; My fonts is this person's own.
- **Telemetry**: `UI · Opened · <kind>MoreFonts` when it opens, `UI · Changed · <kind>MyFonts` on OK with a change.

The catalogue is Google Fonts' public metadata (`fonts.google.com/metadata/fonts`: name, category, popularity,
trending rank, date added and faces), written by `pnpm fonts:google` into a file of the editor that loads only when
the dialog opens or a document names a family LiveDoc does not serve.

Loading, from `fonts.googleapis.com/css2` with `display=swap`:

- **A family in use** (in My fonts as the font menu opens, or named by the document's text) loads its regular and
  bold, upright and italic, or the nearest faces it has; the browser then fetches only the faces text uses.
- **The rows in view** load their names' letters only (Google Fonts' `text=`), in one request per scroll, under the
  name `LiveDoc preview <family>` so a preview never stands in for a family's full faces.
- **A family that cannot load** (offline, blocked, a self-hosted editor without the outside world) draws as the
  default family, as any family the catalogue does not know; the font menu marks its row "Not available offline",
  and the list's rows draw in the dialog's own face.
- Each load and failure is logged (`[fonts] google family loaded <family>`, `[fonts] google family not loaded
<family>`).

### In files

Every face used is declared with its generic family and pitch (ODF `style:font-face` with
`style:font-family-generic` and `style:font-pitch`, OOXML `fontTable.xml`), so another suite picks a close fallback.
**Embed fonts** (File > Document settings, off by default) writes the used faces into the package (ODF
`svg:font-face-uri`, OOXML obfuscated embedded fonts); embedded faces in an arriving file are handed to the browser's
font loader for that document only. **PDF** embeds the subsets of every face drawn.
