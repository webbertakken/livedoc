# A form cover's background

A form's **cover** ([Forms](forms.md) "The form card") is painted with a background in colour: a solid colour or a
two-stop gradient, still or moving, and a pattern over it. This spec is how it is picked and drawn. The shape it is
stored in, `form.cover` (`{ fill?, pattern? }`), is `@livedoc/page-background`'s. A cover takes no picture.

## Backgrounds

The cover popover's **Background** section sorts its fills into three **categories**, a row of tiles at its top read
like the Pattern tiles below: each a small sheet picturing what it makes (the cover's own fill on its category's tile,
else the theme's colour or a theme gradient), its name under it: **Solid**, **Gradient** and **Animated**. It opens on
the category of the cover's fill (a gradient with a motion on Animated, any other gradient on Gradient, else Solid);
moving between categories changes nothing on the cover.

- **Solid**: one colour, from the one colour picker drawn in the section
  ([Colour picker](../004-interface-design/colour-picker.md)): **Paper** (no fill stored) leading the tab theme's
  colours (**Theme Palette**, at most nine of them and never its white, so Paper and the theme fill one row of ten),
  then the soft standard colours ("Light") and the strong ones ("Dark"), then Custom colours and **Add a custom
  colour**.
- **Gradient**: two colours and an angle (`from`, `to`, `angle` in CSS degrees, 0 to 359: 180 runs top to bottom),
  all at 160°, in two headed groups of seven across:
  - **Theme**: fourteen gradients drawn from the tab's theme, the light ones first, then the bold and deep: from its
    accent (its element stroke, else its first palette colour, else the brand blue), a second colour and a third (a
    multi-colour theme's next palette colours, else the accent deepened): **Theme dawn**, **Theme mist**, **Theme
    glow**, **Theme haze**, **Theme sorbet**, **Theme pastel**, **Theme bloom**, **Theme bright**, **Theme vivid**,
    **Theme aurora**, **Theme ember**, **Theme dusk**, **Theme twilight**, **Theme ink**. A theme change offers new
    ones; a cover keeps the gradient it took.
  - **Gradients**: thirteen presets, then **Custom gradient**: **Sunrise** (`#fde68a` to `#fca5a5`), **Peach**
    (`#fed7aa` to `#fecdd3`), **Rose** (`#ffe4e6` to `#fbcfe8`), **Lavender** (`#e9d5ff` to `#fbcfe8`), **Ocean**
    (`#bae6fd` to `#c7d2fe`), **Meadow** (`#bbf7d0` to `#a5f3fc`), **Mint** (`#ccfbf1` to `#d9f99d`), **Sand**
    (`#fef3c7` to `#e7e5e4`), **Steel** (`#f1f5f9` to `#cbd5e1`), **Dusk** (`#1e1b4b` to `#4c1d95`), **Night**
    (`#0f172a` to `#1e3a8a`), **Forest** (`#052e16` to `#115e59`), **Ember** (`#7c2d12` to `#be123c`).
- **Custom gradient**: the Gradient category's last swatch, a rainbow ring until a custom gradient is the cover's
  fill, then that gradient. Pressing it makes the fill a custom gradient (from the current gradient, or the current
  solid colour to a deepened version of it, or Sky to Lavender at 160° on Paper) and opens its editor under the
  swatches, as does any gradient that is not a preset: **From** and **To** (each a swatch opening the colour picker in
  a popover, with the Light and Dark rows), **Angle** (a slider, 0° to 355° in steps of 5°, previewed while dragged,
  one edit on release) and **Swap** (exchanges From and To). The editor closes when another category or a preset is
  chosen.
- **Previews**: hovering or focusing any colour, gradient or motion previews it on the cover; a press is one edit.
  **Escape** in a From or To popover closes that popover only, dropping its preview.
- **Pattern**, over any fill: **None** (default), **Dots**, **Grid** or **Lines** (horizontal ruled lines), drawn
  faintly in the cover's ink at 24 px pitch.

## Animated backgrounds

**Animated**'s **Motion** carousel holds twenty-four motions, six to a page across four pages (two rows of three)
with the carousel's arrows and page dots, opening on the page holding the cover's motion; each tile plays in the tab
theme's colours: **Flow**, **Drift**, **Aurora**, **Ripple** and **Ribbons** (the animated canvas styles' five),
**Mesh**, **Starfield**, **Retro Grid**, **Bokeh**, **Waves**, **Spotlight**, **Beams**, **Sunburst**, **Fireflies**,
**Snowfall**, **Lava**, **Dot Wave**, **Clouds**, **Warp**, **Orbits**, **Radar**, **Equaliser**, **Confetti** and
**Threads**.

- **Colours**: under the motions, six theme colourings (Theme Deep, Night, Vivid, Bright, Soft and Mist, each a pair
  of stops drawn from the theme's accent and its second colour); a press recolours the chosen motion, and the colouring
  carries to the next motion picked. Then **Custom colours** (the rainbow swatch, shown while the cover has a motion):
  it opens the custom gradient editor on the cover's two colours, the motion and its speed riding along. Each motion
  starts in its own colouring.
- **Speed**, while the cover has a motion: a slider from 25% to 300% in quarter steps (100% is each motion's own pace);
  dragging previews, letting go sets it once (one undo step). The speed carries to the next motion or colouring picked.
- **What is stored**: the gradient (its two stops, at the presets' angle) with its `motion`, and `speed` (absent for
  100%; a value outside 25% to 300% is dropped on reading, as is a motion the editor does not know, leaving the
  gradient). So whatever reads a gradient reads it unchanged.
- **Where it moves**: on the cover in the builder and on the form's page, its moving parts over the gradient. Under
  Reduce Motion it is still: each part rests where it stands, a finished background in itself.
- **Cost**: every part moves by transform and opacity alone, so the compositor runs it with no repaint; soft edges are
  radial gradients, never blur filters; each motion has at most about a hundred parts (Dot Wave's grid); loops run from
  4 to 90 seconds. Positions come from fixed seeds, so a cover looks the same wherever it is opened. The parts are
  described once (`motionParts`, `apps/live/lib/page-motion-parts.ts`).
- **Legibility**: the moving parts are faint on a light colouring (70% strength) and lights on a dark one.

## Share roles and telemetry

- A form's cover is its builder's: an Editor's alone ([Forms](forms.md) "Who may do what").
- `Tab · Changed · PageBackgroundAnimated` when a motion or colouring is set, `PageBackgroundAnimatedSpeed` when its
  speed is (charted as Animated Backgrounds Set, [Telemetry](../017-telemetry/telemetry.md)).
