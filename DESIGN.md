---
name: מניות היתר
description: A daily screener for the Tel Aviv Yeter index, dressed in 1930s White City plaster and shutter green.
colors:
  shutter: "#2f5d50"
  shutter-2: "#3d7263"
  shutter-ink: "#e9f1ed"
  shutter-mute: "#c6dad2"
  sky: "#2f6e9e"
  brick: "#a8352a"
  plaster: "#f5f6f3"
  paper: "#ffffff"
  wall: "#e9ebe6"
  wall-2: "#dfe3dc"
  line: "#d3d8d1"
  ink: "#1b231f"
  shadow: "#5f6964"
  lit-off: "#868f89"
typography:
  display:
    fontFamily: "Miriam Libre, Assistant, sans-serif"
    fontSize: "96px"
    fontWeight: 700
    lineHeight: 0.82
    letterSpacing: "-0.02em"
  headline:
    fontFamily: "Miriam Libre, Assistant, sans-serif"
    fontSize: "44px"
    fontWeight: 700
    lineHeight: 1.05
  title:
    fontFamily: "Miriam Libre, Assistant, sans-serif"
    fontSize: "20px"
    fontWeight: 700
  figure:
    fontFamily: "Miriam Libre, Assistant, sans-serif"
    fontSize: "22px"
    fontWeight: 700
    lineHeight: 1.1
    fontFeature: "tnum"
  body:
    fontFamily: "Assistant, system-ui, sans-serif"
    fontSize: "15px"
    fontWeight: 400
    lineHeight: 1.45
  table:
    fontFamily: "Assistant, system-ui, sans-serif"
    fontSize: "14px"
    fontWeight: 400
    fontFeature: "tnum"
  label:
    fontFamily: "Assistant, system-ui, sans-serif"
    fontSize: "12.5px"
    fontWeight: 600
    lineHeight: 1.2
rounded:
  pane: "2px"
  sm: "4px"
  round: "50%"
spacing:
  cell-y: "9px"
  cell-x: "12px"
  panel: "16px"
  section: "28px"
  gutter-mobile: "16px"
components:
  nav-link:
    textColor: "{colors.shutter-ink}"
    rounded: "{rounded.sm}"
    padding: "9px 12px"
  tab:
    backgroundColor: "{colors.paper}"
    textColor: "{colors.shadow}"
    typography: "{typography.body}"
    padding: "8px 15px"
  tab-active:
    backgroundColor: "{colors.shutter}"
    textColor: "{colors.shutter-ink}"
  button-mark:
    backgroundColor: "{colors.paper}"
    textColor: "{colors.shadow}"
    rounded: "{rounded.sm}"
    padding: "6px 12px"
  button-mark-on:
    textColor: "{colors.shutter}"
  button-rail:
    textColor: "{colors.shutter-ink}"
    rounded: "{rounded.sm}"
    padding: "8px 12px"
  input-search:
    backgroundColor: "{colors.paper}"
    textColor: "{colors.ink}"
    rounded: "{rounded.sm}"
    padding: "8px 12px 8px 34px"
    width: "270px"
  table-header:
    backgroundColor: "{colors.wall}"
    textColor: "{colors.shadow}"
    typography: "{typography.label}"
    padding: "10px 12px"
  table-cell:
    backgroundColor: "{colors.paper}"
    textColor: "{colors.ink}"
    typography: "{typography.table}"
    padding: "9px 12px"
  ribbon-pane:
    backgroundColor: "{colors.paper}"
    width: "11px"
    height: "17px"
  ribbon-pane-lit:
    backgroundColor: "{colors.shutter}"
  plate:
    backgroundColor: "{colors.paper}"
    rounded: "{rounded.sm}"
    padding: "10px 10px 12px"
---

# Design System: מניות היתר

## Overview

**Creative North Star: "The White City Ledger"**

A working screener dressed in 1930s Tel Aviv White City: a cool lime-plaster ground, a shutter-green rail that holds the shell, and modernist Hebrew display figures. The look comes from Bauhaus apartment blocks on Rothschild, not from finance dashboards: flat whitewashed walls, louvred green shutters, ribbon windows lit or dark. The one decoration is the louvre pattern on the rail. Everything else is the data.

Density is desktop-first and Excel-literate. Tables run edge to edge inside hairline-ruled paper panels, numbers are tabular and left-to-right inside a right-to-left page, and the hierarchy comes from scale contrast (a 96px count beside 13px funnel labels) rather than colour or weight tricks. Green means "passes, buy, this is the shell". Brick means "negative or failed". Nothing else gets a colour.

The world rejects the category default: grey cards, one blue accent, green "BUY" pills, shadows and gradients.

**Key Characteristics:**
- Plaster ground, white paper panels, wall-grey headers, hairline rules; no shadows.
- One committed colour (shutter green) on the rail, the active tab, lit panes and buy figures.
- Brick is reserved for negatives and failed steps; sky blue only for links and focus.
- Miriam Libre for figures and headings, Assistant for UI and tabular numerals.
- The ribbon window, a row of lit, blank or brick-edged panes, is the signature mark of a stock's steps.
- Hebrew RTL throughout; numerals isolated LTR with tabular figures.

## Colors

A cool, near-neutral plaster palette with green-tinted greys, one committed shutter green, and two strictly functional accents.

### Primary
- **Shutter Green** (shutter): the shell colour. Fills the side rail, the active tab, lit ribbon panes, passed ticks, the buy count, the potential figure, the funnel's final "buy" number, quarterly meters, and the 2px rule under every table header. Also the text-selection colour.
- **Weathered Shutter** (shutter-2): a lighter step used only for the "passes screen, not all growth steps" verdict, so it reads as green but not full buy.
- **Shutter Ink** (shutter-ink): text and icons on the rail and on active tabs.
- **Shutter Mist** (shutter-mute): secondary text on the rail (tagline, snapshot source).

### Secondary
- **Sky** (sky): links and every focus ring. Never a fill, never a status.

### Tertiary
- **Brick** (brick): negative numbers, failed steps (brick-edged pane, X tick), out-of-tolerance gap marks, negative meters. Nothing decorative.

### Neutral
- **Plaster** (plaster): the page ground, and the hover background on tabs.
- **Paper** (paper): panels that hold data: table, funnel, tabs, search, facts strip, step list, plates, unlit ribbon panes.
- **Wall** (wall): table and list headers, group rows, the ribbon's frame, meter and gap-band tracks.
- **Wall Two** (wall-2): row dividers inside tables and step lists.
- **Line** (line): hairline borders around panels and between funnel and facts cells.
- **Ink** (ink): primary text and the in-tolerance gap mark.
- **Sun Shadow** (shadow): secondary text, labels, column headers, units, the gap band's centre tick.
- **Lit-off** (lit-off): borders of unlit ribbon panes, the unmarked circle, the "no data" tick. Non-text only.

### Named Rules
**The Shutter Rule.** Green is the only committed colour. It marks the shell and anything that passes; it never decorates.

**The Brick Means Loss Rule.** Brick appears only where a number is negative or a step failed. If nothing is wrong, the screen has no red.

**The Sky Is For Getting Somewhere Rule.** Sky blue is for links and focus rings only; it never carries status.

## Typography

**Display Font:** Miriam Libre (with Assistant, sans-serif)
**Body Font:** Assistant (with system-ui, sans-serif)

**Character:** Miriam Libre is a modernist Hebrew face with the geometry of 1930s signage; it carries every figure that matters and every heading. Assistant is a plain, legible Hebrew sans for UI text and tabular numerals. Both are self-hosted variable woff2 (Hebrew and Latin subsets, weights 400 to 700).

### Hierarchy
- **Display** (700, 96px, 0.82, -0.02em; 64px under 700px): the buy count on the screener. One per page.
- **Headline** (700, 44px, 1.05; 34px on phone): the stock name on the stock page. The method page h1 uses 40px/1.1.
- **Title** (700, 20px; 21px in prose): section headings (השלבים, רבעונים, שנתי). The verdict uses 28px/1 in this face.
- **Figure** (700, 22px, 1.1; 18px on phone): funnel numbers. Smaller Miriam figures: potential (15px), plate titles (15px), step numbers (17px).
- **Body** (400, 15px, 1.45): page text; prose capped at 70ch.
- **Table** (400, 14px, tabular): table cells. Fact values and step values are Assistant 600 at 16 to 17px.
- **Label** (600, 12.5px, 1.2): column headers and group rows. Captions and units sit at 13px in Sun Shadow.

### Named Rules
**The Figures Speak Miriam Rule.** A number the owner decides on (count, funnel, potential, verdict) is set in Miriam Libre; working numbers in tables stay in Assistant tabular.

**The Isolated Numeral Rule.** Every number is tabular, direction LTR and bidi-isolated inside the RTL page, so signs and percent marks never flip.

## Layout

A two-column shell: a 232px sticky shutter rail on the start (right) side, full viewport height, and a main column padded 30px 36px 48px. Under 860px the rail becomes a wrapping top bar (brand, nav and the snapshot footer in one row), and main padding drops to 20px 16px 40px.

The screener stacks a headline row (count plus funnel strip, aligned to the bottom edge, gaps 28px by 44px), a control bar (tabs, search, ribbon legend pushed to the end), then the table. The table panel scrolls horizontally below 1100px and lets the sticky header follow the page above it. Under 700px the secondary columns hide, the funnel becomes a five-column grid, and tabs stretch full width with counts stacked under labels.

The stock page sets the title, verdict block and facts strip in one wrapping row, then two columns (1.1fr steps, 1fr quarters) with a 28px gap, collapsing to one column under 1100px. Five quarter plates sit side by side at one shared scale per metric (two per row on phone).

Rhythm: table cells 9px 12px, panel cells 8 to 10px by 16px, section gaps 28px, phone gutter 16px.

### Named Rules
**The One Scale Rule.** Repeated comparisons (the five quarter plates) share one scale per metric so they compare by eye.

## Elevation & Depth

Flat. There are no box-shadows anywhere. Depth comes from tonal layering: plaster ground, paper panels with a hairline Line border, Wall headers, and the 2px Shutter rule under table headers. The rail's louvre (a repeating 1px dark slat every 8px at 7% black) is texture, not elevation.

### Named Rules
**The Whitewash Rule.** Surfaces never lift. A panel is paper on plaster with a 1px line; state shows through colour, never shadow.

## Shapes

Square-ish: 4px corners on every panel, button, tab group, input and nav link. Ribbon frames and the gap band use 2px or less; ribbon panes are square. The only circles are the mark toggle and the step ticks. Borders are 1px hairlines; the single heavier stroke is the 2px Shutter rule under table headers. Segmented groups (tabs, funnel, facts) are one bordered panel divided by inline-start hairlines, not separate pills.

## Components

### Buttons
Quiet and outlined; green arrives only when something is on.
- **Shape:** gently squared (4px).
- **Mark button (stock page):** paper fill, Line border, Sun Shadow text, Assistant 600 14px, circle icon plus label, padding 6px 12px. Hover and pressed turn border and text Shutter; the circle fills when marked.
- **Rail button (CSV download):** transparent on the rail, 1px white border at 35%, Shutter Ink text with a stroked download icon; hover adds a 10% white wash.
- **Mark toggle (table):** a 26px round hit area holding an 18px stroked circle in Lit-off; hover and pressed turn it Shutter, and pressed fills it.
- **Focus:** 2px Sky outline, 2px offset, everywhere.

### Tabs (segmented filter)
- **Style:** one paper panel with a Line border and 4px corners; buttons divided by hairlines, Assistant 600 14px in Sun Shadow, each with its count at 75% opacity.
- **State:** hover goes Ink on Plaster; pressed fills Shutter with Shutter Ink text.

### Cards / Containers
- **Corner Style:** 4px.
- **Background:** Paper on Plaster.
- **Shadow Strategy:** none (see Elevation & Depth).
- **Border:** 1px Line.
- **Internal Padding:** 8 to 16px; plates 10px 10px 12px.
- Strips (funnel, facts) are bordered panels split by inline-start hairlines, each cell a figure over a 13px caption.

### Inputs / Fields
- **Style:** paper fill, 1px Line border, 4px corners, Assistant 14px Ink, stroked magnifier icon at the inline start, 270px wide (full width on phone).
- **Focus:** the global 2px Sky outline.

### Navigation
- **Style:** stacked links on the shutter rail, Assistant 600, Shutter Ink, padding 9px 12px, 4px corners.
- **States:** hover adds an 8% white wash; the current page a 16% white wash (marked with aria-current).
- **Mobile:** links run inline in the top bar; the tagline hides.

### Screener Table
- Header cells on Wall, 12.5px 600 Sun Shadow, sticky, with a 2px Shutter rule beneath; the sorted column turns Ink with a small filled triangle.
- Rows divided by Wall Two; whole row clickable with a faint green-grey hover wash. Stock name in Ink 700 with its paper number below in 12px Sun Shadow.
- Numeric columns align to the end; negatives in Brick.

### Ribbon Window (signature)
The mark of a stock's steps, drawn as a strip of apartment windows.
- **Row ribbon:** 11 by 17px panes, 2px apart inside a Wall frame with 3px padding. Lit (passed) panes fill Shutter; failed panes are paper with a Brick edge; no-data panes are paper with a Lit-off edge. A 4px gap separates the screening steps from the growth steps.
- **Big ribbon (stock page):** 26 by 40px panes carrying the step number in Assistant 700 12px, Shutter Ink on lit panes and Brick on failed ones; 8px group gap.
- A three-pane legend (lit, blank, brick) labels the states beside the table controls.

### Gap Band
A 96 by 10px Wall track spanning −15% to +15%, its middle third tinted pale green for the ±5% tolerance, a 1px Sun Shadow tick at zero, and a 3 by 16px mark at the exact value: Ink inside tolerance, Brick outside. The exact percentage sits beside it.

### Step List and Plates
- **Steps:** a numbered paper list; each row is the Miriam step number, the label over its rule in 13px Sun Shadow, the value, and a 22px tick (filled Shutter circle with check, Brick X, or Lit-off dash). Group rows sit on Wall in label type.
- **Plates:** one paper plate per quarter with a Miriam period title and four metrics, each with a 6px meter in Shutter (Brick when negative) on a Wall track.

## Do's and Don'ts

### Do:
- **Do** keep the page Plaster, data panels Paper, headers Wall, and borders 1px Line.
- **Do** reserve Shutter Green for the rail, the active tab, passed or lit states and buy figures.
- **Do** colour a number Brick only when it is negative or its step failed.
- **Do** use Sky only for links and the 2px focus outline.
- **Do** set decision figures in Miriam Libre and working numbers in Assistant tabular, bidi-isolated LTR.
- **Do** show a stock's steps as a ribbon window: lit, blank, or brick-edged panes, screening and growth separated by a gap.
- **Do** share one scale across side-by-side comparisons.

### Don't:
- **Don't** add box-shadows or lifted cards; depth is tonal only.
- **Don't** use green "BUY" pills, grey cards with one blue accent, or any status badge in a filled capsule.
- **Don't** use Sky or Brick decoratively, or introduce a second committed colour.
- **Don't** round corners past 4px on panels and controls.
- **Don't** let a number inherit RTL direction or proportional figures.
