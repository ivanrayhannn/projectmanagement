# Figpulu inventory: design direction

The page `scripts/figpulu-inventory.html` renders (served at `/figpulu/`). Chosen by the owner: a
**calm work tool**. It is checked daily by people who maintain FigCraft designs, so it reads like a
designer's internal tool: light, dense, quick to scan.

Design Read: internal design inventory for the people maintaining FigCraft designs, calm work-tool
language. **Dial: ENERGY 1 / RHYTHM 1 / MOTION 1.**

## Decisions and why

| Decision | Why |
|---|---|
| Warm light neutral (`#f4f4f2` page, white panels) | Stays out of the way of the screenshots, which carry their own colours |
| One accent, FigCraft purple `#7c3aed` | It is the colour FigCraft uses to mark components on its canvas, so a component reads the same in both places. Used only for component markers, the object highlight, focus and the current item in the sidebar |
| Identity motif: dashed purple outline | Mirrors how FigCraft outlines a component: the "komponen" tag and the highlight box on the screenshot |
| System UI font | A tool, not a brand page: native feel and nothing to download |
| Monospace only for hex colours, sizes and counts | They line up and are copied as values |
| Sentence-case labels, no wide-tracked capitals | Calm and readable at small sizes |
| Sidebar list + one column of collapsible sub pages | Mirrors the structure the user asked for: page → sub page → objects |
| Uniform section rhythm | RHYTHM 1 on purpose: every sub page is the same kind of record, so they look alike |
| Motion: only the chevron turn, off under reduced motion | MOTION 1 |
| Control borders `#8a8984` | 3.5:1 on white (non-text contrast); `#e2e1dc` is used only for separators |
| White edge around the purple highlight box | Purple alone is 2.6:1 on the navy parts of the screenshots |
| Mobile: tables reflow into one card per object | Five columns don't fit 390 px; each cell keeps its column name |
