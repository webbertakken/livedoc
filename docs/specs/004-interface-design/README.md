# Interface design

Follow the references below only as needed; never upfront.

- ./design-principles.md - before designing any screen: the principles every interface decision answers to
- ./appearance.md - when touching light / dark / system: one origin-wide setting, the no-flash boot script, the toggle
- ./color-scheme.md - when working on Theme: Brand color and visual design tokens
- ./brand-mark.md - when touching the logo, the wordmark, favicons, PWA icons or any brand media: the Page Stack, its two drawings, light and dark, the theme tint and the hover fan
- ./sizing.md - when setting any size in the chrome (type, weight, height, icon, gap, padding, radius): the one compact scale, its tokens and its guard
- ./destructive-actions.md - when styling a delete, trash or remove control: never red, styled as its neighbours
- ./fonts.md - when working on Fonts: Eleven Google Fonts, pickable per element + as a per-tab default; the office kinds' document fonts (catalogue, serving, substitution, embedding)
- ./canvas-accessibility.md - when working on Canvas accessibility baseline: Baseline canvas a11y: Tab/Shift+Tab element traversal (selection as focus), aria-labels on element views, SR-only polite live region for selection/delete/undo
- ./layout-stability.md - when any chrome changes state (a status label, a button label, a badge, a count, a notice, a loading state): zero layout shift, reserve the longest variant, badges overlay, optimistic states, how to test it
- ./flyout-height-stability.md - when working on Menu flyouts must not resize under the pointer: Context-menu side flyouts must not change height in response to hovering inside them: a growing panel slides its own edge past a stationary pointer, fires pointer-leave dismissal, reverts the preview, shrinks back and reopens. The Markers Size row now always renders (inert until a marker is set), backed by MenuFlyoutSection's settle window
- ./motion.md - when adding or changing any chrome transition or animation: the 250ms ceiling, 150ms hovers, cascades, motion tokens, and which motion is canvas, content, ambient or a timer
- ./toasts.md - when raising, styling or placing a toast (`useToast`): one line by default, the four tones, timing, the stack's place above bottom chrome and banners, its motion and copy rules
- ./toolbar-group.md - when drawing any editor toolbar (the Palette strip, Sketch's dock, the two lines' groups): the one toolbar surface, its 36 px buttons, dividers and centre line
- ./tooltips-hover-cards-popovers.md - when adding a hover or focus hint, a `title`, or a click-opened panel: Tooltip (name, 1 s), Hover card (title + description, instant), Popover (click, interactive), and their WCAG 1.4.13 behaviour
- ./escape.md - when adding any transient state (a highlight, a tool, a panel, a picker, a mode): Escape backs out of the innermost, one layer per press
- ./menus.md - when building or changing any menu: command menus (role menu, roving keys, typeahead, submenus) vs control menus (non-modal dialog), focus in and back, the inset focus ring
- ./within-reach.md - when a surface offers a short "what you want next" list: N most used plus N recent, none twice (Jump Back In, Shape slots)
- ./report-a-bug-entries.md - when placing or styling a Report a Bug entry: one per screen in the screen's own style, where each sits, the form's look
- ./dropdown-tile-grid.md - when working on Tile grids for the palette dropdowns: The canvas-tool and palette-category pickers lay their options out as an icon-over-label tile grid instead of a long column, matching the context menus' MenuTileGrid
- ./iconography.md - when drawing, adding or changing any icon: Lucide vocabulary, 1.5px on-screen weight, one home, icon weight on canvas
- ./optical-alignment.md - when a letter, numeral, initials, caps label or icon sits in a circle, chip, badge or tile, or icons stack over labels in a row
- ./counts.md - when a label shows how many of something: a count is a badge (CountBadge, or AccentBar's count on the canvas), never a number in brackets
- ./touch-targets.md - when adding a small control: the 44px tap area on touch screens, `touch-target` / `touch-target-y`, and which shared controls carry it
- ./back-bar.md - when building a drill-in (a level with a way back): the shared back bar, sticky and flush at the top of its scroller
- ./forced-colors.md - when a control shows its state with a fill, or a surface is painted with a gradient or shows real colours: how every app reads under Windows contrast themes (`forced-colors: active`)
- ./scrollbars.md - when anything scrolls: the themed scrollbar is the default everywhere, one slim variant, and the thumb contrast rule
- ./date-fields.md - when adding, styling or saving a date or time input: it fits its column on phones and iPads, saves only a whole date (`DateInput`), a dropdown opens the picker, and how a card's date reads
- ./empty-states.md - when a list, picker, panel or search can show nothing: the "No <things>" copy, the regular and small sizes (CompactEmptyState, NoMatches), never a bare grey line
- ./search-and-filters.md - when a search can also be narrowed by filters: one field, the filters as chips inside it (FilterSearchBox), never a filter row under the box
- ./colour-picker.md - when adding or changing anything that chooses a colour: the one picker, its standard colours (strong and soft), Custom Colours, the custom colour editor, keyboard and skins; read before building anything colour-related, never a new picker
- ./office-shell.md - when building the office kinds' frame: its look tokens, title row, menus and toolbar as data, side panels, dialogs, tool finder, shortcut layer
- ./share-button.md - when placing or styling Share: one icon button in every document kind's chrome, its name, hover card, pressed state and roles
