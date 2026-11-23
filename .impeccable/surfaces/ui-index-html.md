---
version: 1
slug: "ui-index-html"
primary_target: "ui/index.html"
related_targets: []
---

# Surface: Anedya Suite main window (ui/index.html)

Mode: Operate. Embedded engineers at a bench firing device and platform API calls, reading the wire.

## Direction contract

seed: 05d01aba612c59fc72bc6fb25426f7a4 (assigned index 4, datasheet / reference manual)

THESIS: The tool is a living chip reference manual: every Anedya operation is a numbered section you can execute. Refuses the dark neon dev-console default.
OWN-WORLD: Paper-white ground with faint cool tint, ink near-black, one register blue for links, selection and live state, red only for errors, green only for success marks. Sans for prose and tables (system UI stack, condensed weight contrast), mono for wire data. Hairline table rules, bold header rows, caption labels like "Table 6-2.1". Night print for dark mode.
STORY: Pick a profile, open a section, fill the field map, send, read the response table, copy the exact request into firmware.
FIRST VIEWPORT: Running doc header (product, rev, region, profile), section rail at left with numbered sections and per-section call counts, active section showing its field map, send bar and response table.
SIGNATURE: Request bodies drawn as register-style field maps (cells with field name above, editable value below, type underneath), toggleable to raw JSON.
RAISES: fixed-column call log whose rows restyle on status without reflow (from split-flap); section rail shows extent via counts (from acetate tab board); one accent owns every live state (from metro).
