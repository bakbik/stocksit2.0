---
version: 1
slug: "src-app-page-tsx"
primary_target: "src/app/page.tsx"
related_targets: ["src/app/stock/[id]/page.tsx"]
---

# Screener surface

Scope: `/` (screener table) and `/stock/[id]` (one stock's working). Mode: Operate.
Audience: the owner, desktop first, phone for the shortlist. Job: after reports, scan the buy list by potential, open a stock, verify each step, decide.
Constraints: Hebrew RTL; Excel terms as labels; always show snapshot time; missing data said plainly, never guessed.

## Direction contract

THESIS: A working screener dressed in 1930s Tel Aviv White City: cool lime plaster ground, a shutter-green rail, modernist Hebrew display. Refuses the category default of grey cards plus one blue accent and green "BUY" pills.

OWN-WORLD: Plaster #f5f6f3 ground, wall #e9ebe6 for headers, shutter green #2f5d50 as the committed shell colour (rail, active tab, buy marks), sky blue #3c7fb1 for links and focus, sun-shadow grey #6f7873 for secondary text, brick #b23a2e only for negative numbers and failed steps. Miriam Libre for display figures and headings, Assistant for UI and tabular numerals. Square-ish 4px corners, hairline rules, no shadows.

STORY: Visitor sees how many stocks the method buys today and how the 426 narrowed to them, scans the ranked buy list, opens a stock, reads each numbered step with its number and pass/fail, checks the quarters side by side, and marks it on their own shortlist.

FIRST VIEWPORT: Right-side shutter rail (brand, nav: סינון, השיטה; snapshot stamp; CSV download). Main: buy count at 96px Miriam Libre beside a funnel strip 426→P/E→equity→gap→buy; tab group (לקנות / עוברות סינון / כל המניות) and search; the table, sorted by potential, each row carrying its window ribbon (lit pane per step passed) and a gap mark on a ±5% band. Primary action: open a stock row.

FORM: grounded candidate 4 of 7 (Tel Aviv White City), seed:f746504d435eaa21. Signature move: the ribbon window per row; raises kept: scale-contrast hierarchy, five quarters at one fixed scale on the stock page, gap length as exact value, own marks persisted locally.

FINISH: unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance
